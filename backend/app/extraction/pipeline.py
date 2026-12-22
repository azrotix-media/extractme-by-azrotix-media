"""Modular hybrid document intelligence pipeline (Stages A through I)."""

import json
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import docx
import pdfplumber
from charset_normalizer import from_path
from PIL import Image
from pypdf import PdfReader
from rapidfuzz import fuzz

from app.core.config import settings
from app.local_ai.ollama_client import extract_fields_with_ollama
from app.ocr.engine import compute_image_quality, render_pdf_pages, run_ocr_on_image


CATEGORY_KEYWORDS = {
    "invoice": ["invoice", "tax invoice", "bill to", "subtotal", "amount due", "gst", "vat", "invoice no"],
    "receipt": ["receipt", "paid", "cashier", "transaction id", "payment method", "thank you for"],
    "marksheet": ["marksheet", "statement of marks", "semester", "obtained marks", "total marks", "registration no", "grade", "cgpa"],
    "resume": ["curriculum vitae", "resume", "experience", "education", "skills", "projects", "linkedin"],
    "certificate": ["certificate", "this is to certify", "awarded to", "completion", "issued by"],
    "purchase_order": ["purchase order", "p.o.", "po number", "ship to", "delivery date", "vendor"],
    "application_form": ["application form", "admission", "applicant", "date of birth", "guardian"],
    "bank_statement": ["bank statement", "account number", "opening balance", "closing balance", "debit", "credit"],
    "survey_form": ["survey", "questionnaire", "rating", "feedback", "respondent"],
}

TYPE_REGEXES = {
    "email": re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}"),
    "phone": re.compile(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}"),
    "date": re.compile(
        r"\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b",
        re.IGNORECASE,
    ),
    "currency": re.compile(r"(?:[$€£₹]|USD|INR|EUR|GBP)?\s*-?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?"),
    "percentage": re.compile(r"-?\d+(?:\.\d+)?\s*%"),
    "integer": re.compile(r"-?\d+"),
    "decimal": re.compile(r"-?\d+(?:\.\d+)?"),
}


def classify_document(text: str) -> str:
    """Stage E: Lightweight keyword & pattern document classification."""
    low = text.lower()
    best_cat = "general_document"
    best_score = 0
    for cat, keywords in CATEGORY_KEYWORDS.items():
        score = sum(1 for kw in keywords if kw in low)
        if score > best_score:
            best_score = score
            best_cat = cat
    return best_cat if best_score >= 2 else "general_document"


def inspect_and_extract_pages(
    file_path: Path,
    file_ext: str,
    doc_id: str,
    workspace_id: str,
    processing_mode: str = "balanced",
) -> Dict[str, Any]:
    """Stages A, B, C, D: Inspect document, extract embedded text or run OCR, and render page previews."""
    pages_dir = settings.storage_path / "uploads" / workspace_id / "pages" / doc_id
    pages_dir.mkdir(parents=True, exist_ok=True)
    deep_mode = processing_mode == "deep"

    pages_output: List[Dict[str, Any]] = []
    is_scanned = False
    has_embedded_text = False
    all_tables: List[Dict[str, Any]] = []

    if file_ext == "pdf":
        reader = PdfReader(str(file_path))
        total_pages = min(len(reader.pages), settings.MAX_PDF_PAGES)
        rendered_pngs = render_pdf_pages(file_path, pages_dir, dpi=settings.OCR_DPI if deep_mode else 150, max_pages=total_pages)

        with pdfplumber.open(str(file_path)) as plumber_pdf:
            for idx in range(total_pages):
                p_text = (reader.pages[idx].extract_text() or "").strip()
                p_tables = []
                if idx < len(plumber_pdf.pages):
                    try:
                        p_tables = plumber_pdf.pages[idx].extract_tables() or []
                        if not p_text:
                            p_text = (plumber_pdf.pages[idx].extract_text() or "").strip()
                    except Exception:
                        pass

                preview_path = rendered_pngs[idx] if idx < len(rendered_pngs) else None
                w_px, h_px = (0, 0)
                if preview_path and preview_path.exists():
                    with Image.open(preview_path) as im:
                        w_px, h_px = im.size

                if len(p_text) >= 25:
                    has_embedded_text = True
                    pages_output.append({
                        "page_number": idx + 1,
                        "text": p_text,
                        "engine": "direct_text",
                        "mean_confidence": 99.0,
                        "words": [],
                        "tables": p_tables,
                        "preview_image_path": str(preview_path) if preview_path else None,
                        "width_px": w_px,
                        "height_px": h_px,
                    })
                else:
                    is_scanned = True
                    if preview_path and preview_path.exists() and processing_mode != "fast":
                        ocr_res = run_ocr_on_image(preview_path, deep_mode=deep_mode)
                    else:
                        ocr_res = {"engine": "skipped_fast_mode", "full_text": p_text, "mean_confidence": 0.0, "words": []}
                    pages_output.append({
                        "page_number": idx + 1,
                        "text": ocr_res.get("full_text", ""),
                        "engine": ocr_res.get("engine", "tesseract"),
                        "mean_confidence": ocr_res.get("mean_confidence", 0.0),
                        "words": ocr_res.get("words", []),
                        "tables": p_tables,
                        "preview_image_path": str(preview_path) if preview_path else None,
                        "width_px": w_px,
                        "height_px": h_px,
                        "ocr_warning": ocr_res.get("warning"),
                    })
                for tbl in p_tables:
                    if tbl and len(tbl) > 1:
                        all_tables.append({"page_number": idx + 1, "rows": tbl})

    elif file_ext in {"jpg", "jpeg", "png", "tiff", "tif", "webp"}:
        is_scanned = True
        preview_path = pages_dir / "page_1.png"
        with Image.open(file_path) as im:
            im.convert("RGB").save(preview_path, format="PNG")
            w_px, h_px = im.size
        quality = compute_image_quality(preview_path)
        ocr_res = run_ocr_on_image(preview_path, deep_mode=deep_mode)
        pages_output.append({
            "page_number": 1,
            "text": ocr_res.get("full_text", ""),
            "engine": ocr_res.get("engine", "tesseract"),
            "mean_confidence": ocr_res.get("mean_confidence", 0.0),
            "words": ocr_res.get("words", []),
            "tables": [],
            "preview_image_path": str(preview_path),
            "width_px": w_px,
            "height_px": h_px,
            "image_quality_score": quality,
            "ocr_warning": ocr_res.get("warning"),
        })

    elif file_ext == "docx":
        has_embedded_text = True
        d = docx.Document(str(file_path))
        paras = [p.text.strip() for p in d.paragraphs if p.text.strip()]
        for tbl in d.tables:
            rows = [[cell.text.strip() for cell in row.cells] for row in tbl.rows]
            if rows:
                all_tables.append({"page_number": 1, "rows": rows})
                for r in rows:
                    paras.append(" | ".join(r))
        pages_output.append({
            "page_number": 1,
            "text": "\n".join(paras),
            "engine": "direct_text",
            "mean_confidence": 99.0,
            "words": [],
            "tables": [t["rows"] for t in all_tables],
            "preview_image_path": None,
            "width_px": 0,
            "height_px": 0,
        })

    elif file_ext == "txt":
        has_embedded_text = True
        best = from_path(str(file_path)).best()
        txt = str(best) if best else file_path.read_text(encoding="utf-8", errors="replace")
        pages_output.append({
            "page_number": 1,
            "text": txt,
            "engine": "direct_text",
            "mean_confidence": 99.0,
            "words": [],
            "tables": [],
            "preview_image_path": None,
            "width_px": 0,
            "height_px": 0,
        })

    combined_text = "\n\n".join(p["text"] for p in pages_output)
    category = classify_document(combined_text)
    return {
        "page_count": len(pages_output),
        "is_scanned": is_scanned,
        "has_embedded_text": has_embedded_text,
        "category": category,
        "pages": pages_output,
        "tables": all_tables,
        "combined_text": combined_text,
    }


def _find_word_bbox(value_str: str, words: List[Dict[str, Any]]) -> Optional[Dict[str, int]]:
    """Locate bounding box of the first matching token of value_str in OCR words."""
    if not value_str or not words:
        return None
    tokens = [t.strip(".,:$€£₹%").lower() for t in value_str.split() if len(t.strip(".,:")) >= 2]
    if not tokens:
        return None
    first = tokens[0]
    for w in words:
        wt = w["text"].strip(".,:$€£₹%").lower()
        if wt == first or (len(first) > 3 and first in wt):
            return {"x": w["x"], "y": w["y"], "w": w["w"], "h": w["h"]}
    return None


def _clean_value_by_type(raw_val: str, data_type: str) -> str:
    val = raw_val.strip()
    if data_type == "email":
        m = TYPE_REGEXES["email"].search(val)
        return m.group(0) if m else val
    if data_type == "percentage":
        m = TYPE_REGEXES["percentage"].search(val)
        return m.group(0).replace(" ", "") if m else val
    if data_type == "integer":
        m = TYPE_REGEXES["integer"].search(val.replace(",", ""))
        return m.group(0) if m else val
    if data_type == "decimal":
        m = TYPE_REGEXES["decimal"].search(val.replace(",", ""))
        return m.group(0) if m else val
    if data_type == "currency":
        m = TYPE_REGEXES["currency"].search(val)
        return m.group(0).strip() if m else val
    return val


def _validate_type_score(val: str, data_type: str) -> float:
    """Return a 0..1 validity multiplier for heuristic confidence."""
    if data_type in TYPE_REGEXES:
        return 1.0 if TYPE_REGEXES[data_type].search(val) else 0.72
    if data_type == "boolean":
        return 1.0 if val.lower() in {"true", "false", "yes", "no", "1", "0", "pass", "fail"} else 0.75
    return 0.95


def _rule_extract_field(
    field: Dict[str, Any],
    pages: List[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    """Stage F: Extract a single field using label proximity, RapidFuzz, and regex."""
    labels = [field["name"]] + list(field.get("alternative_labels") or [])
    dtype = field.get("data_type", "text")

    best_candidate: Optional[Dict[str, Any]] = None
    best_score = 0.0

    for page in pages:
        pnum = page["page_number"]
        lines = [ln.strip() for ln in page["text"].splitlines() if ln.strip()]
        ocr_conf = float(page.get("mean_confidence") or 95.0)

        for idx, line in enumerate(lines):
            # 1. Key-value separator pattern (Label: Value or Label - Value or Label = Value)
            kv_match = re.match(r"^([^:=\-|]{2,60}?)\s*[:=\-|]\s*(.+)$", line)
            if kv_match:
                left, right = kv_match.group(1).strip(), kv_match.group(2).strip()
                match_ratio = max(fuzz.token_sort_ratio(left.lower(), lbl.lower()) for lbl in labels)
                if match_ratio >= 72 and right:
                    cleaned = _clean_value_by_type(right, dtype)
                    type_mult = _validate_type_score(cleaned, dtype)
                    conf = round(min(99.0, (match_ratio * 0.55 + ocr_conf * 0.45) * type_mult), 1)
                    if conf > best_score:
                        best_score = conf
                        best_candidate = {
                            "value": cleaned,
                            "raw_source_text": line[:300],
                            "page_number": pnum,
                            "method": "fuzzy_label" if match_ratio < 95 else "direct_rule",
                            "confidence": conf,
                            "bbox": _find_word_bbox(cleaned, page.get("words", [])),
                        }

            # 2. Next-line label pattern (Line is just the label, next line is value)
            line_ratio = max(fuzz.ratio(line.rstrip(":").lower(), lbl.lower()) for lbl in labels)
            if line_ratio >= 82 and idx + 1 < len(lines):
                next_val = lines[idx + 1]
                if len(next_val) < 120 and ":" not in next_val[:20]:
                    cleaned = _clean_value_by_type(next_val, dtype)
                    type_mult = _validate_type_score(cleaned, dtype)
                    conf = round(min(94.0, (line_ratio * 0.5 + ocr_conf * 0.45) * type_mult), 1)
                    if conf > best_score:
                        best_score = conf
                        best_candidate = {
                            "value": cleaned,
                            "raw_source_text": f"{line} -> {next_val}"[:300],
                            "page_number": pnum,
                            "method": "fuzzy_label",
                            "confidence": conf,
                            "bbox": _find_word_bbox(cleaned, page.get("words", [])),
                        }

        # 3. Type-specific regex fallback for email/phone when no label matched
        if not best_candidate and dtype in {"email", "phone"}:
            m = TYPE_REGEXES[dtype].search(page["text"])
            if m:
                val = m.group(0).strip()
                best_candidate = {
                    "value": val,
                    "raw_source_text": val,
                    "page_number": pnum,
                    "method": "regex",
                    "confidence": round(min(92.0, 0.85 * ocr_conf), 1),
                    "bbox": _find_word_bbox(val, page.get("words", [])),
                }

    return best_candidate


def _compute_review_status(confidence: Optional[float], value: Optional[str]) -> str:
    if value is None or str(value).strip() == "":
        return "missing"
    if confidence is None:
        return "manual_review_required"
    if confidence >= settings.CONFIDENCE_HIGH:
        return "verified"
    if confidence >= settings.CONFIDENCE_REVIEW:
        return "review_suggested"
    return "manual_review_required"


def extract_document_records(
    inspection: Dict[str, Any],
    schema_fields: List[Dict[str, Any]],
    processing_mode: str = "balanced",
    record_cardinality: str = "one_per_document",
) -> List[Dict[str, Any]]:
    """Run Stages F, G, H, I and return extracted records (main + optional child/table rows)."""
    pages = inspection["pages"]
    records: List[Dict[str, Any]] = []

    main_fields = [f for f in schema_fields if (f.get("sheet_name") or "Main") == "Main"]
    if not main_fields:
        main_fields = schema_fields

    extracted_map: Dict[str, Dict[str, Any]] = {}
    missing_or_low: List[Dict[str, Any]] = []

    # Stage F: Rule-based + RapidFuzz
    for f in main_fields:
        res = _rule_extract_field(f, pages)
        if res:
            extracted_map[f["key"]] = res
            if res["confidence"] < settings.CONFIDENCE_REVIEW:
                missing_or_low.append(f)
        else:
            missing_or_low.append(f)

    # Stage G: Local AI selective extraction (balanced or deep mode)
    if processing_mode in {"balanced", "deep"} and missing_or_low:
        target_fields = main_fields if processing_mode == "deep" else missing_or_low
        ai_res = extract_fields_with_ollama(inspection["combined_text"], target_fields, page_number=1)
        if ai_res:
            for f in target_fields:
                key = f["key"]
                if key in ai_res and (key not in extracted_map or extracted_map[key]["confidence"] < settings.CONFIDENCE_REVIEW):
                    item = ai_res[key]
                    cleaned = _clean_value_by_type(item["value"], f.get("data_type", "text"))
                    type_mult = _validate_type_score(cleaned, f.get("data_type", "text"))
                    # Heuristic confidence: combine source text match + type validity (never sole LLM confidence)
                    src_present = item["raw_source_text"].lower() in inspection["combined_text"].lower()
                    base_conf = 84.0 if src_present else 65.0
                    conf = round(base_conf * type_mult, 1)
                    pnum = item.get("page_number", 1)
                    p_words = pages[pnum - 1].get("words", []) if 0 < pnum <= len(pages) else []
                    extracted_map[key] = {
                        "value": cleaned,
                        "raw_source_text": item["raw_source_text"],
                        "page_number": pnum,
                        "method": "local_ai",
                        "confidence": conf,
                        "bbox": _find_word_bbox(cleaned, p_words),
                    }

    # Build final main record (never fabricate missing values -> None)
    main_values: Dict[str, Dict[str, Any]] = {}
    confs: List[float] = []
    needs_review = False

    for f in main_fields:
        key = f["key"]
        if key in extracted_map:
            item = extracted_map[key]
            r_status = _compute_review_status(item["confidence"], item["value"])
            if r_status in {"review_suggested", "manual_review_required"}:
                needs_review = True
            confs.append(item["confidence"])
            main_values[key] = {
                "value": item["value"],
                "raw_source_text": item["raw_source_text"],
                "page_number": item["page_number"],
                "method": item["method"],
                "confidence": item["confidence"],
                "review_status": r_status,
                "bbox": item.get("bbox"),
            }
        else:
            default_val = f.get("default_value")
            if f.get("is_required"):
                needs_review = True
            main_values[key] = {
                "value": default_val if default_val else None,
                "raw_source_text": None,
                "page_number": 1,
                "method": "rule",
                "confidence": None,
                "review_status": "missing" if not default_val else "review_suggested",
                "bbox": None,
            }

    overall_conf = round(sum(confs) / len(confs), 1) if confs else 0.0
    records.append({
        "sheet_name": "Main",
        "overall_confidence": overall_conf,
        "review_status": "needs_review" if needs_review else "pending",
        "values": main_values,
    })

    # Multiple records per document (e.g. table rows / line items)
    if record_cardinality == "multiple_per_document" and inspection.get("tables"):
        line_fields = [f for f in schema_fields if (f.get("sheet_name") or "Main") != "Main"]
        target_sheet = line_fields[0]["sheet_name"] if line_fields else "Line Items"
        for tbl in inspection["tables"]:
            rows = tbl["rows"]
            if len(rows) < 2:
                continue
            headers = [str(h or f"col_{i}").strip() for i, h in enumerate(rows[0])]
            for r in rows[1:]:
                if not any(str(c or "").strip() for c in r):
                    continue
                row_vals = {}
                for i, cell in enumerate(r):
                    col_key = re.sub(r"[^a-z0-9]+", "_", headers[i].lower()).strip("_") or f"col_{i}"
                    val_str = str(cell).strip() if cell is not None and str(cell).strip() else None
                    row_vals[col_key] = {
                        "value": val_str,
                        "raw_source_text": val_str,
                        "page_number": tbl["page_number"],
                        "method": "table",
                        "confidence": 88.0 if val_str else None,
                        "review_status": "review_suggested" if val_str else "missing",
                        "bbox": None,
                    }
                records.append({
                    "sheet_name": target_sheet,
                    "overall_confidence": 88.0,
                    "review_status": "pending",
                    "values": row_vals,
                })

    return records
