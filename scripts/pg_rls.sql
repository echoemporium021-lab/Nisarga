-- Private rows require a session-derived owner. Anonymous intake sets the
-- transaction owner only after resolving the locked, published profile.
-- Applied once by the versioned PostgreSQL migration runner.

ALTER TABLE connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE connections FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON connections;
CREATE POLICY owner_access ON connections
    USING (owner_id = current_setting('nisarga.owner_id', true))
    WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));

ALTER TABLE connection_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE connection_identities FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON connection_identities;
CREATE POLICY owner_access ON connection_identities
    USING (owner_id = current_setting('nisarga.owner_id', true))
    WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON notifications;
CREATE POLICY owner_access ON notifications
    USING (owner_id = current_setting('nisarga.owner_id', true))
    WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));

ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE contacts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON contacts;
CREATE POLICY owner_access ON contacts
    USING (owner_id = current_setting('nisarga.owner_id', true))
    WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));

ALTER TABLE ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_conversations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON ai_conversations;
CREATE POLICY owner_access ON ai_conversations
    USING (owner_id = current_setting('nisarga.owner_id', true))
    WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));

ALTER TABLE connection_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE connection_consents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON connection_consents;
CREATE POLICY owner_access ON connection_consents
    USING (EXISTS (SELECT 1 FROM connections AS c WHERE c.id = connection_consents.request_id))
    WITH CHECK (EXISTS (SELECT 1 FROM connections AS c WHERE c.id = connection_consents.request_id));

ALTER TABLE contact_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_notes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON contact_notes;
CREATE POLICY owner_access ON contact_notes
    USING (EXISTS (SELECT 1 FROM contacts AS c WHERE c.id = contact_notes.contact_id))
    WITH CHECK (EXISTS (SELECT 1 FROM contacts AS c WHERE c.id = contact_notes.contact_id));

ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON leads;
CREATE POLICY owner_access ON leads
    USING (EXISTS (SELECT 1 FROM contacts AS c WHERE c.id = leads.contact_id))
    WITH CHECK (EXISTS (SELECT 1 FROM contacts AS c WHERE c.id = leads.contact_id));

ALTER TABLE follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE follow_ups FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON follow_ups;
CREATE POLICY owner_access ON follow_ups
    USING (EXISTS (SELECT 1 FROM contacts AS c WHERE c.id = follow_ups.contact_id))
    WITH CHECK (EXISTS (SELECT 1 FROM contacts AS c WHERE c.id = follow_ups.contact_id));

ALTER TABLE contact_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON contact_history;
CREATE POLICY owner_access ON contact_history
    USING (EXISTS (SELECT 1 FROM contacts AS c WHERE c.id = contact_history.contact_id))
    WITH CHECK (EXISTS (SELECT 1 FROM contacts AS c WHERE c.id = contact_history.contact_id));

ALTER TABLE ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_messages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON ai_messages;
CREATE POLICY owner_access ON ai_messages
    USING (EXISTS (SELECT 1 FROM ai_conversations AS c WHERE c.id = ai_messages.conversation_id))
    WITH CHECK (EXISTS (SELECT 1 FROM ai_conversations AS c WHERE c.id = ai_messages.conversation_id));

ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON analytics_events;
CREATE POLICY owner_access ON analytics_events USING (owner_id = current_setting('nisarga.owner_id', true)) WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));

ALTER TABLE qr_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE qr_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON qr_tokens;
CREATE POLICY owner_access ON qr_tokens USING (owner_id = current_setting('nisarga.owner_id', true)) WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON profiles;
CREATE POLICY owner_access ON profiles USING (owner_id = current_setting('nisarga.owner_id', true)) WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));
DROP POLICY IF EXISTS published_read ON profiles;
CREATE POLICY published_read ON profiles FOR SELECT USING (published=1);

ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE companies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON companies;
CREATE POLICY owner_access ON companies USING (owner_id = current_setting('nisarga.owner_id', true)) WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));
DROP POLICY IF EXISTS published_read ON companies;
CREATE POLICY published_read ON companies FOR SELECT USING (EXISTS (SELECT 1 FROM profiles AS p WHERE p.owner_id = companies.owner_id AND p.published=1));

ALTER TABLE social_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_links FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON social_links;
CREATE POLICY owner_access ON social_links USING (owner_id = current_setting('nisarga.owner_id', true)) WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));
DROP POLICY IF EXISTS published_read ON social_links;
CREATE POLICY published_read ON social_links FOR SELECT USING (EXISTS (SELECT 1 FROM profiles AS p WHERE p.owner_id = social_links.owner_id AND p.published=1));

ALTER TABLE business_knowledge ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_knowledge FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON business_knowledge;
CREATE POLICY owner_access ON business_knowledge USING (owner_id = current_setting('nisarga.owner_id', true)) WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));
DROP POLICY IF EXISTS published_read ON business_knowledge;
CREATE POLICY published_read ON business_knowledge FOR SELECT USING (EXISTS (SELECT 1 FROM profiles AS p WHERE p.owner_id = business_knowledge.owner_id AND p.published=1));

ALTER TABLE profile_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE profile_assets FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_access ON profile_assets;
CREATE POLICY owner_access ON profile_assets USING (owner_id = current_setting('nisarga.owner_id', true)) WITH CHECK (owner_id = current_setting('nisarga.owner_id', true));
DROP POLICY IF EXISTS published_read ON profile_assets;
CREATE POLICY published_read ON profile_assets FOR SELECT USING (EXISTS (SELECT 1 FROM profiles AS p WHERE p.owner_id = profile_assets.owner_id AND p.published=1));
