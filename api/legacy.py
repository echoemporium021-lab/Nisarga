"""Read a previously printed card from the original published Supabase view."""
import base64
import binascii
from html import escape
import json
import os
import re
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

router = APIRouter()
PUBLIC_FIELDS = ("display_name", "headline", "company", "location", "website", "about")
HANDLE = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")


def anon_headers(key: str) -> dict[str, str] | None:
    if key.startswith("sb_publishable_"):
        return {"apikey": key}
    parts = key.split(".")
    if len(parts) == 3:
        try:
            payload = json.loads(base64.urlsafe_b64decode(parts[1] + "==="))
            if isinstance(payload, dict) and payload.get("role") == "anon":
                return {"apikey": key, "Authorization": "Bearer " + key}
        except (ValueError, binascii.Error):
            pass
    return None


def page(title: str, body: str, status: int) -> HTMLResponse:
    return HTMLResponse(
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<link rel="stylesheet" href="/static/site.css">'
        f'<title>{escape(title)} | Nisarga</title></head><body><header class="shell bar">'
        '<a href="/" class="wordmark"><img src="/static/nisarga-mark.svg" alt="">Nisarga</a>'
        '</header><main class="profile-wrap"><article class="panel flow"><p class="eyebrow">Digital business identity</p>'
        f'<h1>{escape(title)}</h1>{body}</article></main></body></html>', status_code=status)


def unavailable(status: int) -> HTMLResponse:
    if status == 404:
        return page("Profile unavailable", "<p>Ask the person who shared this card for their current profile link.</p>", status)
    return page("Profile temporarily unavailable", "<p>The original profile service is unavailable. Try this card again later.</p>", status)


@router.get("/p/{slug}", response_class=HTMLResponse, include_in_schema=False)
def printed_profile(slug: str):
    if len(slug) > 512 or not HANDLE.fullmatch(slug):
        return unavailable(404)
    origin = os.getenv("LEGACY_SUPABASE_URL", "").rstrip("/")
    headers = anon_headers(os.getenv("LEGACY_SUPABASE_ANON_KEY", ""))
    if not re.fullmatch(r"https://[a-z0-9.-]+", origin) or not headers:
        return unavailable(503)
    try:
        result = httpx.get(origin + "/rest/v1/public_profiles", headers=headers, timeout=4.0,
                           params={"slug": "eq." + slug, "select": ",".join(PUBLIC_FIELDS), "limit": 1})
        result.raise_for_status()
        rows = result.json()
        if rows == []:
            return unavailable(404)
        if not isinstance(rows, list) or not isinstance(rows[0], dict):
            return unavailable(503)
        profile = {k: str(rows[0].get(k) or "") for k in PUBLIC_FIELDS}
    except (ValueError, httpx.HTTPError):
        return unavailable(503)
    body = "".join(f"<p>{escape(profile[k])}</p>" for k in ("headline", "company", "location", "about") if profile[k])
    website = profile["website"]
    if website:
        if "://" not in website:
            website = "https://" + website
        try:
            url = urlsplit(website)
            if (url.scheme in {"https","http"} and url.hostname and not url.username and not url.password
                    and all(ord(c) > 32 and c != chr(92) for c in website)):
                body += f'<a class="btn" href="{escape(website)}" rel="noreferrer">Visit business website</a>'
        except ValueError:
            pass
    return page(profile["display_name"], body, 200)
