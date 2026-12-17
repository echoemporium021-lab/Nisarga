# Verification record

Two native WebKitGTK journeys passed using separate ephemeral owner and visitor sessions, a temporary SQLite database, a 1,200-pixel owner window and a 390-pixel visitor window. The repeat run reopened the saved contact and checked both its tag and note.

| Event scenario | Evidence |
| --- | --- |
| Register, publish, edit, refresh | The owner created an account through the browser, published a unique username and verified the edited designation after reload. |
| Generate QR and open anonymously | The owner's PNG export decoded with independent libzbar. The visitor opened its exact URL and received HTTP 401 from the separate private session endpoint. |
| Public AI and privacy | The visitor received the approved service answer. The hidden business email was absent from the page. API tests cover public/private assistant isolation and cross-owner access. |
| Consent and confirmation | The visitor selected the shared fields, gave explicit consent and saw the receipt screen. The owner reviewed the selected fields before acceptance. |
| CRM, lead, private assistant and follow-up | The accepted contact appeared in the CRM, persisted a note, tags and lead stage, appeared in a private lead summary and produced a personalized WhatsApp draft. |
| Mobile layout | The 390-pixel visitor page and consent flow fit within the viewport. |

Run the native test with an X11 display and WebKitGTK 4.1 using `python -m tests.webkit_journey`. The Playwright equivalent is `python -m tests.browser_journey`. The local Chromium binary was unavailable. The application build, JavaScript syntax checks and SQLite API suite ran separately. Live PostgreSQL isolation, external SMTP delivery, paid inference, anonymous access to the deployed event URL and physical QR/NFC checks still require verification. A local QR points to the local test server and must not be printed for the venue.
