"""Exercise real SQL transactions, consent, review retries and private CRM controls."""
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from api import auth, crm
from api.core import db, now, security_middleware


class CrmJourney(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        env = patch.dict(os.environ, {"NISARGA_DB_PATH": str(Path(temp.name) / "crm.sqlite"), "DATABASE_URL": "", "NISARGA_ENV": "test", "VERCEL": ""})
        env.start()
        self.addCleanup(env.stop)
        self.app = FastAPI()
        self.app.middleware("http")(security_middleware)
        self.app.include_router(auth.router)
        self.app.include_router(crm.router)
        self.owner, self.other, self.visitor = [TestClient(self.app) for _ in range(3)]
        for n, client in enumerate([self.owner, self.other]):
            response = client.post("/api/auth/register", json={"email": f"owner{n}@example.org", "password":"long-unique-test-password"})
            self.assertEqual(response.status_code, 201, response.text)
            with db() as conn:
                conn.execute("INSERT INTO profiles(owner_id,slug,published,updated_at) VALUES(?,?,1,?)",
                             (response.json()["id"], f"owner{n}", now()))
        self.exchange = {"name":"A Visitor", "company":"Trade House", "email":"visitor@example.org", "phone":"+919900112233",
                         "message":"Private unselected message", "source":"qr", "share":["name","email","company"], "consent":True}
        self.url = "/api/public/owner0/connect"

    def test_consent_acceptance_isolation_and_contact_lifecycle(self):
        self.assertEqual(self.visitor.post(self.url, json={**self.exchange, "consent":False}).status_code, 422)
        self.assertEqual(self.visitor.post(self.url, json={**self.exchange, "share":["name"]}).status_code, 422)
        result = self.visitor.post(self.url, json=self.exchange)
        self.assertEqual(result.status_code, 201, result.text)
        self.assertEqual(self.visitor.post(self.url, json={**self.exchange, "email":"VISITOR@EXAMPLE.ORG"}).json(), result.json())
        self.assertEqual(self.visitor.get("/api/requests").status_code, 401)
        records = self.owner.get("/api/requests").json()["requests"]
        self.assertEqual(len(records), 1)
        record, = records
        self.assertEqual(record["phone"], "")
        self.assertEqual(record["message"], "")
        self.assertEqual(set(record["share"]), {"name","email","company"})
        self.assertEqual(record["consent_text"], crm.CONSENT)
        self.assertTrue(record["consent_at"])
        decision_url = f"/api/requests/{record['id']}/decision"
        self.assertEqual(self.other.post(decision_url, json={"decision":"accept"}).status_code, 404)
        accepted = self.owner.post(decision_url, json={"decision":"accept"})
        self.assertEqual(accepted.status_code, 200, accepted.text)
        self.assertEqual(self.owner.post(decision_url, json={"decision":"accept"}).json(), accepted.json())
        contact_url = f"/api/contacts/{accepted.json()['contact_id']}"
        self.assertEqual(self.other.get(contact_url).status_code, 404)
        self.assertEqual(self.other.patch(contact_url, json={"notes":"no access"}).status_code, 404)
        self.assertEqual(self.other.delete(contact_url,headers={"Origin":"http://testserver"}).status_code, 404)
        self.assertEqual(self.other.get("/api/contacts").json()["contacts"], [])
        update = self.owner.patch(contact_url, json={"notes":"Meet next week", "next_follow_up":"2026-12-14", "tags":["Delhi"], "important":True,"stage":"Meeting","priority":"High"})
        self.assertEqual(update.status_code, 200, update.text)
        self.assertEqual(self.owner.get("/api/contacts?q=delhi&section=important&sort=name").json()["contacts"][0]["notes"], "Meet next week")
        self.assertEqual(self.owner.get("/api/leads").json()["leads"][0]["next_follow_up"], "2026-12-14")
        self.assertGreaterEqual(len(self.owner.get(contact_url).json()["history"]), 2)
        self.assertEqual(self.owner.patch(contact_url, json={"archived":True}).status_code, 200)
        self.assertEqual(self.owner.get("/api/leads").json()["leads"], [])
        self.assertEqual(len(self.owner.get("/api/contacts?section=archived").json()["contacts"]), 1)
        self.assertEqual(self.owner.patch(contact_url, json={"archived":False}).status_code, 200)
        metrics = self.owner.get("/api/analytics").json()
        self.assertEqual((metrics["connection_requests"], metrics["accepted_connections"], metrics["leads_created"], metrics["conversion_rate"]), (1,1,1,100))
        self.assertEqual(self.other.get("/api/analytics").json()["leads_created"], 0)
        self.assertEqual(self.owner.delete(contact_url,headers={"Origin":"http://testserver"}).json(), {"deleted":True})
        self.assertEqual(self.owner.get(contact_url).status_code, 404)
        self.assertEqual(self.owner.get("/api/requests").json()["requests"], [])

    def test_concurrent_retry_and_block(self):
        def submit(_):
            with TestClient(self.app) as visitor:
                return visitor.post(self.url, json=self.exchange).status_code
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(list(pool.map(submit, range(4))), [201]*4)
        record, = self.owner.get("/api/requests").json()["requests"]
        url = f"/api/requests/{record['id']}/decision"
        self.assertEqual(self.owner.post(url, json={"decision":"block"}).json()["status"], "blocked")
        self.assertEqual(submit(None), 201)
        self.assertEqual(self.owner.post(url, json={"decision":"accept"}).status_code, 409)
        self.assertEqual(len(self.owner.get("/api/requests").json()["requests"]), 1)
        self.assertEqual(self.owner.get("/api/contacts").json()["contacts"], [])
        self.assertEqual(self.owner.get("/api/analytics").json()["connection_requests"], 1)

    def test_manual_lead_validation_and_search(self):
        response = self.owner.post("/api/contacts", json={"name":"Founder","stage":"New","priority":"High","tags":["Exhibitor"]})
        self.assertEqual(response.status_code, 201, response.text)
        url = f"/api/contacts/{response.json()['id']}"
        self.assertEqual(self.owner.patch(url, json={"website":"javascript:alert(1)"}).status_code, 422)
        self.assertEqual(self.owner.patch(url, json={"stage":"Unknown"}).status_code, 422)
        self.assertEqual(self.owner.get("/api/contacts?section=leads&q=exhibitor").json()["contacts"][0]["source"], "manual")
        self.assertEqual(self.owner.patch(url, json={"stage":None}).json()["stage"], None)
