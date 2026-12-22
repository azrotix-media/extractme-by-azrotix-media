"""OpenCV image preprocessing, Tesseract OCR, optional PaddleOCR, and PDF page rendering."""

import shutil
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image
import pytesseract

from app.core.config import settings

if settings.TESSERACT_CMD:
    pytesseract.pytesseract.tesseract_cmd = settings.TESSERACT_CMD

_paddle_ocr_instance = None


def get_ocr_status() -> Dict[str, Any]:
    """Check actual availability of Tesseract and optional PaddleOCR on the host."""
    tesseract_path = shutil.which(settings.TESSERACT_CMD) or (
        settings.TESSERACT_CMD if Path(settings.TESSERACT_CMD).exists() else None
    )
    langs: List[str] = []
    if tesseract_path:
        try:
            langs = pytesseract.get_languages(config="")
        except Exception:
            langs = []

    paddle_available = False
    if settings.ENABLE_PADDLEOCR:
        try:
            import paddleocr  # noqa: F401
            paddle_available = True
        except ImportError:
            paddle_available = False

    return {
        "tesseract_available": bool(tesseract_path),
        "tesseract_path": tesseract_path,
        "tesseract_languages": langs,
        "paddleocr_enabled": settings.ENABLE_PADDLEOCR,
        "paddleocr_available": paddle_available,
    }


def preprocess_image(image_path: Path, deep_mode: bool = False) -> np.ndarray:
    """Apply OpenCV preprocessing (grayscale, denoise, deskew, contrast, thresholding)."""
    img = cv2.imread(str(image_path))
    if img is None:
        pil_img = Image.open(image_path).convert("RGB")
        img = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # Upscale small images for better OCR accuracy
    h, w = gray.shape
    if max(h, w) < 1200:
        scale = 1200.0 / max(h, w)
        gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

    # Contrast enhancement (CLAHE)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)

    if deep_mode:
        # Noise reduction + adaptive thresholding
        denoised = cv2.fastNlMeansDenoising(enhanced, h=10)
        binary = cv2.adaptiveThreshold(
            denoised, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 10
        )
        # Deskew small angles
        coords = np.column_stack(np.where(binary < 128))
        if len(coords) > 100:
            angle = cv2.minAreaRect(coords)[-1]
            if angle < -45:
                angle = -(90 + angle)
            else:
                angle = -angle
            if 0.5 < abs(angle) < 15.0:
                (bh, bw) = binary.shape
                center = (bw // 2, bh // 2)
                M = cv2.getRotationMatrix2D(center, angle, 1.0)
                binary = cv2.warpAffine(binary, M, (bw, bh), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        return binary

    return enhanced


def compute_image_quality(image_path: Path) -> float:
    """Estimate image sharpness using Laplacian variance (0-100 heuristic)."""
    img = cv2.imread(str(image_path), cv2.IMREAD_GRAYSCALE)
    if img is None:
        return 50.0
    var = float(cv2.Laplacian(img, cv2.CV_64F).var())
    return round(min(100.0, max(10.0, (var / 500.0) * 100.0)), 1)


def run_ocr_on_image(
    image_path: Path,
    language: Optional[str] = None,
    deep_mode: bool = False,
) -> Dict[str, Any]:
    """Run Tesseract (or PaddleOCR if enabled & available) on an image and return text + word bboxes."""
    t0 = time.monotonic()
    lang = language or settings.OCR_LANGUAGES
    status = get_ocr_status()

    # Optional PaddleOCR path
    if settings.ENABLE_PADDLEOCR and status["paddleocr_available"]:
        try:
            return _run_paddleocr(image_path, t0)
        except Exception:
            pass  # Fall back to Tesseract

    if not status["tesseract_available"]:
        return {
            "engine": "unavailable",
            "language": lang,
            "full_text": "",
            "mean_confidence": 0.0,
            "words": [],
            "processing_ms": int((time.monotonic() - t0) * 1000),
            "warning": "Tesseract OCR binary is not installed on this host. Install tesseract-ocr to process scanned documents.",
        }

    processed = preprocess_image(image_path, deep_mode=deep_mode)
    # Fallback to eng if requested language pack isn't installed
    avail_langs = set(status["tesseract_languages"])
    requested_parts = [p for p in lang.split("+") if not avail_langs or p in avail_langs]
    effective_lang = "+".join(requested_parts) if requested_parts else "eng"

    data = pytesseract.image_to_data(
        processed,
        lang=effective_lang,
        output_type=pytesseract.Output.DICT,
    )

    words: List[Dict[str, Any]] = []
    confs: List[float] = []
    lines: Dict[Tuple[int, int, int], List[str]] = {}

    n = len(data["text"])
    for i in range(n):
        txt = (data["text"][i] or "").strip()
        if not txt:
            continue
        try:
            conf = float(data["conf"][i])
        except (ValueError, TypeError):
            conf = -1.0
        if conf >= 0:
            confs.append(conf)
        words.append({
            "text": txt,
            "x": int(data["left"][i]),
            "y": int(data["top"][i]),
            "w": int(data["width"][i]),
            "h": int(data["height"][i]),
            "conf": conf,
            "block": int(data["block_num"][i]),
        })
        key = (int(data["block_num"][i]), int(data["par_num"][i]), int(data["line_num"][i]))
        lines.setdefault(key, []).append(txt)

    full_text = "\n".join(" ".join(toks) for toks in lines.values())
    mean_conf = round(sum(confs) / len(confs), 2) if confs else 0.0
    elapsed_ms = int((time.monotonic() - t0) * 1000)

    return {
        "engine": "tesseract",
        "language": effective_lang,
        "full_text": full_text,
        "mean_confidence": mean_conf,
        "words": words,
        "processing_ms": elapsed_ms,
    }


def _run_paddleocr(image_path: Path, t0: float) -> Dict[str, Any]:
    global _paddle_ocr_instance
    from paddleocr import PaddleOCR

    if _paddle_ocr_instance is None:
        _paddle_ocr_instance = PaddleOCR(use_angle_cls=True, lang="en", show_log=False)

    result = _paddle_ocr_instance.ocr(str(image_path), cls=True)
    words: List[Dict[str, Any]] = []
    confs: List[float] = []
    lines: List[str] = []
    for page in result or []:
        for line in page or []:
            box, (txt, conf) = line
            lines.append(txt)
            confs.append(float(conf) * 100.0)
            xs = [pt[0] for pt in box]
            ys = [pt[1] for pt in box]
            words.append({
                "text": txt,
                "x": int(min(xs)),
                "y": int(min(ys)),
                "w": int(max(xs) - min(xs)),
                "h": int(max(ys) - min(ys)),
                "conf": round(float(conf) * 100.0, 2),
                "block": 1,
            })
    return {
        "engine": "paddleocr",
        "language": "en",
        "full_text": "\n".join(lines),
        "mean_confidence": round(sum(confs) / len(confs), 2) if confs else 0.0,
        "words": words,
        "processing_ms": int((time.monotonic() - t0) * 1000),
    }


def render_pdf_pages(pdf_path: Path, output_dir: Path, dpi: int = 150, max_pages: int = 200) -> List[Path]:
    """Render PDF pages to PNG images using pypdfium2 (no external Poppler required)."""
    import pypdfium2 as pdfium

    output_dir.mkdir(parents=True, exist_ok=True)
    rendered: List[Path] = []
    pdf = pdfium.PdfDocument(str(pdf_path))
    try:
        total = min(len(pdf), max_pages)
        scale = dpi / 72.0
        for idx in range(total):
            page = pdf[idx]
            bitmap = page.render(scale=scale)
            pil_image = bitmap.to_pil()
            out_path = output_dir / f"page_{idx + 1}.png"
            pil_image.save(out_path, format="PNG")
            rendered.append(out_path)
    finally:
        pdf.close()
    return rendered
