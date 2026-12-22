# Third-Party Notices

ExtractMe relies on open-source software. Below is an audit of core dependencies and their licenses:

## Frontend (npm)
- React, React DOM, React Router (MIT)
- Vite, TypeScript (MIT / Apache-2.0)
- Tailwind CSS, Lucide React, TanStack Query (MIT / ISC)
- AG Grid Community (MIT)
- PDF.js (`pdfjs-dist`) (Apache-2.0)
- Tesseract.js (Apache-2.0)
- Mammoth (BSD-2-Clause)
- SheetJS (`xlsx` Community Edition) (Apache-2.0)
- Recharts (MIT)

## Backend (Python)
- FastAPI, Pydantic, Uvicorn, Starlette (MIT / BSD-3-Clause)
- SQLAlchemy, Alembic (MIT)
- argon2-cffi, PyJWT, httpx (MIT / BSD-3-Clause)
- pypdf, pdfplumber, pypdfium2, python-docx, RapidFuzz, OpenPyXL, Pandas (MIT / BSD-3-Clause / Apache-2.0)
- opencv-python-headless, pytesseract (Apache-2.0)
- Tesseract OCR binary (Apache-2.0)

## Optional Local AI Models
- Ollama (MIT)
- Local model weights (e.g., Qwen2.5) carry their own upstream licenses (such as Apache-2.0 or Qwen Research/Commercial terms depending on parameter size). Users downloading model weights are responsible for reviewing the specific model's license.
