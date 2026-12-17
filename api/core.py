"""Database transactions, request identity and shared HTTP protections."""
from __future__ import annotations

from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
import hashlib
import os
from pathlib import Path
import secrets
import sqlite3
import sys
import threading
import time
from typing import Any
from urllib.parse import urlsplit
import ipaddress
from uuid import uuid4

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse

try:
    import psycopg
    from psycopg.rows import dict_row
except ModuleNotFoundError:
    psycopg = None  # type: ignore[assignment]  # SQLite-only local installation

ROOT = Path(__file__).resolve().parent.parent
INTEGRITY_ERRORS = (sqlite3.IntegrityError,) + ((psycopg.IntegrityError,) if psycopg else ())
SESSION_TTL = 60 * 60 * 24 * 14
MAX_BODY_BYTES = 4 * 1024 * 1024
_ready: set[str] = set()
_migration_lock = threading.Lock()
_principal: ContextVar[str] = ContextVar("nisarga_principal", default="")


@contextmanager
def scoped_owner(user_id: str) -> Iterator[None]:
    marker = _principal.set(user_id)
    try:
        yield
    finally:
        _principal.reset(marker)


def uid() -> str:
    return str(uuid4())


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _target() -> tuple[bool, str]:
    url = os.getenv("DATABASE_URL", "").strip()
    if url:
        if not url.startswith(("postgresql://", "postgres://")):
            raise RuntimeError("DATABASE_URL must point to PostgreSQL.")
        return True, url
    if os.getenv("VERCEL") or os.getenv("NISARGA_ENV") == "production":
        raise RuntimeError("A persistent PostgreSQL DATABASE_URL is required on this deployment.")
    return False, str(Path(os.getenv("NISARGA_DB_PATH") or ROOT / ".data" / "nisarga.sqlite3").resolve())


class Transaction:
    def __init__(self, connection: Any, postgres: bool):
        self.connection = connection
        self.postgres = postgres

    def set_owner(self, user_id: str) -> None:
        """Set the database principal after verifying a session or published recipient."""
        if self.postgres:
            self.connection.execute("SELECT set_config('nisarga.owner_id', %s, true)", (user_id,))

    def execute(self, sql: str, params: Sequence[Any] = ()) -> Any:
        # SQL is application-owned. Bind every caller-controlled value in params.
        if self.postgres and params:
            sql = sql.replace("%", "%%").replace("?", "%s")
        return self.connection.execute(sql, tuple(params)) if params else self.connection.execute(sql)


@contextmanager
def _connect(postgres: bool, target: str) -> Iterator[Transaction]:
    connection: Any
    if postgres:
        if psycopg is None:
            raise RuntimeError("Install psycopg[binary] to use PostgreSQL.")
        settings = psycopg.conninfo.conninfo_to_dict(target)
        host = str(settings.get("host") or "")
        try:
            loopback = ipaddress.ip_address(host).is_loopback
        except ValueError:
            loopback = host == "localhost"
        if not loopback:
            mode = str(settings.get("sslmode") or "require")
            if mode not in {"require", "verify-ca", "verify-full"}:
                raise RuntimeError("Use TLS for remote PostgreSQL connections.")
            target = psycopg.conninfo.make_conninfo(target, sslmode=mode)
        connection = psycopg.connect(target, row_factory=dict_row, connect_timeout=8,
                                     prepare_threshold=None)
    else:
        path = Path(target)
        path.parent.mkdir(parents=True, exist_ok=True)
        if not path.exists():
            path.touch(mode=0o600, exist_ok=True)
        connection = sqlite3.connect(target, timeout=12, isolation_level=None)
        connection.row_factory = lambda cursor, row: dict(zip((column[0] for column in cursor.description), row))
        connection.execute("PRAGMA foreign_keys=ON")
    try:
        if postgres:
            connection.execute("SET LOCAL search_path TO nisarga_v2, pg_catalog")
        else:
            connection.execute("BEGIN IMMEDIATE")
        tx = Transaction(connection, postgres)
        tx.set_owner(_principal.get())
        yield tx
        connection.commit()
    except BaseException:
        connection.rollback()
        raise
    finally:
        connection.close()


def _migrate(postgres: bool, target: str, runtime_role: str | None = None) -> None:
    with _connect(postgres, target) as tx:
        if postgres:
            tx.execute("SELECT pg_advisory_xact_lock(487233091)")
            if not runtime_role:
                raise RuntimeError("PostgreSQL migration requires the runtime role name.")
            tx.execute("CREATE SCHEMA IF NOT EXISTS nisarga_v2")
            tx.execute("SET LOCAL search_path TO nisarga_v2, pg_catalog")
            in_use = tx.execute("SELECT EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='nisarga_v2') AS used,"
                                "to_regclass('nisarga_v2.schema_migrations') IS NOT NULL AS ours").fetchone()
            if in_use["used"] and not in_use["ours"]:
                raise RuntimeError("Existing nisarga_v2 schema is unrecognized. Check the database target.")
        tx.execute("CREATE TABLE IF NOT EXISTS schema_migrations (filename TEXT PRIMARY KEY, applied_at TEXT NOT NULL)")
        applied = {row["filename"] for row in tx.execute("SELECT filename FROM schema_migrations").fetchall()}
        for file in sorted((ROOT / "migrations").glob("[0-9]*.sql")):
            if file.name in applied:
                continue
            # complete_statement understands quotes, SQL comments, and embedded semicolons.
            statement = ""
            for line in file.read_text(encoding="utf-8").splitlines(keepends=True):
                for char in line:
                    statement += char
                    if char == ";" and sqlite3.complete_statement(statement):
                        tx.execute(statement)
                        statement = ""
            if statement.strip() and any(not l.lstrip().startswith("--") for l in statement.splitlines() if l.strip()):
                raise RuntimeError(f"Unterminated migration statement in {file.name}")
            tx.execute("INSERT INTO schema_migrations(filename,applied_at) VALUES (?,?)", (file.name, now()))
        if postgres:
            policies = ROOT / "scripts" / "pg_rls.sql"
            tx.connection.execute(policies.read_text(encoding="utf-8"), prepare=False)
            tx.execute("REVOKE ALL ON SCHEMA nisarga_v2 FROM PUBLIC")
            tx.execute("REVOKE ALL ON ALL TABLES IN SCHEMA nisarga_v2 FROM PUBLIC")
            for role in ("anon", "authenticated"):
                if tx.execute("SELECT 1 FROM pg_roles WHERE rolname=?", (role,)).fetchone():
                    tx.execute(f"REVOKE ALL ON SCHEMA nisarga_v2 FROM {role}")
                    tx.execute(f"REVOKE ALL ON ALL TABLES IN SCHEMA nisarga_v2 FROM {role}")
            if not runtime_role:
                raise RuntimeError("A separate PostgreSQL runtime role is required.")
            role_id = psycopg.sql.Identifier(runtime_role)
            tx.connection.execute(psycopg.sql.SQL("GRANT USAGE ON SCHEMA nisarga_v2 TO {}").format(role_id))
            tx.connection.execute(psycopg.sql.SQL("GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA nisarga_v2 TO {}").format(role_id))
            tx.connection.execute(psycopg.sql.SQL("REVOKE INSERT,UPDATE,DELETE ON schema_migrations FROM {}").format(role_id))
            tx.execute("INSERT INTO schema_migrations(filename,applied_at) VALUES (?,?) ON CONFLICT(filename) DO NOTHING",
                       ("rls-" + digest(policies.read_text()), now()))


def _runtime_role(tx: Transaction) -> str:
    row = tx.execute("SELECT current_user AS name, rolsuper, rolbypassrls, rolcreaterole "
                     "FROM pg_roles WHERE rolname=current_user").fetchone()
    if row["rolsuper"] or row["rolbypassrls"] or row["rolcreaterole"] or row["name"] in {"anon", "authenticated", "service_role"}:
        raise RuntimeError("DATABASE_URL must use a dedicated unprivileged, NOSUPERUSER NOBYPASSRLS runtime role.")
    return row["name"]


def migrate() -> None:
    postgres, target = _target()
    if not postgres:
        _migrate(False, target)
        return
    migration_url = os.getenv("MIGRATION_DATABASE_URL")
    if not migration_url or migration_url == target:
        raise RuntimeError("Release migrations require a separate MIGRATION_DATABASE_URL for the schema owner.")
    with _connect(True, target) as tx:
        role = _runtime_role(tx)
        database = tx.execute("SELECT current_database() AS name").fetchone()["name"]
    with _connect(True, migration_url) as tx:
        match = tx.execute("SELECT current_database()=? AND NOT pg_has_role(?,current_user,'MEMBER') AS safe",
                           (database, role)).fetchone()
        if not match["safe"]:
            raise RuntimeError("Use distinct runtime and migration roles in the same database.")
    _migrate(True, migration_url, role)


def init_db() -> None:
    postgres, target = _target()
    with _migration_lock:
        if target in _ready:
            return
        if postgres:
            with _connect(True, target) as tx:
                _runtime_role(tx)
                inherited = tx.execute("SELECT 1 FROM pg_tables WHERE schemaname='nisarga_v2' "
                                       "AND pg_has_role(current_user,tableowner,'MEMBER') LIMIT 1").fetchone()
                if inherited:
                    raise RuntimeError("Runtime login must not own or inherit ownership of Nisarga tables.")
                release = {r["filename"] for r in tx.execute("SELECT filename FROM schema_migrations").fetchall()}
                expected = {f.name for f in (ROOT / "migrations").glob("[0-9]*.sql")}
                expected.add("rls-" + digest((ROOT / "scripts" / "pg_rls.sql").read_text()))
                if not expected.issubset(release):
                    raise RuntimeError("Run the release migration before serving this application version.")
        else:
            _migrate(False, target)
        _ready.add(target)


@contextmanager
def db() -> Iterator[Transaction]:
    init_db()
    with _connect(*_target()) as tx:
        yield tx


def secure_cookies(request: Request) -> bool:
    return bool(os.getenv("VERCEL")) or os.getenv("NISARGA_ENV") == "production" or request.url.scheme == "https"


def cookie_name(request: Request) -> str:
    return "__Host-nisarga_session" if secure_cookies(request) else "nisarga_session"


def owner(request: Request) -> str:
    token = request.cookies.get(cookie_name(request), "")
    if len(token) == 43:
        with db() as tx:
            row = tx.execute("SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?",
                             (digest(token), int(time.time()))).fetchone()
        if row:
            expected = request.headers.get("x-nisarga-owner")
            if expected and expected != row["user_id"]:
                raise HTTPException(409, "The signed-in account changed. Sign in to the original account to save these edits.")
            _principal.set(row["user_id"])
            return row["user_id"]
    raise HTTPException(401, "Sign in to open your private dashboard.")


def issue_session(tx: Transaction, request: Request, response: Any, user_id: str) -> None:
    token = secrets.token_urlsafe(32)
    timestamp = int(time.time())
    old_token = request.cookies.get(cookie_name(request), "")
    tx.execute("DELETE FROM sessions WHERE expires_at<=? OR token_hash=?", (timestamp, digest(old_token)))
    tx.execute("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)",
               (digest(token), user_id, timestamp + SESSION_TTL))
    response.set_cookie(cookie_name(request), token, max_age=SESSION_TTL, path="/",
                        secure=secure_cookies(request), httponly=True, samesite="lax")


def limit(request: Request, scope: str, maximum: int, seconds: int, *, identity: str | None = None) -> None:
    if identity is None:
        identity = request.client.host if request.client else "unknown"
        if os.getenv("VERCEL") == "1":
            identity = request.headers.get("x-vercel-forwarded-for", identity).split(",")[0].strip()
    stamp = int(time.time())
    window = stamp // seconds
    key = digest(f"{scope}:{identity}:{window}")
    expires = (window + 1) * seconds
    with db() as tx:
        tx.execute("DELETE FROM rate_limits WHERE expires_at<=?", (stamp,))
        count = tx.execute(
            "INSERT INTO rate_limits(bucket,hits,expires_at) VALUES (?,1,?) "
            "ON CONFLICT(bucket) DO UPDATE SET hits=rate_limits.hits+1 RETURNING hits",
            (key, expires),
        ).fetchone()["hits"]
    if count > maximum:
        raise HTTPException(429, "Too many attempts. Please try again later.", headers={"Retry-After": str(expires - stamp)})


def configured_origin() -> str | None:
    origin = os.getenv("SITE_ORIGIN", "").rstrip("/")
    if not origin and os.getenv("VERCEL_URL"):
        origin = "https://" + os.environ["VERCEL_URL"]
    if not origin:
        return None
    parsed = urlsplit(origin)
    if (parsed.scheme != "https" and not (parsed.scheme == "http" and parsed.hostname in {"127.0.0.1", "localhost", "::1"})) or (
        not parsed.hostname or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment
    ):
        raise RuntimeError("SITE_ORIGIN must be a canonical HTTPS origin (HTTP loopback is valid locally).")
    return origin


async def security_middleware(request: Request, call_next: Callable) -> Any:
    with scoped_owner(""):
        return await _apply_http_security(request, call_next)


async def _apply_http_security(request: Request, call_next: Callable) -> Any:
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("origin")
        trusted = {str(request.base_url).rstrip("/")}
        if os.getenv("VERCEL") == "1":
            trusted.add("https://" + request.url.netloc)
        if canonical := configured_origin():
            trusted.add(canonical)
        if request.headers.get("sec-fetch-site") == "cross-site" or (origin is not None and origin not in trusted):
            return JSONResponse({"detail": "Open this form on the Nisarga site and try again."}, 403)
        media_type = request.headers.get("content-type", "").partition(";")[0].strip().lower()
        if origin is None and media_type != "application/json" and request.headers.get("x-nisarga-request") != "1":
            return JSONResponse({"detail": "A same-origin request is required."}, 403)
        length = request.headers.get("content-length")
        if length is not None and (not length.isdecimal() or len(length) > 12 or int(length) > MAX_BODY_BYTES):
            return JSONResponse({"detail": "This upload exceeds the 4 MiB limit."}, 413)
        chunks = bytearray()
        async for chunk in request.stream():
            if len(chunks) + len(chunk) > MAX_BODY_BYTES:
                return JSONResponse({"detail": "This upload exceeds the 4 MiB limit."}, 413)
            chunks.extend(chunk)
        # BaseHTTPMiddleware forwards a cached request body to downstream consumers.
        request._body = bytes(chunks)
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
        "connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; media-src 'self' blob:")
    if not request.url.path.startswith(("/assets/", "/static/")):
        response.headers.setdefault("Cache-Control", "private, no-store")
    return response


if __name__ == "__main__":
    if sys.argv[1:] != ["migrate"]:
        raise SystemExit("Usage: python -m api.core migrate")
    migrate()
    print("Nisarga schema migrations applied.")
