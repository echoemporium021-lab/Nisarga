# Nisarga 🌱

A digital identity and networking workspace: share a profile, meet people through QR/NFC, and keep your contacts organised.

## Phase 1 — Foundation
- Next.js 15, React 19, TypeScript, Tailwind
- Responsive dark dashboard and navigation
- Installable PWA shell and offline homepage cache

## Phase 2 — Identity and networking
- Supabase email/password signup and sign-in
- Cloud identity profile save/load and public profile view
- Public profile connect request action
- Incoming/outgoing request controls (accept/decline/cancel)
- Connections list with contact details fetched only when explicitly opted-in
- Browser session storage with refresh-token renewal


## Phase 2 prototype — Identity and contact flow
- Identity form and local browser save
- Profile preview route at `/p/[slug]`
- QR generated from profile URL
- NFC URL writer and tag reader at `/nfc` (supported Chrome Android + NFC + HTTPS)
- Contacts page with locally saved contact cards and remove action
- Dashboard identity, contacts/connections and sharing navigation wired to routes

## Current limitations — important
The cloud networking foundation is implemented, but browser/device QA and a complete two-account end-to-end connection test are still pending. Identity drafts and the optional local contact-save feature may use browser `localStorage`; cloud profile and networking records are stored in Supabase. Profile email and phone remain private unless their owner opts to share them with accepted connections. AI features are not live.

QR generation currently uses an external QR image endpoint, so it requires an internet connection to render the code. The NFC writer stores a URL on a compatible NDEF tag; the URL must be backed by a public server profile for cross-device networking to work.

## Backend foundation
`supabase/migrations/0001_network_core.sql` and `0002_security_hardening.sql` document the schema and security policies for profiles, private contact details, requests, connections, public profile view, and consent-aware contact lookup. Both migrations have been applied to the connected Supabase project. Row-level security is enabled on all four core tables.

## Deployment / verification
- Vercel project connected to this GitHub repository.
- Production deployment on 2026-11-27 completed with **READY**.
- Latest verified build passed Next.js compilation, TypeScript checks, and static page generation.
- Browser/device manual QA is still pending.

## Run locally
```bash
npm install
npm run dev
``
