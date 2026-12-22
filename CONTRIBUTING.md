# Contributing to ExtractMe

We welcome contributions from everyone! ExtractMe is a free, privacy-first, open-source document intelligence platform.

## Contribution Categories

- **OCR Improvements:** OpenCV preprocessing filters, deskewing, table boundary detection, PaddleOCR tuning.
- **New Language Support:** Tesseract language packs, Unicode normalization, right-to-left or Indic script rules.
- **Extraction Templates:** Community JSON schemas in `templates/` (never include confidential or real user documents).
- **Local AI Integrations:** Adapters in `backend/app/local_ai/providers.py` or `frontend/src/engine/aiProviders.ts` (Ollama, GGUF/llama.cpp, Transformers.js, WebLLM).
- **UI & Accessibility:** Keyboard navigation, screen-reader labels, AG Grid cell renderers, light/dark contrast.
- **Documentation & Benchmarks:** Synthetic test documents, ground-truth JSON datasets, setup guides.
- **Bug Fixes & Performance:** Memory optimization, streaming parsers, chunked extraction.

## Local Development Setup

1. Fork and clone the repository.
2. Backend:
   ```bash
   cd backend
   python -m venv .venv
   source .venv/bin/activate  # or .venv\Scripts\activate on Windows
   pip install -r requirements.txt
   uvicorn app.main:app --reload
   ```
3. Frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
4. Run tests before opening a pull request:
   ```bash
   cd backend && pytest
   cd frontend && npm run build
   ```
