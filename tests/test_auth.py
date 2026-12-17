"""Real HTTP cookies and a fresh SQLite database for each case. No outgoing mail."""
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.auth import router
from api.core import db, digest, init_db, security_middleware

PASSWORD = "Bharat fixture phrase 46!"
EMAIL = "owner-auth@example.test"


class AccountTests(unittest.TestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tempdir.cleanup)
        env = patch.dict(os.environ, {"NISARGA_DB_PATH": str(Path(self.tempdir.name) / "db.sqlite3"),
                                     "DATABASE_URL": "", "VERCEL": "", "NISARGA_ENV": "",
                                     "SITE_ORIGIN": "", "VERCEL_URL": "", "SMTP_HOST": "", "SMTP_FROM": ""})
        env.start()
        self.addCleanup(env.stop)
        self.app = FastAPI()
        self.app.middleware("http")(security_middleware)
        self.app.include_router(router)
        self.client = TestClient(self.app)
        self.addCleanup(self.client.close)
        init_db()

    def register(self):
        res = self.client.post("/api/auth/register", json={"email": EMAIL.upper(), "password": PASSWORD})
        self.assertEqual(res.status_code, 201, res.text)
        self.assertEqual(res.json()["email"], EMAIL)
        return res

    def test_session_lifecycle_and_revocation(self):
        response = self.register()
        self.assertIn("httponly", response.headers["set-cookie"].lower())
        self.assertIn("samesite=lax", response.headers["set-cookie"].lower())
        self.assertIn("no-store", self.client.get("/api/auth/me").headers["cache-control"])
        token = self.client.cookies.get("nisarga_session")
        with db() as tx:
            user = tx.execute("SELECT password_hash FROM users WHERE email=?", (EMAIL,)).fetchone()
            session = tx.execute("SELECT token_hash FROM sessions WHERE token_hash=?", (digest(token),)).fetchone()
        self.assertNotIn(PASSWORD, user["password_hash"])
        self.assertTrue(user["password_hash"].startswith("scrypt-v1:"))
        self.assertNotEqual(token, session["token_hash"])
        self.assertEqual(self.client.post("/api/auth/logout", json={}).status_code, 200)
        with TestClient(self.app, cookies={"nisarga_session":token}) as prior_session:
            self.assertEqual(prior_session.get("/api/auth/me").status_code, 401)
        self.assertEqual(self.client.post("/api/auth/login", json={"email": EMAIL, "password": "incorrect"}).status_code,401)
        signed_in = self.client.post("/api/auth/login", json={"email":EMAIL, "password":PASSWORD})
        self.assertEqual(signed_in.json()["id"], response.json()["id"])
        self.assertNotEqual(token, self.client.cookies.get("nisarga_session"))
        with db() as tx:
            tx.execute("UPDATE sessions SET expires_at=?", (int(time.time())-5,))
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)

    def test_stale_form_cannot_write_under_another_active_account(self):
        self.register()
        response = self.client.post("/api/auth/delete", json={"password": PASSWORD},
                                    headers={"X-Nisarga-Owner": "different-account"})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.client.get("/api/auth/me").json()["email"], EMAIL)

    def test_cross_origin_actions_and_body_bounds(self):
        self.register()
        for headers in ({"Origin":"https://elsewhere.example"}, {"sec-fetch-site":"cross-site"}):
            self.assertEqual(self.client.post("/api/auth/logout", json={}, headers=headers).status_code,403)
        self.assertEqual(self.client.post("/api/auth/logout", data={"x":1}).status_code,403)
        self.assertEqual(self.client.get("/api/auth/me").status_code,200)
        oversized = self.client.post("/api/auth/reset", content=b"x"*4200000, headers={"content-type":"application/json"})
        self.assertEqual(oversized.status_code,413)

    def test_recovery_rotates_and_revokes_credentials(self):
        self.register()
        self.assertEqual(self.client.post("/api/auth/recover", json={"email":EMAIL}).status_code,503)
        with patch.dict(os.environ, {"SITE_ORIGIN":"https://event.test", "SMTP_FROM":"from@example.test", "SMTP_HOST":"smtp.example.test"}), patch("api.auth._send_reset") as mail:
            unknown = self.client.post("/api/auth/recover",json={"email":"unknown@example.test"})
            req = self.client.post("/api/auth/recover",json={"email":EMAIL})
            self.assertEqual(unknown.json(), req.json())
            self.assertEqual(req.status_code,202)
            token = mail.call_args.args[1]
        self.assertNotIn(token, req.text)
        updated = {"token":token, "password":"Another happy testing phrase"}
        self.assertEqual(self.client.post("/api/auth/reset", json=updated).status_code,200)
        self.assertEqual(self.client.post("/api/auth/reset", json=updated).status_code,400)
        self.assertEqual(self.client.get("/api/auth/me").status_code,401)
        self.assertEqual(self.client.post("/api/auth/login", json={"email":EMAIL, "password":PASSWORD}).status_code,401)
        self.assertEqual(self.client.post("/api/auth/login", json={"email":EMAIL, "password":updated["password"]}).status_code,200)

    def test_account_deletion_requires_reauthentication(self):
        self.register()
        self.assertEqual(self.client.post("/api/auth/delete", json={"password":"wrong"}).status_code,403)
        self.assertEqual(self.client.get("/api/auth/me").status_code,200)
        self.assertEqual(self.client.post("/api/auth/delete", json={"password":PASSWORD}).status_code,200)
        self.assertEqual(self.client.get("/api/auth/me").status_code,401)
        with db() as tx:
            self.assertIsNone(tx.execute("SELECT id FROM users WHERE email=?", (EMAIL,)).fetchone())

    def test_secure_session_cookie_on_https(self):
        with TestClient(self.app, base_url="https://secure.test") as tls_client:
            res = tls_client.post("/api/auth/register", json={"email":EMAIL,"password":PASSWORD})
            cookie = res.headers["set-cookie"]
            self.assertIn("__Host-nisarga_session=", cookie)
            self.assertIn("secure", cookie.lower())
            self.assertNotIn("domain=", cookie.lower())
            self.assertEqual(tls_client.get("/api/auth/me").status_code,200)

    def test_serverless_refuses_ephemeral_database(self):
        with patch.dict(os.environ, {"VERCEL":"1", "DATABASE_URL":""}):
            with self.assertRaisesRegex(RuntimeError, "persistent PostgreSQL"):
                init_db()

    def test_rate_limit_persists_in_database(self):
        for i in range(3):
            # Missing email delivery keeps recovery disabled and cannot dispatch mail.
            response = self.client.post("/api/auth/reset", json={"token":"x"*43, "password":PASSWORD})
            self.assertEqual(response.status_code,400)
        with db() as tx:
            tx.execute("UPDATE rate_limits SET hits=100000")
        refused = self.client.post("/api/auth/reset", json={"token":"x"*43, "password":PASSWORD})
        self.assertEqual(refused.status_code,429)
        self.assertGreater(int(refused.headers["retry-after"]),0)


if __name__ == "__main__":
    unittest.main()
