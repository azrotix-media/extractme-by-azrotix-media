# Security Policy

## Reporting a Vulnerability

Please do **not** open public GitHub issues for security vulnerabilities. Report vulnerabilities privately to the maintainers with steps to reproduce and affected file paths.

## Built-in Security Controls

- **Untrusted Document Handling:** Magic-byte signature validation (`upload.py`), ZIP-bomb uncompressed size limits, path-traversal checks, and non-executable storage.
- **Prompt Injection Defense:** Document text is wrapped in `<UNTRUSTED_DOCUMENT_TEXT>` tags and validated against source text before acceptance.
- **Spreadsheet Formula Injection Protection:** Exported `XLSX`, `CSV`, and `TSV` cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are neutralized with a leading `'`.
- **Safe Calculated Columns:** Evaluated via Python's `ast` module with an explicit arithmetic operator allowlist (`eval()` is never used).
- **Authentication & Secrets:** Argon2id password hashing, `HttpOnly` session cookies, SHA-256 hashed API keys, and zero hardcoded secrets.
