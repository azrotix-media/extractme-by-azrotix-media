"""Modular hybrid document intelligence pipeline (Stages A through I) with 9-stage field resolution."""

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
from app.extraction.layout import reconstruct_lines_from_text, reconstruct_lines_from_words
from app.extraction.multilingual import find_cross_lang_concept, normalize_multilingual_label
from app.local_ai.ollama_client import extract_fields_with_ollama
from app.ocr.engine import compute_image_quality, render_pdf_pages, run_ocr_on_image


CATEGORY_KEYWORDS = {
    "invoice": ["invoice", "tax invoice", "bill to", "subtotal", "amount due", "gst", "vat", "invoice no"],
    "receipt": ["receipt", "paid", "cashier", "transaction id", "payment method", "thank you for"],
    "marksheet": ["marksheet", "statement of marks", "semester", "obtained marks", "total marks", "registration no", "grade", "cgpa", "enrolment"],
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

ABBREV_MAP = {
    "reg": "registration",
    "enrol": "enrollment",
    "enrolment": "enrollment",
    "inv": "invoice",
    "no": "number",
    "num": "number",
    "id": "identifier",
    "dob": "date of birth",
    "mob": "mobile",
    "tel": "telephone",
    "amt": "amount",
    "pct": "percentage",
    "qty": "quantity",
    "cert": "certificate",
    "dept": "department",
    "addr": "address",
    "cgpa": "cumulative grade point average",
    "sem": "semester",
}

ALIAS_GROUPS = [
    {"registration number", "registration identifier", "enrollment number", "roll number", "registration no", "reg no"},
    {"student name", "candidate name", "applicant name", "recipient name", "person name", "full name", "name"},
    {"vendor name", "supplier name", "merchant name", "company name", "billed by", "supplier"},
    {"invoice number", "invoice identifier", "bill number", "inv no", "invoice no"},
    {"phone number", "mobile number", "telephone number", "contact number", "mobile", "phone"},
    {"total amount", "grand total", "amount due", "total payable", "order total", "total paid"},
    {"obtained marks", "marks obtained", "secured marks", "total obtained"},
    {"total marks", "maximum marks", "max marks"},
]


def _normalize_label(text: str) -> str:
    return normalize_multilingual_label(text)


def _expand_abbreviations(text: str) -> str:
    tokens = normalize_multilingual_label(text).split()
    return " ".join(ABBREV_MAP.get(t, t) for t in tokens)


def _match_label_score(candidate_label: str, target_labels: List[str]) -> Tuple[int, str, str]:
    """
    Multi-stage multilingual label matcher returning (score 0-100, stage_name, matched_target).
    """
    expanded = list(target_labels)
    for t in target_labels:
        concept = find_cross_lang_concept(t)
        if concept:
            expanded.extend(concept["aliases"])  # type: ignore[arg-type]

    cand_raw = candidate_label.strip()
    cand_norm = normalize_multilingual_label(cand_raw)
    cand_exp = _expand_abbreviations(cand_raw)

    for tgt in expanded:
        if cand_raw.lower() == tgt.lower():
            return 100, "exact", tgt
    for tgt in expanded:
        if cand_norm and cand_norm == normalize_multilingual_label(tgt):
            return 97, "cross_lang_or_norm", tgt
    for tgt in expanded:
        if cand_exp and cand_exp == _expand_abbreviations(tgt):
            return 94, "abbreviation", tgt

    for tgt in expanded:
        tgt_exp = _expand_abbreviations(tgt)
        for grp in ALIAS_GROUPS:
            if cand_exp in grp and tgt_exp in grp:
                return 92, "alias", tgt

    best_fuzz = 0
    best_tgt = ""
    for tgt in expanded:
        t_norm = normalize_multilingual_label(tgt)
        t_exp = _expand_abbreviations(tgt)
        if not cand_norm or not t_norm:
            continue
        r = max(
            fuzz.token_sort_ratio(cand_norm, t_norm),
            fuzz.token_sort_ratio(cand_exp, t_exp) if (cand_exp and t_exp) else 0,
        )
        if r > best_fuzz:
            best_fuzz = int(r)
            best_tgt = tgt
    if best_fuzz >= 76:
        return best_fuzz, "fuzzy", best_tgt
    return 0, "none", ""


def classify_document(text: str) -> str:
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
    """Stages A-D: Inspect document, preserve spatial coordinates & lines, extract text or run OCR."""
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
                p_words: List[Dict[str, Any]] = []
                p_tables: List[Any] = []
                p_text = ""

                if idx < len(plumber_pdf.pages):
                    try:
                        pp = plumber_pdf.pages[idx]
                        p_tables = pp.extract_tables() or []
                        raw_words = pp.extract_words() or []
                        p_words = [
                            {
                                "text": w["text"],
                                "x": float(w["x0"]),
                                "y": float(w["top"]),
                                "w": float(w["x1"] - w["x0"]),
                                "h": float(w["bottom"] - w["top"]),
                                "conf": 99.0,
                            }
                            for w in raw_words
                        ]
                        if p_words:
                            lines = reconstruct_lines_from_words(p_words)
                            p_text = "\n".join(ln["text"] for ln in lines)
                        else:
                            p_text = (pp.extract_text() or "").strip()
                    except Exception:
                        p_text = (reader.pages[idx].extract_text() or "").strip()
                else:
                    p_text = (reader.pages[idx].extract_text() or "").strip()

                preview_path = rendered_pngs[idx] if idx < len(rendered_pngs) else None
                w_px, h_px = (0, 0)
                if preview_path and preview_path.exists():
                    with Image.open(preview_path) as im:
                        w_px, h_px = im.size

                if len(p_text) >= 20:
                    has_embedded_text = True
                    lines = reconstruct_lines_from_words(p_words) if p_words else reconstruct_lines_from_text(p_text)
                    pages_output.append({
                        "page_number": idx + 1,
                        "text": p_text,
                        "lines": lines,
                        "engine": "direct_text",
                        "mean_confidence": 99.0,
                        "words": p_words,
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
                    ocr_words = ocr_res.get("words", [])
                    lines = reconstruct_lines_from_words(ocr_words) if ocr_words else reconstruct_lines_from_text(ocr_res.get("full_text", ""))
                    pages_output.append({
                        "page_number": idx + 1,
                        "text": "\n".join(ln["text"] for ln in lines) or ocr_res.get("full_text", ""),
                        "lines": lines,
                        "engine": ocr_res.get("engine", "tesseract"),
                        "mean_confidence": ocr_res.get("mean_confidence", 0.0),
                        "words": ocr_words,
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
        ocr_words = ocr_res.get("words", [])
        lines = reconstruct_lines_from_words(ocr_words) if ocr_words else reconstruct_lines_from_text(ocr_res.get("full_text", ""))
        pages_output.append({
            "page_number": 1,
            "text": "\n".join(ln["text"] for ln in lines) or ocr_res.get("full_text", ""),
            "lines": lines,
            "engine": ocr_res.get("engine", "tesseract"),
            "mean_confidence": ocr_res.get("mean_confidence", 0.0),
            "words": ocr_words,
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
        full_txt = "\n".join(paras)
        pages_output.append({
            "page_number": 1,
            "text": full_txt,
            "lines": reconstruct_lines_from_text(full_txt),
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
            "lines": reconstruct_lines_from_text(txt),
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


def _find_word_bbox(value_str: str, words: List[Dict[str, Any]]) -> Optional[Dict[str, float]]:
    if not value_str or not words:
        return None
    tokens = [t.strip(".,:$€£₹%").lower() for t in value_str.split() if len(t.strip(".,:")) >= 2]
    if not tokens:
        return None
    first = tokens[0]
    for w in words:
        wt = str(w.get("text", "")).strip(".,:$€£₹%").lower()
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
    if data_type in TYPE_REGEXES:
        return 1.0 if TYPE_REGEXES[data_type].search(val) else 0.72
    if data_type == "boolean":
        return 1.0 if val.lower() in {"true", "false", "yes", "no", "1", "0", "pass", "fail"} else 0.75
    return 0.96


def _contextual_sentence_extract(field: Dict[str, Any], pages: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Stage 7: Extract unlabeled entities from prose sentences (e.g. degree, specialization, year, person name)."""
    key_norm = _expand_abbreviations(field.get("name", "") + " " + field.get("key", ""))
    for page in pages:
        text = page.get("text", "")
        # Pattern: "<Name> completed his/her <Degree> in <Specialization> in <Year>"
        edu_m = re.search(
            r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})\s+(?:completed|earned|graduated\s+with|received)\s+(?:his|her|their|a)?\s*(Bachelor[^,\n.]+|Master[^,\n.]+|B\.?Tech|M\.?Tech|B\.?Sc|M\.?Sc|Ph\.?D|MBA|B\.?A|M\.?A)\s+(?:in\s+([A-Za-z\s&]+?))?(?:\s+in\s+(\d{4}))?(?:[.,\n]|$)",
            text,
        )
        if edu_m:
            person, degree, spec, yr = edu_m.group(1), edu_m.group(2), edu_m.group(3), edu_m.group(4)
            if any(k in key_norm for k in ("name", "person", "student", "candidate")) and person:
                return {"value": person.strip(), "raw_source_text": edu_m.group(0)[:250], "page_number": page["page_number"], "method": "contextual_ner", "confidence": 85.0, "matched_alias": "sentence_subject"}
            if "degree" in key_norm and degree:
                return {"value": degree.strip(), "raw_source_text": edu_m.group(0)[:250], "page_number": page["page_number"], "method": "contextual_ner", "confidence": 86.0, "matched_alias": "degree_phrase"}
            if any(k in key_norm for k in ("special", "major", "branch", "subject", "field")) and spec:
                return {"value": spec.strip(), "raw_source_text": edu_m.group(0)[:250], "page_number": page["page_number"], "method": "contextual_ner", "confidence": 84.0, "matched_alias": "specialization_phrase"}
            if any(k in key_norm for k in ("year", "completion", "graduat")) and yr:
                return {"value": yr.strip(), "raw_source_text": edu_m.group(0)[:250], "page_number": page["page_number"], "method": "contextual_ner", "confidence": 88.0, "matched_alias": "completion_year"}
    return None


def _rule_extract_field(field: Dict[str, Any], pages: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Multi-stage field resolution: KV -> Spatial Columns -> Tables -> Vertical Next-Line -> Regex -> Contextual NER."""
    labels = [field["name"]] + list(field.get("alternative_labels") or [])
    dtype = field.get("data_type", "text")

    best_candidate: Optional[Dict[str, Any]] = None
    best_score = 0.0

    for page in pages:
        pnum = page["page_number"]
        lines = page.get("lines") or reconstruct_lines_from_text(page.get("text", ""))
        ocr_conf = float(page.get("mean_confidence") or 95.0)

        for idx, line_obj in enumerate(lines):
            line = line_obj["text"]
            cols = line_obj.get("columns", [line])

            # 1. Punctuation Key-Value (Label: Value or Label = Value)
            kv_match = re.match(r"^([^:=\-|]{2,60}?)\s*[:=]\s*(.+)$", line)
            if kv_match:
                left, right = kv_match.group(1).strip(), kv_match.group(2).strip()
                m_score, stage, matched_tgt = _match_label_score(left, labels)
                if m_score >= 76 and right:
                    cleaned = _clean_value_by_type(right, dtype)
                    conf = round(min(99.5, (m_score * 0.6 + ocr_conf * 0.4) * _validate_type_score(cleaned, dtype)), 1)
                    if conf > best_score:
                        best_score = conf
                        best_candidate = {
                            "value": cleaned,
                            "raw_source_text": line[:300],
                            "page_number": pnum,
                            "method": stage,
                            "matched_alias": matched_tgt,
                            "confidence": conf,
                            "bbox": _find_word_bbox(cleaned, page.get("words", [])),
                        }

            # 2. Spatial / Adjacent Column Key-Value (e.g. "Registration No.    2024-8812" without colon)
            if len(cols) >= 2:
                for c_idx in range(len(cols) - 1):
                    left_col = cols[c_idx].rstrip(":-").strip()
                    right_col = cols[c_idx + 1].strip()
                    m_score, stage, matched_tgt = _match_label_score(left_col, labels)
                    if m_score >= 78 and right_col:
                        cleaned = _clean_value_by_type(right_col, dtype)
                        conf = round(min(97.0, (m_score * 0.58 + ocr_conf * 0.4) * _validate_type_score(cleaned, dtype)), 1)
                        if conf > best_score:
                            best_score = conf
                            best_candidate = {
                                "value": cleaned,
                                "raw_source_text": f"{left_col} | {right_col}"[:300],
                                "page_number": pnum,
                                "method": f"spatial_{stage}",
                                "matched_alias": matched_tgt,
                                "confidence": conf,
                                "bbox": _find_word_bbox(cleaned, page.get("words", [])),
                            }

            # 3. Vertical label-above-value (Line i is label, Line i+1 is value)
            if idx + 1 < len(lines) and ":" not in line:
                m_score, stage, matched_tgt = _match_label_score(line.rstrip(":"), labels)
                next_val = lines[idx + 1]["text"].strip()
                if m_score >= 85 and next_val and len(next_val) < 100 and ":" not in next_val[:25]:
                    cleaned = _clean_value_by_type(next_val, dtype)
                    conf = round(min(93.0, (m_score * 0.52 + ocr_conf * 0.43) * _validate_type_score(cleaned, dtype)), 1)
                    if conf > best_score:
                        best_score = conf
                        best_candidate = {
                            "value": cleaned,
                            "raw_source_text": f"{line} -> {next_val}"[:300],
                            "page_number": pnum,
                            "method": f"vertical_{stage}",
                            "matched_alias": matched_tgt,
                            "confidence": conf,
                            "bbox": _find_word_bbox(cleaned, page.get("words", [])),
                        }

        # 4. Table cells lookup
        for tbl in page.get("tables", []):
            if len(tbl) >= 2:
                headers = [str(h or "").strip() for h in tbl[0]]
                for h_idx, h in enumerate(headers):
                    m_score, stage, matched_tgt = _match_label_score(h, labels)
                    if m_score >= 82 and h_idx < len(tbl[1]) and tbl[1][h_idx]:
                        val = _clean_value_by_type(str(tbl[1][h_idx]), dtype)
                        conf = round(min(95.0, m_score * 0.95), 1)
                        if conf > best_score:
                            best_score = conf
                            best_candidate = {
                                "value": val,
                                "raw_source_text": f"{h}: {val}"[:300],
                                "page_number": pnum,
                                "method": f"table_{stage}",
                                "matched_alias": matched_tgt,
                                "confidence": conf,
                                "bbox": None,
                            }

        # 5. Type-specific regex fallback for email/phone
        if not best_candidate and dtype in {"email", "phone"}:
            m = TYPE_REGEXES[dtype].search(page.get("text", ""))
            if m:
                val = m.group(0).strip()
                best_candidate = {
                    "value": val,
                    "raw_source_text": val,
                    "page_number": pnum,
                    "method": "regex",
                    "matched_alias": dtype,
                    "confidence": round(min(92.0, 0.88 * ocr_conf), 1),
                    "bbox": _find_word_bbox(val, page.get("words", [])),
                }

    # 6. Contextual sentence NER fallback for unlabeled prose
    if not best_candidate:
        ner_hit = _contextual_sentence_extract(field, pages)
        if ner_hit:
            return ner_hit

    return best_candidate


def _compute_review_status(confidence: Optional[float], value: Optional[str]) -> str:
    if value is None or str(value).strip() == "":
        return "not_present"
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
    """Run Stages F-I and return extracted records with debug traces."""
    pages = inspection["pages"]
    records: List[Dict[str, Any]] = []

    main_fields = [f for f in schema_fields if (f.get("sheet_name") or "Main") == "Main"] or schema_fields
    extracted_map: Dict[str, Dict[str, Any]] = {}
    missing_or_low: List[Dict[str, Any]] = []

    for f in main_fields:
        res = _rule_extract_field(f, pages)
        if res:
            extracted_map[f["key"]] = res
            if res["confidence"] < settings.CONFIDENCE_REVIEW:
                missing_or_low.append(f)
        else:
            missing_or_low.append(f)

    if processing_mode in {"balanced", "deep"} and missing_or_low:
        target_fields = main_fields if processing_mode == "deep" else missing_or_low
        ai_res = extract_fields_with_ollama(inspection["combined_text"], target_fields, page_number=1)
        if ai_res:
            for f in target_fields:
                key = f["key"]
                if key in ai_res and (key not in extracted_map or extracted_map[key]["confidence"] < settings.CONFIDENCE_REVIEW):
                    item = ai_res[key]
                    cleaned = _clean_value_by_type(item["value"], f.get("data_type", "text"))
                    src_present = item["raw_source_text"].lower() in inspection["combined_text"].lower()
                    conf = round((85.0 if src_present else 65.0) * _validate_type_score(cleaned, f.get("data_type", "text")), 1)
                    pnum = item.get("page_number", 1)
                    p_words = pages[pnum - 1].get("words", []) if 0 < pnum <= len(pages) else []
                    extracted_map[key] = {
                        "value": cleaned,
                        "raw_source_text": item["raw_source_text"],
                        "page_number": pnum,
                        "method": "local_ai",
                        "matched_alias": "ollama_json",
                        "confidence": conf,
                        "bbox": _find_word_bbox(cleaned, p_words),
                    }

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
                "matched_alias": item.get("matched_alias"),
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
                "method": "not_detected",
                "matched_alias": None,
                "confidence": None,
                "review_status": "not_present" if not default_val else "review_suggested",
                "bbox": None,
            }

    overall_conf = round(sum(confs) / len(confs), 1) if confs else 0.0
    records.append({
        "sheet_name": "Main",
        "overall_confidence": overall_conf,
        "review_status": "needs_review" if needs_review else "pending",
        "values": main_values,
    })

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
                        "review_status": "review_suggested" if val_str else "not_present",
                        "bbox": None,
                    }
                records.append({
                    "sheet_name": target_sheet,
                    "overall_confidence": 88.0,
                    "review_status": "pending",
                    "values": row_vals,
                })

    return records
