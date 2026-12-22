# ExtractMe Development Status Report

## Implemented & Tested
- **Authentication & RBAC:** Email/password registration, Argon2id hashing, HTTP-only cookie sessions, onboarding, password change, workspace roles (`owner`, `administrator`, `editor`, `reviewer`, `viewer`), API keys.
- **Bulk Upload & Security:** Multi-file, folder, and ZIP uploads with magic-byte validation, ZIP-bomb/traversal protection, and SHA-256 duplicate detection.
- **Hybrid Extraction Engine:** Direct text & table extraction (`pypdf`, `pdfplumber`, `python-docx`, `charset-normalizer`), OpenCV preprocessing + Tesseract OCR adapter, RapidFuzz fuzzy label matching, regex type extraction, heuristic confidence scoring, and optional Ollama local AI integration with automatic rule-based fallback.
- **Background Processing:** Persistent SQLite-backed local job queue with checkpoint recovery, retry, pause, cancel, and SSE/polling progress.
- **Spreadsheet Workspace & Evidence Viewer:** AG Grid Community editable grid, inline edits, undo revisions, AST-safe calculated columns, bulk data cleaning, validation issues, page image evidence viewer, and formatted XLSX/CSV/JSON/TSV exports.
- **SaaS Modules:** Public landing page with interactive synthetic demo, Overview dashboard, Documents, Workspaces, Templates (8 built-in + custom JSON import/export), Batch history, Review queue, Analytics (Recharts), Developer API (`/api/docs`), Settings, and Admin dashboard.

## Environment-Dependent Capabilities
- **Tesseract OCR & PaddleOCR:** Integrated in `backend/app/ocr/engine.py`. Requires `tesseract-ocr` binary on the host (included in `backend/Dockerfile`).
- **Ollama Local LLM:** Integrated in `backend/app/local_ai/ollama_client.py`. Automatically used when Ollama daemon is running; falls back cleanly to rule-based extraction when unavailable.
- **PostgreSQL & Celery/Redis:** Supported via `.env` and `docker-compose.yml`; defaults to SQLite + persistent local worker in development mode.
