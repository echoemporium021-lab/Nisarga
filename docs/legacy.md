# Existing Nisarga application and printed card compatibility

The read-only inspection covered the main branch of [echoemporium021-lab/Nisarga](https://github.com/echoemporium021-lab/Nisarga). The findings below describe the checked source. They do not establish the deployed version, customer record counts, or whether Vercel deployment protection affected a particular scan.

## What the original application does

| Component | Finding |
| --- | --- |
| Web application | Next.js 15 App Router, React 19, TypeScript and Tailwind. The package manifest defines Next.js dev, build and start scripts. The README uses npm. |
| Authentication | A browser helper calls Supabase Auth signup, password sign-in, refresh and logout. The session including the refresh token is stored in localStorage. |
| Owner identity | The editor at /identity loads a device-local draft and a cloud profile. Cloud saves write public business details and private contact details in two REST calls. The handle comes from the name, so a name change can change a printed link. |
| QR and NFC | The editor displays a QR through an external image service using the current origin and a name-derived /p/slug. The /nfc page implements Web NFC hardware feature detection, read and URL write. |
| Anonymous profile | /p/[slug] fetches the Supabase public_profiles view and supplies the public key when there is no session. Email and phone are blank in the visitor projection. |
| Contact exchange | The recipient and requester must each have a Supabase profile. Participant policies and an acceptance trigger manage requests and connection pairs. The contact lookup function checks consent before exposing private fields to accepted connections. Local contact cards are also stored on the visitor's device. |
| PWA | The service worker caches the homepage, icon and manifest. Failed same-origin navigation falls back to the cached homepage. |
| AI | The README identifies AI as pending. No live AI integration was established in the reviewed journey. |

Source files include [the identity editor](https://github.com/echoemporium021-lab/Nisarga/blob/main/src/app/identity/page.tsx), [the public profile](https://github.com/echoemporium021-lab/Nisarga/blob/main/src/app/p/%5Bslug%5D/page.tsx), [the API client](https://github.com/echoemporium021-lab/Nisarga/blob/main/src/lib/nisarga.ts), [the service worker](https://github.com/echoemporium021-lab/Nisarga/blob/main/public/sw.js) and [the original migrations](https://github.com/echoemporium021-lab/Nisarga/tree/main/supabase/migrations).

## Why a visitor could reach login

On the published page, selecting Connect without a session explicitly navigates to /login. The legacy database requires an authenticated requester, so removing only the redirect would leave anonymous submissions failing. The editor also displays QR codes for local drafts before the cloud save succeeds. Such a code can resolve to an unavailable profile on another device. Under a network failure, the old service worker can display the homepage.

The initial profile loader in the reviewed source allows anonymous access. Establishing why a particular phone reached login immediately on navigation requires that QR destination and the matching deployed configuration. In 2.0 the public route and consented anonymous submission have separate endpoints from authenticated owner actions. QR generation requires successful publication, and the first published handle is reserved for the lifetime of the profile.

## Cutover and existing identities

1. Preserve the current deployment and keep the 2.0 preview on its own origin. The isolated nisarga_v2 schema and release migration operate separately from the original public tables and auth.users. The new account store has its own sessions.
2. Keep the original origin and /p/[slug] available for existing printed QR codes and NFC tags. For an eventual domain cutover, retain legacy routing or implement an exact legacy slug mapping backed by verified owner identity. A same-spelling 2.0 handle is insufficient evidence of ownership. Test old printed links online and on devices that previously installed the PWA.
3. For a reviewed importer, bind each original auth.users UUID to a verified owner. Import published display_name, headline, company, location, website and about into their corresponding profile fields. Preserve unpublished status and historical slugs. Handle missing required fields, collisions, renamed profiles and handles outside the new length and format rules explicitly.
4. Preserve private contact details and their audience. The old share_email_with_connections and share_phone_with_connections flags authorize accepted connections only. Public display flags in the new application must remain off unless the owner gives separate public consent.
5. Preserve connection pairs, participant identities, timestamps, request statuses and the contact fields originally permitted. A prior account-to-account request cannot serve as evidence of a visitor consenting to new CRM fields. Import historical records with verifiable consent provenance or request fresh consent. Never invent a visitor consent timestamp.
6. The local identity draft and locally saved contact cards exist on the originating device. An optional owner-initiated export/import requires a separate review. Avoid importing session tokens, changing passwords or rewriting any original records as part of release.

No legacy records were imported or altered in this source inspection. The coexistence and migration steps are release requirements for moving the original domain or existing customers to 2.0.

## Old URL reader in the rebuild

The 2.0 server implements /p/{slug} as a read-only adapter to the original project's public_profiles view. Set LEGACY_SUPABASE_URL to the verified original Supabase HTTPS origin and LEGACY_SUPABASE_ANON_KEY to its publishable key or legacy anon JWT. Store these settings server-side. The adapter rejects privileged keys, requests only the six approved display fields and renders without login. Missing configuration and upstream errors return a visible service-unavailable page. A successful empty lookup returns a missing-profile page. A 2.0 owner with a matching handle cannot receive this traffic. This preserves identity viewing. An owner must publish a 2.0 /u/ profile to enable the new consent and assistant workflows.
