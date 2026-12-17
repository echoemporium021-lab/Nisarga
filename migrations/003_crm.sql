CREATE TABLE IF NOT EXISTS connections (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('pending','accepted','rejected','blocked')),
    name TEXT NOT NULL, company TEXT NOT NULL, designation TEXT NOT NULL,
    email TEXT NOT NULL, phone TEXT NOT NULL, website TEXT NOT NULL, message TEXT NOT NULL,
    source TEXT NOT NULL, created_at TEXT NOT NULL, decided_at TEXT,
    UNIQUE (id,owner_id)
);
CREATE INDEX IF NOT EXISTS connections_owner_status ON connections(owner_id,status,created_at);
CREATE TABLE IF NOT EXISTS connection_identities (
    owner_id TEXT NOT NULL, identity_key TEXT NOT NULL, request_id TEXT NOT NULL,
    PRIMARY KEY (owner_id,identity_key),
    FOREIGN KEY (request_id,owner_id) REFERENCES connections(id,owner_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS connection_consents (
    request_id TEXT PRIMARY KEY REFERENCES connections(id) ON DELETE CASCADE,
    shared_fields TEXT NOT NULL, consent_text TEXT NOT NULL, policy_version TEXT NOT NULL,
    consent_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_id TEXT UNIQUE,
    name TEXT NOT NULL, company TEXT NOT NULL, designation TEXT NOT NULL,
    email TEXT NOT NULL, phone TEXT NOT NULL, website TEXT NOT NULL,
    source TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]',
    important INTEGER NOT NULL DEFAULT 0 CHECK (important IN (0,1)),
    archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    UNIQUE(id,owner_id),
    FOREIGN KEY (request_id,owner_id) REFERENCES connections(id,owner_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS contacts_owner_date ON contacts(owner_id,created_at);
CREATE TABLE IF NOT EXISTS contact_notes (
    contact_id TEXT PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE,
    notes TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS leads (
    contact_id TEXT PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE,
    stage TEXT NOT NULL CHECK (stage IN ('New','Contacted','Interested','Meeting','Proposal','Won','Lost')),
    priority TEXT NOT NULL DEFAULT 'Normal' CHECK (priority IN ('Low','Normal','High')),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS follow_ups (
    contact_id TEXT PRIMARY KEY REFERENCES contacts(id) ON DELETE CASCADE,
    due_date TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS contact_history (
    id TEXT PRIMARY KEY, contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    action TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS history_contact_date ON contact_history(contact_id,created_at);
CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_id TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT,
    FOREIGN KEY (request_id,owner_id) REFERENCES connections(id,owner_id) ON DELETE CASCADE
);
