# Privacy Architecture

ExtractMe is built around strict user privacy:

1. **Browser-First Processing:** The public web application processes PDFs (PDF.js), images (Tesseract.js), DOCX (Mammoth), and TXT files entirely in your browser's memory.
2. **Zero External Uploads by Default:** User documents are never sent to external AI APIs, external OCR APIs, or central telemetry servers.
3. **Ephemeral Sessions & Clear All Data:** Browser sessions retain documents in RAM only and provide a one-click **Clear All Data** button.
4. **Optional Local AI:** If you enable Ollama (`127.0.0.1:11434`), inference stays strictly on your local machine. Never expose your personal Ollama port to the public internet.
5. **No AI Training:** User documents are never collected or used for model training.
