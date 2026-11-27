# Nisarga 🌱

A digital identity and networking workspace: share a profile, meet people through QR/NFC, and keep your contacts organised.

## Phase 1 — Foundation
- Next.js 15, React 19, TypeScript, Tailwind
- Responsive dark dashboard and navigation
- Installable PWA shell and offline homepage cache

## Phase 2 prototype — Identity and contact flow
- Identity form and local browser save
- Profile preview route at `/p/[slug]`
- QR generated from profile URL
- NFC URL writer and tag reader at `/nfc` (supported Chrome Android + NFC + HTTPS)
- Contacts page with locally saved contact cards and remove action
- Dashboard identity, contacts/connections and sharing navigation wired to routes

## Current limitations — important
The current identity/contact prototype uses browser `localStorage`. It is **not a shared public profile database**: another phone/browser cannot retrieve a saved profile yet. Contact saves are local to that browser and do not create a real connection between two accounts. Authentication, server-side profile storage, connection requests, mutual acceptance, cross-device contact exchange, and AI features are not live.

QR generation currently uses an external QR image endpoint, so it requires an internet connection to render the code. The NFC writer stores a URL on a compatible NDEF tag; the URL must be backed by a public server profile for cross-device networking to work.

## Backend foundation
`supabase/migrations/0001_network_core.sql` contains the initial schema and RLS policies for profiles, private contact details, connection requests, accepted connections, a public profile view, and a consent-aware contact lookup function. It has **not been applied to a connected Supabase project yet**.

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
