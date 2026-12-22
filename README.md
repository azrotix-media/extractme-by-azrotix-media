# ExtractMe

**Any document. Meaningful data.**

ExtractMe is a free, privacy-first, open-source document intelligence platform (`AGPL-3.0`) that converts unstructured PDFs, scanned images, Word documents, and text files into structured, editable spreadsheets — with zero dependence on paid AI or OCR APIs.

## Problem Statement

Organizations, researchers, educators, and individuals spend countless hours manually copying data from invoices, student marksheets, resumes, receipts, and forms into Excel. Existing cloud tools require paid subscriptions and upload sensitive documents to third-party servers. ExtractMe solves this by running extraction **directly in your browser** or on **your own self-hosted hardware**.

## Key Features

- **Zero-Auth Browser Workspace:** Open ExtractMe and extract PDFs (`PDF.js`), scanned images (`Tesseract.js`), DOCX (`Mammoth`), and TXT files immediately in browser RAM with no registration or backend required.
- **Privacy-First Architecture:** Zero external uploads by default, zero telemetry, ephemeral sessions, and a one-click **Clear All Data** button.
- **Three Processing Modes:**
  - **Basic:** Local OCR + rule-based + fuzzy label matching (works with zero AI models).
  - **Browser AI:** Device-side WebGPU/WASM capability detection.
  - **Local AI (Ollama / GGUF):** Optional local LLM extraction with prompt-injection defense and automatic fallback.
- **Editable Spreadsheet & Evidence Viewer:** Powered by AG Grid Community — inline editing, confidence indicators, source text & page preview verification, and formula-safe `XLSX`, `CSV`, and `JSON` exports (`SheetJS` / `OpenPyXL`).
- **Multilingual OCR:** Built-in English and Hindi (`eng+hin`) support.

## Architecture

```text
+-------------------------------------------------------------------+
|                     Browser-Only Mode (Static)                    |
|  PDF.js + Tesseract.js + Mammoth -> Rule/Fuzzy Engine -> AG Grid  |
|  Optional direct connection to user's Local Ollama (127.0.0.1)    |
+-------------------------------------------------------------------+
                                 | (Optional Self-Hosted Backend)
                                 v
+-------------------------------------------------------------------+
|                Self-Hosted FastAPI + Worker Backend               |
|  Magic-Byte Upload -> OpenCV + Tesseract -> RapidFuzz + Ollama    |
|  SQLite / PostgreSQL + Hardware-Aware Queue -> OpenPyXL Export    |
+-------------------------------------------------------------------+
```

## Quick Start

### Option 1: Browser-Only Frontend (Static / GitHub Pages / Cloudflare Pages)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`. Everything runs locally in your browser.

### Option 2: Full Self-Hosted Stack (Windows / Linux / macOS)

#### Windows (PowerShell)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```
In a second terminal:
```powershell
cd frontend
npm install
npm run dev
```

#### Linux / macOS
```bash
sudo apt-get install -y tesseract-ocr tesseract-ocr-eng tesseract-ocr-hin  # or brew install tesseract
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

#### Docker Compose
```bash
docker compose up --build -d
```
Access ExtractMe at `http://localhost:8080`.

### Optional Ollama Configuration
```bash
ollama pull qwen2.5:1.5b
ollama serve
```
Keep Ollama bound to `127.0.0.1:11434` and never expose it directly to the public internet.

## Browser Compatibility & Hardware Requirements

- **Browsers:** Chrome, Edge, Firefox, Safari (modern ES2020 + WebAssembly support).
- **Minimum Hardware:** 4 GB RAM, dual-core CPU (Basic OCR + Rule mode).
- **Recommended for Local AI:** 8+ GB RAM and/or 4 GB VRAM GPU (e.g., NVIDIA RTX 3050) with `qwen2.5:1.5b` quantized.

## Privacy, Contributing, & License

- Privacy details: [PRIVACY.md](PRIVACY.md)
- Security policy: [SECURITY.md](SECURITY.md)
- Contributing guide: [CONTRIBUTING.md](CONTRIBUTING.md)
- Third-party licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- License: **AGPL-3.0** ([LICENSE](LICENSE))

## Known Limitations

- Complex multi-column scanned tables without clear borders may require manual review in the AG Grid workspace.
- Browser-side `Tesseract.js` downloads language data on first OCR run unless cached offline.
- Never assume downloadable LLM weights are AGPL-3.0; verify upstream model licenses in `THIRD_PARTY_NOTICES.md`.
