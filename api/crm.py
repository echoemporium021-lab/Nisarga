"""Consent-based contact exchange and private, owner-scoped networking records."""
from __future__ import annotations

import hashlib
import json
import re
from datetime import date
from typing import Any, Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StrictBool

from .core import db, limit, now, owner, uid

router = APIRouter()
FIELDS = ("name", "company", "designation", "email", "phone", "website", "message")
CONTACT_FIELDS = FIELDS[:-1]
LENGTHS = dict(name=120, company=160, designation=120, email=254, phone=32, website=400, message=1200)
CONSENT = "I agree to share my selected details with this profile owner so they can review my request and follow up."
Stage = Literal["New", "Contacted", "Interested", "Meeting", "Proposal", "Won", "Lost"]
Priority = Literal["Low", "Normal", "High"]
Shared = Literal["name", "company", "designation", "email", "phone", "website", "message"]
RECEIVED = {"status": "received", "message": "Your connection request has been received."}


class StrictBody(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Exchange(StrictBody):
    name: str
    company: str = ""
    designation: str = ""
    email: str = ""
    phone: str = ""
    website: str = ""
    message: str = ""
    share: list[Shared] = Field(max_length=7)
    consent: StrictBool
    source: Literal["link", "qr", "nfc"] = "link"
    fax: str = ""


class Decision(StrictBody):
    decision: Literal["accept", "reject", "block"]


class ContactChanges(StrictBody):
    name: str | None = None
    company: str | None = None
    designation: str | None = None
    email: str | None = None
    phone: str | None = None
    website: str | None = None
    notes: str = Field(default="", max_length=8000)
    tags: list[str] = Field(default_factory=list, max_length=20)
    important: StrictBool = False
    archived: StrictBool = False
    stage: Stage | None = None
    priority: Priority = "Normal"
    next_follow_up: date | None = None


def check(condition: bool, detail: str) -> None:
    if not condition:
        raise HTTPException(422, detail)


def clean(field: str, value: str | None) -> str:
    value = (value or "").strip()
    check(len(value) <= LENGTHS[field], f"{field.capitalize()} is too long.")
    check(all(ord(c) >= 32 or c in "\n\t\r" for c in value), f"Invalid {field}.")
    if field == "name":
        check(bool(value), "Enter a name.")
    if field == "email" and value:
        check(bool(re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value)), "Enter a valid email address.")
    if field == "phone" and value:
        digits = re.sub(r"[^0-9]", "", value)
        check(bool(re.fullmatch(r"\+?[0-9() .-]+", value)) and 7 <= len(digits) <= 15, "Enter a valid phone number, including the country code when possible.")
    if field == "website" and value:
        try:
            parts = urlsplit(value)
            valid = parts.scheme in {"http", "https"} and bool(parts.hostname) and not parts.username and not parts.password
        except ValueError:
            valid = False
        check(valid, "Enter an http or https website URL.")
    return value


def record_event(conn, owner_id: str, kind: str) -> None:
    conn.execute("INSERT INTO analytics_events(id,owner_id,event_type,created_at) VALUES(?,?,?,?)",
                 (uid(), owner_id, kind, now()))


def record_history(conn, contact_id: str, action: str, detail: str) -> None:
    conn.execute("INSERT INTO contact_history(id,contact_id,action,detail,created_at) VALUES(?,?,?,?,?)",
                 (uid(), contact_id, action, detail, now()))


class AlreadyReceived(Exception):
    """Roll back the full exchange when any one shared identity is already registered."""


@router.post("/api/public/{slug}/connect", status_code=201)
def connect(slug: str, payload: Exchange, request: Request):
    # Venue Wi-Fi can put hundreds of independent visitors behind one public IP.
    limit(request, "connection-request-global", 240, 60)
    limit(request, f"connection-request:{slug}", 60, 60)
    check(payload.consent is True, "Consent is required to share your details.")
    selected = set(payload.share)
    check("name" in selected, "Include your name in the shared details.")
    values = {field: clean(field, getattr(payload, field)) if field in selected else "" for field in FIELDS}
    check(bool(values["email"] or values["phone"]), "Choose an email address or phone number to share.")
    identities = []
    if values["email"]:
        identities.append("email:" + values["email"].casefold())
    if values["phone"]:
        identities.append("phone:" + re.sub(r"[^0-9]", "", values["phone"]))
    if slug == "demo":
        raise HTTPException(403, "This demonstration profile does not collect contacts.")
    try:
        with db() as conn:
            profile = conn.execute("SELECT owner_id FROM profiles WHERE slug=? AND published=1", (slug,)).fetchone()
            if not profile:
                raise HTTPException(404, "Published profile not found.")
            if payload.fax:
                return RECEIVED
            owner_id = profile["owner_id"]
            conn.set_owner(owner_id)
            if conn.postgres:
                current = conn.execute("""SELECT owner_id FROM profiles WHERE owner_id=? AND slug=?
                    AND published=1 FOR SHARE""", (owner_id, slug)).fetchone()
                if not current:
                    raise HTTPException(404, "Published profile not found.")
            request_id, timestamp = uid(), now()
            conn.execute("""INSERT INTO connections
                (id,owner_id,status,name,company,designation,email,phone,website,message,source,created_at)
                VALUES(?,?,'pending',?,?,?,?,?,?,?,?,?)""",
                         (request_id, owner_id, *values.values(), payload.source, timestamp))
            for identity in sorted(identities):
                key = hashlib.sha256(identity.encode()).hexdigest()
                result = conn.execute("""INSERT INTO connection_identities(owner_id,identity_key,request_id)
                    VALUES(?,?,?) ON CONFLICT(owner_id,identity_key) DO NOTHING""", (owner_id, key, request_id))
                if result.rowcount == 0:
                    raise AlreadyReceived
            shared = [f for f in FIELDS if f in selected and values[f]]
            conn.execute("""INSERT INTO connection_consents(request_id,shared_fields,consent_text,policy_version,consent_at)
                VALUES(?,?,?,'1',?)""", (request_id, json.dumps(shared), CONSENT, timestamp))
            conn.execute("INSERT INTO notifications(id,owner_id,request_id,message,created_at) VALUES(?,?,?,?,?)",
                         (uid(), owner_id, request_id, "New connection request", timestamp))
            record_event(conn, owner_id, "connection_request")
    except AlreadyReceived:
        pass
    return RECEIVED


def list_owner_requests(owner_id: str) -> list[dict]:
    with db() as conn:
        rows = conn.execute("""SELECT r.id,r.status,r.name,r.company,r.designation,r.email,r.phone,
            r.website,r.message,r.source,r.created_at,r.decided_at,c.shared_fields,c.consent_text,c.consent_at,c.policy_version
            FROM connections r JOIN connection_consents c ON c.request_id=r.id
            WHERE r.owner_id=? ORDER BY r.created_at DESC,r.id""", (owner_id,)).fetchall()
    results = []
    for row in rows:
        item = dict(row)
        item["share"] = json.loads(item.pop("shared_fields"))
        results.append(item)
    return results


@router.get("/api/requests")
def requests_index(request: Request):
    return {"requests": list_owner_requests(owner(request))}


CONTACT_SELECT = """SELECT c.id,c.name,c.company,c.designation,c.email,c.phone,c.website,c.source,
    c.important,c.archived,c.tags,c.created_at,c.updated_at,
    COALESCE(n.notes,'') AS notes,l.stage,l.created_at AS lead_created_at,COALESCE(l.priority,'Normal') AS priority,
    f.due_date AS next_follow_up
    FROM contacts c
    LEFT JOIN contact_notes n ON n.contact_id=c.id
    LEFT JOIN leads l ON l.contact_id=c.id
    LEFT JOIN follow_ups f ON f.contact_id=c.id
    WHERE c.owner_id=?"""


def present_contact(row) -> dict:
    item = dict(row)
    item["important"] = bool(item["important"])
    item["archived"] = bool(item["archived"])
    item["tags"] = json.loads(item["tags"])
    return item


def list_owner_contacts(owner_id: str) -> list[dict]:
    with db() as conn:
        rows = conn.execute(CONTACT_SELECT + " ORDER BY c.created_at DESC,c.id", (owner_id,)).fetchall()
    return [present_contact(r) for r in rows]


def read_contact(conn, owner_id: str, contact_id: str, include_history: bool = False) -> dict:
    row = conn.execute(CONTACT_SELECT + " AND c.id=?", (owner_id, contact_id)).fetchone()
    if not row:
        raise HTTPException(404, "Contact not found.")
    result = present_contact(row)
    if include_history:
        rows = conn.execute("""SELECT action,detail,created_at FROM contact_history WHERE contact_id=?
            ORDER BY created_at DESC,id""", (contact_id,)).fetchall()
        result["history"] = [dict(r) for r in rows]
    return result


def get_owner_contact(owner_id: str, contact_id: str) -> dict:
    with db() as conn:
        return read_contact(conn, owner_id, contact_id, True)


def new_contact(conn, owner_id: str, values: dict, source: str, request_id: str | None = None) -> str:
    contact_id, timestamp = uid(), now()
    conn.execute("""INSERT INTO contacts
        (id,owner_id,request_id,name,company,designation,email,phone,website,source,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
                 (contact_id, owner_id, request_id, *(values.get(f, "") for f in CONTACT_FIELDS), source, timestamp, timestamp))
    record_history(conn, contact_id, "created", "Accepted connection request" if request_id else "Contact created")
    return contact_id


@router.post("/api/requests/{request_id}/decision")
def decide(request_id: str, payload: Decision, request: Request):
    owner_id = owner(request)
    status = {"accept": "accepted", "reject": "rejected", "block": "blocked"}[payload.decision]
    with db() as conn:
        # Updating only pending requests claims this decision atomically, including on retries.
        changed = conn.execute("""UPDATE connections SET status=?,decided_at=? WHERE id=? AND owner_id=?
            AND status='pending'""", (status, now(), request_id, owner_id)).rowcount
        row = conn.execute("SELECT * FROM connections WHERE id=? AND owner_id=?", (request_id, owner_id)).fetchone()
        if not row:
            raise HTTPException(404, "Request not found.")
        if row["status"] != status:
            raise HTTPException(409, "This request has already been reviewed.")
        contact_id = None
        if changed:
            conn.execute("UPDATE notifications SET read_at=? WHERE owner_id=? AND request_id=?", (now(), owner_id, request_id))
        if status == "accepted":
            if changed:
                contact_id = new_contact(conn, owner_id, dict(row), row["source"], request_id)
                if row["message"]:
                    record_history(conn, contact_id, "visitor_message", row["message"])
                record_event(conn, owner_id, "connection_accepted")
            else:
                saved = conn.execute("SELECT id FROM contacts WHERE owner_id=? AND request_id=?", (owner_id, request_id)).fetchone()
                contact_id = saved["id"] if saved else None
    return {"status": status, "contact_id": contact_id}


@router.get("/api/contacts")
def contacts_index(request: Request, q: str = "", section: Literal["all","important","leads","follow-ups","archived","accepted"] = "all",
                   sort: Literal["recent","name","follow-up"] = "recent"):
    contacts = list_owner_contacts(owner(request))
    term = q.casefold().strip()
    def matches(contact):
        if section == "archived":
            include = contact["archived"]
        elif section == "all":
            include = True
        else:
            include = not contact["archived"] and {
                "important": contact["important"], "leads": bool(contact["stage"]),
                "follow-ups": bool(contact["next_follow_up"]), "accepted": contact["source"] != "manual"
            }[section]
        searchable = " ".join([*(contact[f] for f in CONTACT_FIELDS), contact["notes"], *contact["tags"]])
        return include and term in searchable.casefold()
    contacts = [c for c in contacts if matches(c)]
    if sort == "name":
        contacts.sort(key=lambda c: c["name"].casefold())
    elif sort == "follow-up":
        contacts.sort(key=lambda c: c["next_follow_up"] or "9999-12-31")
    return {"contacts": contacts}


@router.get("/api/leads")
def leads_index(request: Request):
    return {"leads": [c for c in list_owner_contacts(owner(request)) if c["stage"] and not c["archived"]]}


@router.get("/api/contacts/{contact_id}")
def contact_detail(contact_id: str, request: Request):
    return get_owner_contact(owner(request), contact_id)


def apply_changes(conn, owner_id: str, contact_id: str, fields: dict[str, Any], previous: dict) -> None:
    changed = {}
    for key, value in fields.items():
        if key in CONTACT_FIELDS:
            value = clean(key, value)
        elif key == "tags":
            value = list(dict.fromkeys(t.strip() for t in value if t.strip()))
            check(all(len(t) <= 60 for t in value), "Each tag may have up to 60 characters.")
        elif key == "next_follow_up":
            value = value.isoformat() if value else None
        if previous.get(key) != value:
            changed[key] = value
    if not changed:
        return
    timestamp = now()
    for field in (*CONTACT_FIELDS, "important", "archived", "tags"):
        if field in changed:
            value = changed[field]
            if field in ("important", "archived"):
                value = int(value)
            if field == "tags":
                value = json.dumps(value)
            # Column names are exclusively from the fixed tuple above.
            conn.execute(f"UPDATE contacts SET {field}=? WHERE id=? AND owner_id=?", (value, contact_id, owner_id))
    if "notes" in changed:
        conn.execute("""INSERT INTO contact_notes(contact_id,notes,updated_at) VALUES(?,?,?)
            ON CONFLICT(contact_id) DO UPDATE SET notes=excluded.notes,updated_at=excluded.updated_at""",
                     (contact_id, changed["notes"], timestamp))
    if "next_follow_up" in changed:
        if changed["next_follow_up"]:
            conn.execute("""INSERT INTO follow_ups(contact_id,due_date,updated_at) VALUES(?,?,?)
                ON CONFLICT(contact_id) DO UPDATE SET due_date=excluded.due_date,updated_at=excluded.updated_at""",
                         (contact_id, changed["next_follow_up"], timestamp))
        else:
            conn.execute("DELETE FROM follow_ups WHERE contact_id=?", (contact_id,))
    if "stage" in changed or "priority" in changed:
        stage = fields.get("stage", previous["stage"])
        if stage:
            conn.execute("""INSERT INTO leads(contact_id,stage,priority,created_at,updated_at) VALUES(?,?,?,?,?)
                ON CONFLICT(contact_id) DO UPDATE SET stage=excluded.stage,priority=excluded.priority,
                updated_at=excluded.updated_at""", (contact_id, stage, fields.get("priority", previous["priority"]), timestamp, timestamp))
            if not previous["stage"]:
                record_event(conn, owner_id, "lead_created")
        else:
            if "priority" in changed and changed["priority"] != "Normal":
                raise HTTPException(422, "Choose a lead stage before setting its priority.")
            conn.execute("DELETE FROM leads WHERE contact_id=?", (contact_id,))
    labels = {"stage": "Lead stage", "priority": "Priority", "next_follow_up": "Next follow-up"}
    details = [f"{labels[k]}: {v or 'cleared'}" if k in labels else k.replace("_", " ").capitalize() for k,v in changed.items()]
    record_history(conn, contact_id, "updated", ", ".join(details))
    conn.execute("UPDATE contacts SET updated_at=? WHERE id=? AND owner_id=?", (timestamp, contact_id, owner_id))


@router.post("/api/contacts", status_code=201)
def create_contact(payload: ContactChanges, request: Request):
    owner_id = owner(request)
    fields = payload.model_dump(exclude_unset=True)
    identities = {f: clean(f, fields.pop(f, "")) for f in CONTACT_FIELDS}
    with db() as conn:
        contact_id = new_contact(conn, owner_id, identities, "manual")
        apply_changes(conn, owner_id, contact_id, fields, read_contact(conn, owner_id, contact_id))
        return read_contact(conn, owner_id, contact_id, True)


@router.patch("/api/contacts/{contact_id}")
def edit_contact(contact_id: str, payload: ContactChanges, request: Request):
    owner_id = owner(request)
    with db() as conn:
        # Serialize read-modify-write for this contact so concurrent independent edits are preserved.
        conn.execute("UPDATE contacts SET updated_at=updated_at WHERE id=? AND owner_id=?", (contact_id, owner_id))
        previous = read_contact(conn, owner_id, contact_id)
        apply_changes(conn, owner_id, contact_id, payload.model_dump(exclude_unset=True), previous)
        return read_contact(conn, owner_id, contact_id, True)


@router.delete("/api/contacts/{contact_id}")
def delete_contact(contact_id: str, request: Request):
    owner_id = owner(request)
    with db() as conn:
        row = conn.execute("SELECT request_id FROM contacts WHERE id=? AND owner_id=?", (contact_id, owner_id)).fetchone()
        if not row:
            raise HTTPException(404, "Contact not found.")
        conn.execute("DELETE FROM contacts WHERE id=? AND owner_id=?", (contact_id, owner_id))
        if row["request_id"]:
            conn.execute("DELETE FROM connections WHERE id=? AND owner_id=?", (row["request_id"], owner_id))
    return {"deleted": True}


@router.get("/api/analytics")
def analytics(request: Request):
    owner_id = owner(request)
    with db() as conn:
        rows = conn.execute("""SELECT event_type,COUNT(*) AS count FROM analytics_events
            WHERE owner_id=? GROUP BY event_type""", (owner_id,)).fetchall()
    counts = {r["event_type"]: r["count"] for r in rows}
    result = {key: counts.get(event, 0) for key, event in {
        "profile_views":"profile_view", "qr_scans":"qr_scan", "connection_requests":"connection_request",
        "accepted_connections":"connection_accepted", "leads_created":"lead_created",
    }.items()}
    total = result["connection_requests"]
    result["conversion_rate"] = round(100 * result["accepted_connections"] / total, 1) if total else 0
    return result
