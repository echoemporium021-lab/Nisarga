"""Nisarga ASGI entry point for a local server and Vercel."""
from html import escape
import json
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from api import assistant, auth, crm, legacy, profiles
from api.core import db, owner, security_middleware

PUBLIC = Path(__file__).resolve().parent / "public"


app = FastAPI(title="Nisarga Connect AI", version="2.0.0", 
              docs_url=None, redoc_url=None, openapi_url=None)
app.middleware("http")(security_middleware)
@app.exception_handler(RuntimeError)
async def unavailable(request: Request, exc: RuntimeError):
    # The public demonstration and landing page remain available during setup.
    # Storage access still requires a verified persistent database.
    return JSONResponse({"detail": "The workspace is temporarily unavailable. Please try again later."},
                        status_code=503, headers={"Cache-Control": "no-store"})


@app.exception_handler(RequestValidationError)
async def invalid_input(request: Request, exc: RequestValidationError):
    # Include field locations for the form, but never echo submitted contact
    # details, passwords or model input in validation responses.
    errors = [{"loc": error["loc"], "msg": error["msg"], "type": error["type"]} for error in exc.errors()]
    return JSONResponse({"detail": errors}, status_code=422)


for module in (auth, profiles, crm, assistant, legacy):
    app.include_router(module.router)


@app.get("/health")
def health():
    with db() as conn:
        conn.execute("SELECT 1").fetchone()
    return {"status": "ok"}


@app.get("/", include_in_schema=False)
def home():
    return FileResponse(PUBLIC / "index.html")


@app.get("/register", include_in_schema=False)
@app.get("/login", include_in_schema=False)
@app.get("/recover", include_in_schema=False)
@app.get("/reset", include_in_schema=False)
def account_page():
    return FileResponse(PUBLIC / "auth.html")


@app.get("/dashboard", include_in_schema=False)
def dashboard(request: Request):
    try:
        owner(request)
    except HTTPException as exc:
        if exc.status_code != 401:
            raise
        return RedirectResponse("/login", status_code=303)
    return FileResponse(PUBLIC / "dashboard.html")


@app.get("/u/{slug}", response_class=HTMLResponse, include_in_schema=False)
def public_page(request: Request, slug: str, via: str | None = None):
    try:
        profile = profiles.get_public(request, slug)
    except HTTPException as exc:
        if exc.status_code != 404:
            raise
        return HTMLResponse((PUBLIC / "unavailable.html").read_text(), 404)
    profiles.track_view(slug, via)
    # Only the explicitly public projection reaches HTML or the browser.
    title = escape(f"{profile['full_name']} · {profile['company']} | Nisarga")
    serialized = json.dumps(profile, ensure_ascii=True).replace("&", "\\u0026").replace("<", "\\u003c").replace(">", "\\u003e")
    summary = "".join(f"<p>{escape(str(profile[k]))}</p>" for k in ("company", "designation", "description", "services") if profile.get(k))
    fallback = f"<noscript><main><h1>{escape(profile['full_name'])}</h1>{summary}<p>Enable JavaScript to connect.</p></main></noscript>"
    html = (PUBLIC / "profile.html").read_text()
    start, end = html.find("<title>"), html.find("</title>")
    if start >= 0 and end > start:
        html = html[:start] + "<title>" + title + html[end:]
    html = html.replace("<!--NISARGA_PUBLIC_SUMMARY-->", fallback)
    return HTMLResponse(html.replace("<!--NISARGA_PROFILE_DATA-->",
                                     f'<script type="application/json" id="initial-profile">{serialized}</script>'))


app.mount("/static", StaticFiles(directory=PUBLIC), name="static")
