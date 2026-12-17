"""Owner authentication, session invalidation and single-use email recovery."""
from __future__ import annotations

from email.message import EmailMessage
import hashlib
import hmac
import logging
import os
import re
import secrets
import smtplib
import ssl
import time

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from .core import (
    INTEGRITY_ERRORS, configured_origin, cookie_name, db, digest, issue_session,
    limit, now, owner, secure_cookies, uid,
)

router = APIRouter(prefix="/api/auth")
log = logging.getLogger(__name__)
EMAIL_FORMAT = re.compile(r"[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+")
RECOVERY_TTL = 30 * 60
DUMMY_SALT = b"nisarga-dummy-v1"


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EmailPayload(Payload):
    email: str = Field(min_length=3, max_length=254)


class Credentials(EmailPayload):
    password: str = Field(min_length=1, max_length=256)


class NewPassword(Payload):
    password: str = Field(min_length=1, max_length=256)


class Reset(NewPassword):
    token: str = Field(min_length=43, max_length=43)


def normalize_email(raw: str) -> str:
    email = raw.strip().casefold()
    if not EMAIL_FORMAT.fullmatch(email) or len(email) > 254 or any(ord(c) < 33 for c in email):
        raise HTTPException(422, "Enter a valid email address.")
    return email


def validate_password(password: str) -> None:
    if len(password) < 12 or len(password) > 256:
        raise HTTPException(422, "Use a password with 12–256 characters.")


def password_key(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**15, r=8, p=3, maxmem=64*1024**2, dklen=32)


def password_hash(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"scrypt-v1:{salt.hex()}:{password_key(password,salt).hex()}"


def password_matches(password: str, encoded: str) -> bool:
    parts = encoded.split(":")
    if len(parts) != 3 or parts[0] != "scrypt-v1":
        # Equalize the work for a missing, disabled or password-protected account.
        password_key(password, DUMMY_SALT)
        return False
    try:
        return hmac.compare_digest(password_key(password, bytes.fromhex(parts[1])), bytes.fromhex(parts[2]))
    except ValueError:
        return False


@router.post("/register", status_code=201)
def register(payload: Credentials, request: Request, response: Response):
    limit(request, "register", 24, 3600)
    email = normalize_email(payload.email)
    validate_password(payload.password)
    if email == "demo@nisarga.invalid":
        raise HTTPException(409, "Choose another email address or sign in.")
    encoded = password_hash(payload.password)
    user_id = uid()
    try:
        with db() as tx:
            tx.execute("INSERT INTO users(id,email,password_hash,created_at) VALUES (?,?,?,?)",
                       (user_id, email, encoded, now()))
            issue_session(tx, request, response, user_id)
    except INTEGRITY_ERRORS:
        raise HTTPException(409, "Choose another email address or sign in.") from None
    return {"id": user_id, "email": email}


@router.post("/login")
def login(payload: Credentials, request: Request, response: Response):
    email = normalize_email(payload.email)
    limit(request, "login-client", 80, 900)
    limit(request, "login-account", 15, 900, identity=email)
    with db() as tx:
        row = tx.execute("SELECT id,password_hash FROM users WHERE email=?", (email,)).fetchone()
    encoded = row["password_hash"] if row else ""
    if not password_matches(payload.password, encoded):
        raise HTTPException(401, "Email or password is incorrect.")
    with db() as tx:
        lock = " FOR UPDATE" if tx.postgres else ""
        current = tx.execute("SELECT id FROM users WHERE email=? AND password_hash=?" + lock,
                             (email, encoded)).fetchone()
        if not current:
            raise HTTPException(401, "Email or password changed. Sign in again.")
        issue_session(tx, request, response, current["id"])
    return {"id": current["id"], "email": email}


@router.get("/me")
def me(request: Request):
    user_id = owner(request)
    with db() as tx:
        row = tx.execute("SELECT id,email FROM users WHERE id=?", (user_id,)).fetchone()
    if not row:
        raise HTTPException(401, "Sign in again.")
    return dict(row)


@router.post("/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(cookie_name(request), "")
    with db() as tx:
        tx.execute("DELETE FROM sessions WHERE token_hash=?", (digest(token),))
    response.delete_cookie(cookie_name(request), path="/", secure=secure_cookies(request), httponly=True, samesite="lax")
    return {"signed_out": True}


def _mail_ready() -> bool:
    port = os.getenv("SMTP_PORT", "587")
    return bool(os.getenv("SMTP_HOST") and os.getenv("SMTP_FROM") and configured_origin()
                and port.isdecimal() and len(port) < 6 and 0 < int(port) <= 65535
                and (not os.getenv("SMTP_USER") or os.getenv("SMTP_PASSWORD")))


def _send_reset(email: str, token: str) -> None:
    message = EmailMessage()
    message["From"] = os.environ["SMTP_FROM"]
    message["To"] = email
    message["Subject"] = "Reset your Nisarga password"
    message.set_content("You requested a password reset. Open this link within 30 minutes:\n\n"
                        f"{configured_origin()}/reset#token={token}\n\n"
                        "If you did not request this change, you can ignore this message.")
    use_ssl = os.getenv("SMTP_SSL", "false").lower() == "true"
    port = int(os.getenv("SMTP_PORT") or (465 if use_ssl else 587))
    context = ssl.create_default_context()
    try:
        with (smtplib.SMTP_SSL(os.environ["SMTP_HOST"], port, timeout=12, context=context)
              if use_ssl else smtplib.SMTP(os.environ["SMTP_HOST"], port, timeout=12)) as mail:
            if not use_ssl:
                mail.starttls(context=context)
            if os.getenv("SMTP_USER"):
                mail.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            mail.send_message(message)
    except (OSError, ValueError, KeyError, smtplib.SMTPException):
        # No addresses, credentials, tokens, or provider response text in logs.
        log.error("Password recovery delivery failed. Check the SMTP configuration.")


@router.post("/recover", status_code=202)
def recover(payload: EmailPayload, request: Request, background: BackgroundTasks):
    if not _mail_ready():
        raise HTTPException(503, "Password recovery email is unavailable. Contact the Nisarga operator.")
    email = normalize_email(payload.email)
    limit(request, "recovery-client", 15, 900)
    limit(request, "recovery-address", 3, 1800, identity=email)
    token = secrets.token_urlsafe(32)
    stamp = int(time.time())
    with db() as tx:
        tx.execute("DELETE FROM password_resets WHERE expires_at<=?", (stamp,))
        row = tx.execute("SELECT id FROM users WHERE email=? AND password_hash<>?", (email, "disabled")).fetchone()
        if row:
            tx.execute("INSERT INTO password_resets(token_hash,user_id,expires_at) VALUES (?,?,?)",
                       (digest(token), row["id"], stamp + RECOVERY_TTL))
    if row:
        background.add_task(_send_reset, email, token)
    return {"message": "If this account exists, check your email for a recovery link."}


@router.post("/reset")
def reset(payload: Reset, request: Request):
    limit(request, "reset", 20, 900)
    validate_password(payload.password)
    token_hash = digest(payload.token)
    with db() as tx:
        match = tx.execute("SELECT user_id FROM password_resets WHERE token_hash=? AND expires_at>?",
                           (token_hash, int(time.time()))).fetchone()
    if not match:
        raise HTTPException(400, "This recovery link is invalid or expired.")
    encoded = password_hash(payload.password)
    with db() as tx:
        lock = " FOR UPDATE" if tx.postgres else ""
        tx.execute("SELECT id FROM users WHERE id=?" + lock, (match["user_id"],)).fetchone()
        consumed = tx.execute("DELETE FROM password_resets WHERE token_hash=? AND expires_at>? RETURNING user_id",
                              (token_hash, int(time.time()))).fetchone()
        if not consumed:
            raise HTTPException(400, "This recovery link is invalid or expired.")
        user_id = consumed["user_id"]
        tx.execute("UPDATE users SET password_hash=? WHERE id=?", (encoded, user_id))
        tx.execute("DELETE FROM password_resets WHERE user_id=?", (user_id,))
        tx.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))
    return {"message": "Password updated. Sign in with your new password."}


@router.post("/delete")
def delete_account(payload: NewPassword, request: Request, response: Response):
    user_id = owner(request)
    limit(request, "delete-account", 8, 900, identity=user_id)
    with db() as tx:
        row = tx.execute("SELECT password_hash FROM users WHERE id=?", (user_id,)).fetchone()
    if not row or not password_matches(payload.password, row["password_hash"]):
        raise HTTPException(403, "Enter your current password to delete your account.")
    with db() as tx:
        deleted = tx.execute("DELETE FROM users WHERE id=? AND password_hash=? RETURNING id",
                             (user_id, row["password_hash"])).fetchone()
        if not deleted:
            raise HTTPException(409, "Your account changed. Sign in again.")
    response.delete_cookie(cookie_name(request), path="/", secure=secure_cookies(request), httponly=True, samesite="lax")
    return {"deleted": True}
