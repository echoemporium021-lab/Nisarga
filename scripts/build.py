"""Validate the files and FastAPI routes used by the Vercel Python build."""
import compileall
from html.parser import HTMLParser
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class AssetReferences(HTMLParser):
    def handle_starttag(self, tag, attrs):
        for attr, value in attrs:
            if attr in {"src", "href"} and value and value.startswith("/static/"):
                path = ROOT / "public" / value.removeprefix("/static/").split("?")[0].split("#")[0]
                if not path.is_file():
                    raise RuntimeError(f"Missing asset {path.name}")


def build():
    if not compileall.compile_dir(ROOT / "api", quiet=1):
        raise RuntimeError("Backend syntax check failed")
    from main import app
    schema = app.openapi()
    paths = schema["paths"]
    for route in ["/api/auth/register", "/api/profile", "/api/public/{slug}", "/api/public/{slug}/connect",
                  "/api/contacts", "/api/leads", "/api/assistant/chat", "/api/public/{slug}/chat"]:
        if route not in paths:
            raise RuntimeError(f"Missing API route {route}")
    for file in ["index.html", "profile.html", "auth.html", "dashboard.html", "unavailable.html"]:
        AssetReferences().feed((ROOT / "public" / file).read_text())
    template = (ROOT / "public/profile.html").read_text()
    assert "<!--NISARGA_PROFILE_DATA-->" in template
    print(f"ASGI production entry point, {len(paths)} API paths, page templates and local asset references verified.")


if __name__ == "__main__":
    build()
