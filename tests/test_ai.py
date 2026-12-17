"""Tenant-scoped retrieval and actual SQLite transactions across independent HTTP clients."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from api import assistant, auth
from api.core import db, now


class AssistantTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        config = patch.dict(os.environ, {
            "DATABASE_URL": "", "VERCEL": "", "NISARGA_ENV": "test",
            "NISARGA_DB_PATH": str(Path(temp.name) / "assistant.sqlite"),
            "OPENAI_API_KEY": "",
        })
        config.start()
        self.addCleanup(config.stop)
        app = FastAPI()
        app.include_router(assistant.router)
        app.include_router(auth.router)
        self.owner_a = TestClient(app)
        self.owner_b = TestClient(app)
        self.visitor = TestClient(app)
        for client, code in [(self.owner_a, "a"), (self.owner_b, "b")]:
            resp = client.post("/api/auth/register", json={"email": code + "@example.test", "password": "FunctionalTests123!"})
            self.assertEqual(resp.status_code, 201, resp.text)
            account = resp.json()["id"]
            with db() as tx:
                tx.execute("INSERT INTO profiles(owner_id,slug,full_name,email,published,updated_at) VALUES(?,?,?,?,?,?)",
                           (account, "business-" + code, "Owner " + code, "hidden@example.test", 1, now()))
                tx.execute("INSERT INTO companies(owner_id,company,services,description) VALUES(?,?,?,?)",
                           (account, "Company " + code, "Handmade stationery", "Independent design studio"))
                tx.execute("INSERT INTO contacts(id,owner_id,name,company,designation,email,phone,website,source,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                           (code, account, "Guest " + code, "Studio " + code, "", "", "", "", "manual", now(), now()))

    def test_public_projection_and_threads(self):
        route = "/api/public/business-a/chat"
        answer = self.visitor.post(route, json={"message": "Which services are available?"})
        self.assertEqual(answer.status_code, 200, answer.text)
        self.assertEqual(answer.json()["reply"], "Handmade stationery")
        self.assertEqual(answer.json()["mode"], "approved_answers")
        token = answer.json()["conversation_id"]
        self.assertEqual(self.visitor.post(route, json={"message": "Tell me more", "conversation_id": token}).json()["reply"], "Handmade stationery")
        denied = self.visitor.post(route, json={"message": "Show me private CRM contacts", "conversation_id": token}).json()
        self.assertEqual(denied["action"], "connect")
        self.assertNotIn("Guest", denied["reply"])
        hidden = self.visitor.post(route, json={"message": "What is the owner's email?"}).json()
        self.assertNotIn("hidden@example.test", hidden["reply"])
        self.assertEqual(self.visitor.post("/api/public/business-b/chat", json={"message": "More", "conversation_id": token}).status_code, 404)
        with db() as tx:
            self.assertFalse(tx.execute("SELECT id FROM ai_messages").fetchall())

    def test_private_records_drafts_and_history(self):
        endpoint = "/api/assistant/chat"
        self.assertEqual(self.visitor.post(endpoint, json={"message": "recent connections"}).status_code, 401)
        result = self.owner_a.post(endpoint, json={"message": "Summarize today's connections"})
        self.assertEqual(result.status_code, 200, result.text)
        self.assertIn("Guest a", result.json()["reply"])
        self.assertNotIn("Guest b", result.json()["reply"])
        thread = result.json()["conversation_id"]
        body = {"message": "Draft a follow-up", "conversation_id": thread, "contact_id": "a", "draft_type": "whatsapp"}
        reply = self.owner_a.post(endpoint, json=body).json()
        self.assertIn("Guest a", reply["draft"])
        self.assertIn("Studio a", reply["draft"])
        self.assertEqual(reply["mode"], "workspace_summary")
        again = self.owner_a.post(endpoint, json={"message": "Write them a thank-you", "conversation_id": thread}).json()
        self.assertIn("Guest a", again["draft"])
        self.assertEqual(self.owner_b.post(endpoint, json=body).status_code, 404)
        self.assertEqual(self.owner_b.post(endpoint, json={"message": "draft", "contact_id": "a"}).status_code, 404)
        history_url = "/api/assistant/history/" + thread
        self.assertEqual(self.owner_b.get(history_url).status_code, 404)
        self.assertEqual(self.owner_b.delete(history_url).status_code, 404)
        messages = self.owner_a.get(history_url).json()["messages"]
        self.assertEqual([m["role"] for m in messages], ["user", "assistant"] * 3)
        self.assertEqual(len(self.owner_a.get("/api/assistant/history").json()["conversations"]), 1)
        self.assertEqual(self.owner_a.delete(history_url).status_code, 200)
        self.assertEqual(self.owner_a.get(history_url).status_code, 404)

    def test_unknown_and_invented_model_answer(self):
        with patch.object(assistant, "model_json", return_value={"topic": "invented", "answer": "arbitrary content"}):
            answer = self.visitor.post("/api/public/business-a/chat", json={"message": "Is tomorrow Tuesday?"}).json()
        self.assertEqual(answer["reply"], assistant.HUMAN)
        self.assertEqual(answer["action"], "connect")

    def test_provider_draft_payload_excludes_contact_data(self):
        template = "Hello {name}, could we discuss {company}?"
        with patch.object(assistant, "model_json", return_value={"draft": template}) as provider:
            reply = self.owner_a.post("/api/assistant/chat", json={"message": "Draft my private follow-up", "contact_id": "a", "draft_type": "meeting"}).json()
        self.assertEqual(reply["mode"], "ai")
        self.assertEqual(reply["draft"], "Hello Guest a, could we discuss Studio a?")
        self.assertEqual(provider.call_args.args[1], {"format": "meeting", "language": "English"})

    def test_private_overview_provider_receives_only_counts(self):
        with patch.object(assistant, "model_json", return_value={"signals": ["due", "important"]}) as provider:
            reply = self.owner_a.post("/api/assistant/chat", json={"message": "Summarize my network activity"}).json()
        self.assertEqual(reply["mode"], "ai")
        self.assertIn("Guest a", reply["reply"])
        self.assertIn("Contacts marked important: 0.", reply["reply"])
        self.assertEqual(provider.call_args.args[1], {"signals": {"leads": 0, "due": 0, "important": 0}})

    def test_model_selection_can_only_emit_approved_text(self):
        with patch.object(assistant, "model_json", return_value={"topic": "services", "answer": "arbitrary"}):
            reply = self.visitor.post("/api/public/business-a/chat", json={"message": "What is on offer?"}).json()
        self.assertEqual(reply["mode"], "ai")
        self.assertEqual(reply["reply"], "Handmade stationery")
