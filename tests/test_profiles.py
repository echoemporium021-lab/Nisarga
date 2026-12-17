import io
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree

from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from api import auth, core, profiles
from tests.qr_decode import decode_png


class ProfileJourney(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        env = patch.dict(os.environ, {"NISARGA_DB_PATH": str(Path(self.directory.name) / "check.db"),
                                      "DATABASE_URL": "", "VERCEL": "", "VERCEL_URL": "",
                                      "SITE_ORIGIN": "", "NISARGA_ENV": "test"})
        env.start()
        self.addCleanup(env.stop)
        app = FastAPI()
        app.include_router(auth.router)
        app.include_router(profiles.router)
        app.middleware("http")(core.security_middleware)
        self.business = TestClient(app)
        self.visitor = TestClient(app)
        signup = self.business.post("/api/auth/register", json={"email": "owner@example.test",
                                    "password": "synthetic-event-passphrase"})
        self.assertEqual(signup.status_code, 201, signup.text)
        self.profile = {"full_name": "Test owner", "company": "Local test",
                        "slug": "test-qr", "published": True, "email": "private@example.test",
                        "website": "https://example.test", "phone": "+91 98765 43210", "show_phone": True,
                        "knowledge": [{"question": "What services?", "answer": "Digital design."}]}

    def test_published_qr_privacy_and_withdrawal(self):
        route = "/api/profile"
        self.assertEqual(self.visitor.get(route).status_code, 401)
        result = self.business.put(route, json=self.profile)
        self.assertEqual(result.status_code, 200, result.text)
        result = self.visitor.get("/api/public/test-qr")
        self.assertEqual(result.status_code, 200)
        self.assertNotIn(self.profile["email"], result.text)
        self.assertNotIn("owner@example.test", result.text)
        self.assertNotIn("owner_id", result.json())
        self.assertEqual(result.json()["phone"], self.profile["phone"])
        self.assertEqual(result.json()["knowledge"], self.profile["knowledge"])
        png = self.business.get(route + "/qr.png?download=1")
        self.assertIn("attachment", png.headers["content-disposition"])
        self.assertEqual(decode_png(png.content), "http://testserver/u/test-qr?via=qr")
        svg = self.business.get(route + "/qr.svg")
        self.assertTrue(ElementTree.fromstring(svg.content).tag.endswith("svg"))
        self.assertEqual(self.business.put(route, json={"slug": "new-name"}).status_code, 409)
        self.assertEqual(self.business.put(route, json={"published": False}).status_code, 200)
        self.assertEqual(self.visitor.get("/api/public/test-qr").status_code, 404)
        self.assertEqual(self.business.get(route + "/qr.png").status_code, 409)
        self.assertEqual(self.business.put(route, json={"slug": "new-name"}).status_code, 409)

    def test_draft_asset_visibility(self):
        route = "/api/profile/assets/photo"
        image = io.BytesIO()
        Image.new("RGB", (220, 150), "green").save(image, format="PNG")
        header = {"origin": "http://testserver"}
        response = self.business.post(route, files={"file": ("image.png", image.getvalue(), "image/png")},
                                      headers=header)
        self.assertEqual(response.status_code, 200, response.text)
        path = response.json()["photo_url"]
        self.assertEqual(self.visitor.get(path).status_code, 404)
        self.assertEqual(self.business.get(path).headers["content-type"], "image/webp")
        self.assertEqual(self.business.put("/api/profile", json=self.profile).status_code, 200)
        self.assertEqual(self.visitor.get(path).status_code, 200)
        self.assertEqual(self.business.put("/api/profile", json={"published": False}).status_code, 200)
        self.assertEqual(self.visitor.get(path).status_code, 404)
        rejected = self.business.post(route, files={"file": ("text.png", b"invalid", "image/png")}, headers=header)
        self.assertEqual(rejected.status_code, 422)
        self.assertEqual(self.business.delete(route, headers=header).status_code, 200)
        self.assertEqual(self.business.get(path).status_code, 404)

    def test_publishing_validation_and_views(self):
        route = "/api/profile"
        for payload in ({"published": True}, {"website": "javascript:prompt()"},
                        {"phone": "012"}, {"slug": "demo"}, {"show_email": "false"}):
            with self.subTest(payload=payload):
                self.assertEqual(self.business.put(route, json=payload).status_code, 422)
        self.assertEqual(self.business.put(route, json=self.profile).status_code, 200)
        profiles.track_view(self.profile["slug"], "qr")
        profiles.track_view(self.profile["slug"])
        profiles.track_view("demo", "qr")
        with core.db() as conn:
            events = conn.execute("SELECT event_type FROM analytics_events").fetchall()
        self.assertCountEqual([e["event_type"] for e in events], ["profile_view", "qr_scan", "profile_view"])
        self.assertTrue(self.visitor.get("/api/public/demo").json()["demo"])


if __name__ == "__main__":
    unittest.main()
