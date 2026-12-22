# ExtractMe Security & Privacy Architecture

- **Password Hashing:** Argon2id (`argon2-cffi`).
- **Sessions & API Keys:** Signed JWT stored in `HttpOnly` cookies; API keys stored as SHA-256 hashes (`dg_live_...` prefix).
- **Workspace Isolation:** Every document, schema, batch, record, and export query enforces workspace membership and RBAC (`owner`, `administrator`, `editor`, `reviewer`, `viewer`).
- **Upload Validation:** Magic-byte signature checks (`%PDF`, PNG, JPEG, TIFF, WEBP, PK ZIP/DOCX), ZIP-bomb uncompressed size caps, and path-traversal rejection.
- **Prompt Injection Defense:** Untrusted document text is wrapped in `<UNTRUSTED_DOCUMENT_TEXT>` delimiters and validated against source text before acceptance.
- **Formula Injection Protection:** Spreadsheet exports (`XLSX`, `CSV`, `TSV`) prefix untrusted values starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'`.
- **Safe Calculated Columns:** Arithmetic expressions are parsed using Python's `ast` module with an explicit operator allowlist — `eval()` is never used.
- **Production Hardening:** Enable `COOKIE_SECURE=true`, terminate TLS/HTTPS at Nginx, configure encrypted disk storage (LUKS/BitLocker), and schedule PostgreSQL + `/app/storage` backups.
