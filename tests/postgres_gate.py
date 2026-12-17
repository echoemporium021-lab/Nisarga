"""CI-only acceptance check on the disposable PostgreSQL service, using its runtime role."""
import os
import uuid
from fastapi.testclient import TestClient
from main import app
from api.core import db, scoped_owner


def run():
    assert os.environ.get("NISARGA_DISPOSABLE_POSTGRES") == "1", "Use only an isolated CI database"
    tag = uuid.uuid4().hex[:10]
    with TestClient(app) as a, TestClient(app) as b, TestClient(app) as visitor:
        def register(client, label):
            response = client.post("/api/auth/register", json={"email":f"{label}-{tag}@example.test","password":uuid.uuid4().hex})
            response.raise_for_status()
            return client.get("/api/auth/me").json()["id"]

        first, second = register(a,"owner"), register(b,"peer")
        slug = f"business-{tag}"
        a.put("/api/profile", json={"slug":slug,"full_name":"Event Owner","company":"Event Studio","published":True}).raise_for_status()
        visitor.get(f"/u/{slug}?via=qr").raise_for_status()
        visitor.post(f"/api/public/{slug}/connect", json={"name":"Event Guest","email":"guest@example.test",
                     "share":["name","email"],"consent":True,"source":"qr"}).raise_for_status()
        request = a.get("/api/requests").json()["requests"][0]
        saved = a.post(f"/api/requests/{request['id']}/decision", json={"decision":"accept"})
        saved.raise_for_status()
        contact = saved.json()["contact_id"]
        a.patch(f"/api/contacts/{contact}", json={"stage":"New","notes":"Met at the event"}).raise_for_status()
        a.post("/api/assistant/chat",json={"message":"Draft a follow-up","contact_id":contact,"draft_type":"whatsapp"}).raise_for_status()
        assert b.get(f"/api/contacts/{contact}").status_code == 404
        # These unfiltered reads exercise the database's RLS, independent of API predicates.
        with scoped_owner(first), db() as tx:
            assert tx.execute("SELECT id FROM contacts WHERE id=?",(contact,)).fetchone()
        for principal in (second, ""):
            with scoped_owner(principal), db() as tx:
                assert not tx.execute("SELECT id FROM contacts WHERE id=?",(contact,)).fetchone()
                assert not tx.execute("SELECT notes FROM contact_notes WHERE contact_id=?",(contact,)).fetchone()
    print("PostgreSQL public exchange, CRM acceptance, draft and direct runtime-role isolation passed.")


if __name__ == "__main__":
    run()
