# Security review

Owner APIs resolve identity from an opaque HttpOnly session. Passwords use scrypt with individual salts. TLS deployments set the Secure flag. Recovery links expire and existing sessions are invalidated after reset. The application checks request origin, sizes and database-backed rate counters. Account deletion requires the current password.

Public data comes from a publication-aware projection. Hidden email and phone are removed before serialization or public assistant retrieval. Uploads are decoded as bounded raster images, re-encoded and served through authorized routes. Unpublishing withdraws anonymous access. Private pages and API responses use no-store.

Visitor submissions retain the exact consent copy, version, timestamp and selected fields. Duplicate submissions and decisions run transactionally. Contact notes, pipeline records and conversations are scoped by owner. PostgreSQL private-row policies use transaction-local identity with a separate restricted runtime role. Direct database access belongs only on the server.

The local SQLite test suite covers account lifecycle, consent, duplicates, deleted/unpublished profiles, image access, separate owners, public chat disclosure, private conversation access and draft generation. SQLite enforces isolation through the API. PostgreSQL direct-policy verification has a separate disposable database test. Real SMTP delivery, a live inference provider, physical NFC and deployment controls require integration testing. Review approved business answers for private information before publication.
