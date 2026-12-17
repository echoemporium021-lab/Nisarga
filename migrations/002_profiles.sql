CREATE TABLE IF NOT EXISTS profiles (
    owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    slug TEXT UNIQUE,
    full_name TEXT NOT NULL DEFAULT '',
    designation TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    contact_preferences TEXT NOT NULL DEFAULT '',
    show_email INTEGER NOT NULL DEFAULT 0 CHECK (show_email IN (0,1)),
    show_phone INTEGER NOT NULL DEFAULT 0 CHECK (show_phone IN (0,1)),
    published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1)),
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS companies (
    owner_id TEXT PRIMARY KEY REFERENCES profiles(owner_id) ON DELETE CASCADE,
    company TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    services TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS social_links (
    owner_id TEXT NOT NULL REFERENCES profiles(owner_id) ON DELETE CASCADE,
    channel TEXT NOT NULL CHECK(channel IN ('website','linkedin','instagram','other_social')),
    url TEXT NOT NULL,
    PRIMARY KEY(owner_id,channel)
);

CREATE TABLE IF NOT EXISTS qr_tokens (
    owner_id TEXT PRIMARY KEY REFERENCES profiles(owner_id) ON DELETE CASCADE,
    slug TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS business_knowledge (
    owner_id TEXT NOT NULL REFERENCES profiles(owner_id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    PRIMARY KEY(owner_id,position)
);

CREATE TABLE IF NOT EXISTS profile_assets (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES profiles(owner_id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('photo','logo')),
    webp_base64 TEXT NOT NULL,
    UNIQUE(owner_id,kind)
);

CREATE TABLE IF NOT EXISTS analytics_events (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS analytics_events_owner_kind ON analytics_events(owner_id,event_type,created_at);
