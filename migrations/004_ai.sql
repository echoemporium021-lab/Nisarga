CREATE TABLE IF NOT EXISTS ai_conversations (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_contact_id TEXT
);
CREATE INDEX IF NOT EXISTS ai_conversations_owner_updated ON ai_conversations(owner_id, updated_at);
CREATE TABLE IF NOT EXISTS ai_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_messages_conversation ON ai_messages(conversation_id, created_at);
-- Anonymous chat needs only a short-lived topic hint. No visitor transcripts or contact details.
CREATE TABLE IF NOT EXISTS ai_public_threads (
    token_digest TEXT PRIMARY KEY,
    slug TEXT NOT NULL,
    topic TEXT NOT NULL,
    expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_public_threads_expiry ON ai_public_threads(expires_at);
