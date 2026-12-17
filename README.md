# Nisarga Connect AI

Your identity. Your network. Your AI.

## Run the rebuild

Use Python 3.12. In a virtual environment install `pip install -r requirements.txt`, then run `python -m uvicorn main:app --host 127.0.0.1 --port 8000`. Open http://127.0.0.1:8000. The default local database persists under .data. Keep it outside version control. The project has no frontend compilation step.

## Bharat Mandapam demonstration

1. Open /register and create an owner account. Under Business profile enter your name, company, username, services and approved answers. Choose which contact details appear and select Publish profile.
2. Open QR & sharing. Download the PNG or SVG for the printed card. On the event deployment, check that the QR target is the durable HTTPS event domain before printing.
3. Scan on a second phone with its camera. The visitor should see /u/your-username, ask a question with Ask business AI, and use Connect to share selected fields and confirm consent. The marked /u/demo profile illustrates the experience and does not collect visitor contacts.
4. Open Connection requests, expand Sharing consent and accept the request. Open Connections, select the saved contact, add notes, tags, a lead stage and a follow-up date.
5. Under Private assistant ask for recent leads, select the contact, choose WhatsApp message and generate a draft. Review and copy it. Messages are sent separately by the owner.
6. Use the sharing screen for supported Web NFC read/write or program an NDEF URL record with the public HTTPS link. Verify the tap with a second physical phone. QR visits count requests for QR-tagged URLs, including rescans and forwarded QR links.

## Vercel preview

Use the rebuild branch and the repository root. The ASGI entry point is main:app. Set the FastAPI preset for the preview build. Test with a dedicated PostgreSQL database and two separate roles. The migration login owns the new nisarga_v2 schema. The runtime login must be an unprivileged login without inherited table ownership or RLS bypass. Use TLS and the provider’s supported connection pool for serverless traffic.

Supply DATABASE_URL for the runtime role and MIGRATION_DATABASE_URL for the migration owner in a trusted release shell, then run `python -m api.core migrate`. Keep the migration credential out of the deployed app. Set DATABASE_URL and SITE_ORIGIN in **Preview** environment variables. The app refuses temporary SQLite on Vercel. Configure SMTP with TLS for password recovery. Optional model use requires server-side settings and approval for provider charges. The database-backed assistant fallback works without model credentials.

Existing production identities and contacts belong to the legacy backend. The rebuild starts with a separate account store. Stage and verify account linkage and data migration before any production cutover. Configure public preview access on the designated event hostname and verify anonymous access in a fresh phone browser before printing cards.

## Verification

Install requirements-dev.txt and system libzbar. Run `python scripts/build.py`, `python -m unittest discover -v`, `ruff check api main.py scripts tests`, and `mypy api main.py`. Run `playwright install chromium` then `python -m tests.browser_journey`. The PostgreSQL check in tests/postgres_gate.py requires a disposable migrated database with the restricted runtime login.

See docs for integration findings and security verification. The original source snapshot is available on the rebuild branch under legacy/v1 and in its parent commit.
