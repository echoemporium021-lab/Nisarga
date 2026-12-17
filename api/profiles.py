"""Published identity projection, owner editing, raster uploads and real QR exports."""
import base64
import io
import ipaddress
import os
import re
from datetime import datetime, timezone
from typing import Annotated, Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from fastapi.responses import Response
from PIL import Image, ImageDraw, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StringConstraints, field_validator
from reportlab.graphics.barcode.qrencoder import QRCode, QRErrorCorrectLevel

from .core import INTEGRITY_ERRORS, configured_origin, db, limit, now, owner, uid

router = APIRouter()
AssetKind = Literal["photo", "logo"]
Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=150)]
Long = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
URL = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1200)]
SLUG = re.compile(r"[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])\Z")
PROFILE_FIELDS = ("slug", "full_name", "designation", "email", "phone", "location",
                  "contact_preferences", "show_email", "show_phone", "published")
COMPANY_FIELDS = ("company", "category", "description", "services")
SOCIAL_FIELDS = ("website", "linkedin", "instagram", "other_social")
ASSET_MAX_BYTES = 2 * 1024 * 1024
ASSET_MAX_PIXELS = 12_000_000


class FAQ(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
    answer: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1500)]


class ProfileEdit(BaseModel):
    # The owner can also submit a GET response back to the editor. Only this
    # explicit set of writeable fields ever reaches the database.
    model_config = ConfigDict(extra="ignore")
    slug: Short = ""
    full_name: Short = ""
    designation: Short = ""
    company: Short = ""
    category: Short = ""
    description: Long = ""
    services: Long = ""
    email: Annotated[str, StringConstraints(strip_whitespace=True, max_length=254)] = ""
    phone: Annotated[str, StringConstraints(strip_whitespace=True, max_length=35)] = ""
    website: URL = ""
    linkedin: URL = ""
    instagram: URL = ""
    other_social: URL = ""
    location: Short = ""
    contact_preferences: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""
    show_email: StrictBool = False
    show_phone: StrictBool = False
    published: StrictBool = False
    knowledge: list[FAQ] = Field(default_factory=list, max_length=30)

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, value):
        value = value.lower()
        if value and (not SLUG.fullmatch(value) or value == "demo"):
            raise ValueError("Choose a unique 3–40 character username using letters, numbers and internal hyphens.")
        return value

    @field_validator("email")
    @classmethod
    def validate_email(cls, value):
        if value and not re.fullmatch(r"[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+", value):
            raise ValueError("Enter a valid contact email.")
        return value

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value):
        if value and (not re.fullmatch(r"\+?[\d() .-]+", value)
                      or not 7 <= sum(c.isdigit() for c in value) <= 15):
            raise ValueError("Enter a phone number with 7–15 digits.")
        return value

    @field_validator(*SOCIAL_FIELDS)
    @classmethod
    def validate_url(cls, value):
        if value:
            try:
                parsed = urlsplit(value)
                if (parsed.scheme not in ("https", "http") or not parsed.hostname
                        or parsed.username is not None or parsed.password is not None
                        or "\\" in value or any(ord(c) <= 32 or ord(c) == 127 for c in value)):
                    raise ValueError
                _ = parsed.port
            except ValueError as exc:
                raise ValueError("Enter a full https:// or http:// web address.") from exc
        return value


def _blank():
    profile = ProfileEdit().model_dump()
    profile.update({"demo": False, "photo_url": "", "logo_url": ""})
    return profile


def _demo():
    return {**_blank(), "demo": True, "published": True, "slug": "demo",
            "full_name": "Ananya Rao", "designation": "Design director",
            "company": "Aaranya Studio", "category": "Sustainable design",
            "description": "We design considered spaces and low-waste installations for brands and exhibitions.",
            "services": "Exhibition design, sustainable installations and material consulting",
            "location": "New Delhi, India",
            "knowledge": [
                {"question": "What services do you offer?",
                 "answer": "We offer exhibition design, sustainable installations and material consulting."},
                {"question": "Where are you based?", "answer": "Our design studio is based in New Delhi, India."}
            ]}


def site_origin(request: Request) -> str:
    """Pin production QR destinations to a configured host, never forwarding headers."""
    try:
        canonical = configured_origin()
    except RuntimeError as exc:
        raise HTTPException(503, "Configure SITE_ORIGIN with the application's HTTPS address.") from exc
    if canonical:
        return canonical
    if os.getenv("VERCEL") or os.getenv("NISARGA_ENV") == "production":
        raise HTTPException(503, "Configure SITE_ORIGIN with the application's HTTPS address.")
    # Permit local development or an explicitly opened private-LAN rehearsal.
    origin = str(request.base_url).rstrip("/")
    parsed = urlsplit(origin)
    if parsed.scheme in {"http", "https"} and parsed.username is None and parsed.password is None:
        if parsed.hostname in {"localhost", "testserver"}:
            return origin
        try:
            address = ipaddress.ip_address(parsed.hostname or "")
            if address.is_loopback or address.is_private:
                return origin
        except ValueError:
            pass
    raise HTTPException(503, "Configure SITE_ORIGIN with the application's HTTPS address.")


def _links(profile, request):
    slug = profile["slug"]
    url = f"{site_origin(request)}/u/{slug}" if profile.get("published") and slug else ""
    return {**profile, "public_url": url, "qr_url": f"{url}?via=qr" if url else ""}


def _revision_time() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def _ensure_profile(conn, account):
    conn.execute("INSERT INTO profiles(owner_id,updated_at) VALUES(?,?) "
                 "ON CONFLICT(owner_id) DO NOTHING", (account, now()))
    conn.execute("INSERT INTO companies(owner_id) VALUES(?) ON CONFLICT(owner_id) DO NOTHING", (account,))


def _load(conn, account, *, public=False):
    fields = ("slug, full_name, designation, location, contact_preferences, published, updated_at,"
              " CASE WHEN show_email=1 THEN email ELSE '' END AS email,"
              " CASE WHEN show_phone=1 THEN phone ELSE '' END AS phone") if public else ", ".join(PROFILE_FIELDS)
    row = conn.execute("SELECT " + fields + " FROM profiles WHERE owner_id=?" +
                       (" AND published=1" if public else ""), (account,)).fetchone()
    if not row:
        if public:
            raise HTTPException(404, "This profile is unavailable.")
        return {**_blank(), "slug_locked": False}
    result = dict(row)
    revision = result.pop("updated_at", None)
    result["slug"] = result["slug"] or ""
    result["published"] = bool(result["published"])
    result["demo"] = False
    if not public:
        result["show_email"] = bool(result["show_email"])
        result["show_phone"] = bool(result["show_phone"])
        result["slug_locked"] = bool(conn.execute("SELECT 1 FROM qr_tokens WHERE owner_id=?", (account,)).fetchone())
    company = conn.execute("SELECT company,category,description,services FROM companies WHERE owner_id=?",
                           (account,)).fetchone()
    result.update(dict(company) if company else dict.fromkeys(COMPANY_FIELDS, ""))
    result.update(dict.fromkeys(SOCIAL_FIELDS, ""))
    for link in conn.execute("SELECT channel,url FROM social_links WHERE owner_id=?", (account,)).fetchall():
        result[link["channel"]] = link["url"]
    result["knowledge"] = [dict(r) for r in conn.execute(
        "SELECT question,answer FROM business_knowledge WHERE owner_id=? ORDER BY position", (account,)
    ).fetchall()]
    result.update({"photo_url": "", "logo_url": ""})
    for asset in conn.execute("SELECT id,kind FROM profile_assets WHERE owner_id=?", (account,)).fetchall():
        result[asset["kind"] + "_url"] = "/api/assets/" + asset["id"]
    if public:
        # Reads span several normalized tables. A concurrent edit or withdrawal
        # invalidates the snapshot, including previously visible contact fields.
        visible = conn.execute("SELECT 1 FROM profiles WHERE owner_id=? AND published=1 AND updated_at=?",
                               (account, revision)).fetchone()
        if not visible:
            raise HTTPException(404, "This profile was updated. Please refresh.")
    return result


def _published_owner(conn, slug):
    row = conn.execute("SELECT owner_id FROM profiles WHERE slug=? AND published=1", (slug,)).fetchone()
    if not row:
        raise HTTPException(404, "This profile is unavailable.")
    return row["owner_id"]


def resolve_owner(slug: str) -> str:
    if slug == "demo":
        raise HTTPException(403, "This demonstration does not collect contact details.")
    with db() as conn:
        return _published_owner(conn, slug)


def public_profile(slug: str) -> dict:
    """The only general-purpose profile projection intended for visitors and public AI."""
    if slug == "demo":
        result = _demo()
        result.pop("show_email")
        result.pop("show_phone")
        return result
    with db() as conn:
        account = _published_owner(conn, slug)
        conn.set_owner(account)
        return _load(conn, account, public=True)


def track_view(slug: str, via: str | None = None):
    if slug == "demo":
        return
    with db() as conn:
        account = _published_owner(conn, slug)
        conn.set_owner(account)
        events = ["profile_view", "qr_scan"] if via == "qr" else ["profile_view"]
        for event in events:
            conn.execute("INSERT INTO analytics_events(id,owner_id,event_type,created_at) VALUES(?,?,?,?)",
                         (uid(), account, event, now()))


@router.get("/api/profile")
def get_profile(request: Request):
    account = owner(request)
    with db() as conn:
        return _links(_load(conn, account), request)


@router.put("/api/profile")
def update_profile(request: Request, body: ProfileEdit):
    account = owner(request)
    changed = body.model_dump(exclude_unset=True)
    try:
        with db() as conn:
            _ensure_profile(conn, account)
            # Take a write lock on the profile before validating transitions.
            conn.execute("UPDATE profiles SET updated_at=? WHERE owner_id=?", (_revision_time(), account))
            before = _load(conn, account)
            profile = {**before, **changed}
            if before["slug_locked"] and before["slug"] != profile["slug"]:
                raise HTTPException(409, "Your published username is reserved for your existing QR codes.")
            if profile["published"] and not all(profile[x] for x in ("slug", "company", "full_name")):
                raise HTTPException(422, "Add your full name, company and username before publishing.")
            profile["slug"] = profile["slug"] or None
            for key in ("published", "show_email", "show_phone"):
                profile[key] = int(profile[key])
            conn.execute("UPDATE profiles SET " + ", ".join(f"{k}=?" for k in PROFILE_FIELDS) +
                         " WHERE owner_id=?", tuple(profile[k] for k in PROFILE_FIELDS) + (account,))
            conn.execute("UPDATE companies SET " + ", ".join(f"{k}=?" for k in COMPANY_FIELDS) +
                         " WHERE owner_id=?", tuple(profile[k] for k in COMPANY_FIELDS) + (account,))
            if profile["published"] and not before["slug_locked"]:
                conn.execute("INSERT INTO qr_tokens(owner_id,slug,created_at) VALUES(?,?,?)",
                             (account, profile["slug"], now()))
            for key in set(SOCIAL_FIELDS).intersection(changed):
                conn.execute("DELETE FROM social_links WHERE owner_id=? AND channel=?", (account, key))
                if changed[key]:
                    conn.execute("INSERT INTO social_links(owner_id,channel,url) VALUES(?,?,?)",
                                 (account, key, changed[key]))
            if "knowledge" in changed:
                conn.execute("DELETE FROM business_knowledge WHERE owner_id=?", (account,))
                for index, pair in enumerate(changed["knowledge"]):
                    conn.execute("INSERT INTO business_knowledge(owner_id,position,question,answer) VALUES(?,?,?,?)",
                                 (account, index, pair["question"], pair["answer"]))
            return _links(_load(conn, account), request)
    except INTEGRITY_ERRORS as exc:
        raise HTTPException(409, "This username is already in use.") from exc


@router.get("/api/public/{slug}")
def get_public(request: Request, slug: str):
    return _links(public_profile(slug), request)


def safe_image(upload: UploadFile) -> bytes:
    data = upload.file.read(ASSET_MAX_BYTES + 1)
    if len(data) > ASSET_MAX_BYTES:
        raise HTTPException(413, "Choose an image smaller than 2 MiB.")
    try:
        with Image.open(io.BytesIO(data)) as source:
            if source.format not in ("JPEG", "PNG", "WEBP") or source.width * source.height > ASSET_MAX_PIXELS:
                raise ValueError
            source.load()
            image = ImageOps.exif_transpose(source).convert("RGBA")
            image.thumbnail((768, 768), Image.Resampling.LANCZOS)
            output = io.BytesIO()
            # A fresh bitmap discards metadata and any appended payload.
            clean = Image.new("RGBA", image.size)
            clean.paste(image)
            clean.save(output, format="WEBP", quality=82)
            return output.getvalue()
    except (Image.DecompressionBombError, UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(422, "Choose a valid JPEG, PNG or WebP up to 12 megapixels.") from exc


@router.post("/api/profile/assets/{kind}")
def upload_asset(request: Request, kind: AssetKind, file: UploadFile = File(...)):
    account = owner(request)
    limit(request, "profile_asset", 30, 3600, identity=account)
    data = base64.b64encode(safe_image(file)).decode("ascii")
    with db() as conn:
        _ensure_profile(conn, account)
        conn.execute("UPDATE profiles SET updated_at=? WHERE owner_id=?", (_revision_time(), account))
        conn.execute("INSERT INTO profile_assets(id,owner_id,kind,webp_base64) VALUES(?,?,?,?) "
                     "ON CONFLICT(owner_id,kind) DO UPDATE SET id=excluded.id,webp_base64=excluded.webp_base64",
                     (uid(), account, kind, data))
        return _links(_load(conn, account), request)


@router.delete("/api/profile/assets/{kind}")
def delete_asset(request: Request, kind: AssetKind):
    account = owner(request)
    with db() as conn:
        conn.execute("UPDATE profiles SET updated_at=? WHERE owner_id=?", (_revision_time(), account))
        conn.execute("DELETE FROM profile_assets WHERE owner_id=? AND kind=?", (account, kind))
        return _links(_load(conn, account), request)


@router.get("/api/assets/{asset_id}")
def read_asset(request: Request, asset_id: str):
    with db() as conn:
        row = conn.execute("SELECT a.webp_base64 FROM profile_assets a JOIN profiles p ON a.owner_id=p.owner_id "
                           "WHERE a.id=? AND p.published=1", (asset_id,)).fetchone()
    if row is None:
        try:
            current = owner(request)
        except HTTPException as exc:
            raise HTTPException(404, "Image unavailable.") from exc
        with db() as conn:
            row = conn.execute("SELECT webp_base64 FROM profile_assets WHERE id=? AND owner_id=?",
                               (asset_id, current)).fetchone()
        if row is None:
            raise HTTPException(404, "Image unavailable.")
    return Response(base64.b64decode(row["webp_base64"]), media_type="image/webp",
                    headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})


def qr_bytes(url: str, extension: str) -> bytes:
    code = QRCode(None, QRErrorCorrectLevel.M)
    code.addData(url)
    code.make()
    margin = 4
    size = len(code.modules) + margin * 2
    cells = [(x + margin, y + margin) for y, row in enumerate(code.modules)
             for x, dark in enumerate(row) if dark]
    if extension == "svg":
        commands = "".join(f"M{x} {y}h1v1h-1z" for x, y in cells)
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" '
                f'width="{size * 12}" height="{size * 12}" shape-rendering="crispEdges">'
                f'<rect width="{size}" height="{size}" fill="white"/><path d="{commands}"/></svg>').encode()
    image = Image.new("1", (size, size), 1)
    ImageDraw.Draw(image).point(cells, fill=0)
    output = io.BytesIO()
    image.resize((size * 12, size * 12), Image.Resampling.NEAREST).save(output, "PNG")
    return output.getvalue()


@router.get("/api/profile/qr.{extension}")
def get_qr(request: Request, extension: Literal["png", "svg"], download: bool = False):
    account = owner(request)
    with db() as conn:
        row = conn.execute("SELECT slug,published FROM profiles WHERE owner_id=?", (account,)).fetchone()
    if not row or not row["published"]:
        raise HTTPException(409, "Publish your identity to create a QR code.")
    link = f"{site_origin(request)}/u/{row['slug']}?via=qr"
    media = "image/svg+xml" if extension == "svg" else "image/png"
    disposition = "attachment" if download else "inline"
    return Response(qr_bytes(link, extension), media_type=media, headers={
        "Content-Disposition": f'{disposition}; filename="nisarga-{row["slug"]}.{extension}"',
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"
    })
