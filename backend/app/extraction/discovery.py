"""Dynamic field discovery with structural scoring, noise rejection, and semantic normalization."""

import re
import uuid
from typing import Any, Dict, List, Set, Tuple

from app.extraction.layout import reconstruct_lines_from_text
from app.extraction.multilingual import find_cross_lang_concept, normalize_multilingual_label
from app.extraction.pipeline import classify_document


CONFLICT_PAIRS = [
    ("total", "obtained"),
    ("total", "subtotal"),
    ("total", "tax"),
    ("issue", "due"),
    ("start", "end"),
    ("first", "last"),
    ("buyer", "vendor"),
    ("buyer", "supplier"),
    ("min", "max"),
]

SYNONYM_MAP = {
    "reg": "registration",
    "enrolment": "registration",
    "enrollment": "registration",
    "inv": "invoice",
    "no": "number",
    "num": "number",
    "id": "number",
    "candidate": "student",
    "applicant": "student",
    "mob": "phone",
    "mobile": "phone",
    "tel": "phone",
    "contact": "phone",
    "curr": "currency",
    "pct": "percentage",
    "percent": "percentage",
    "dob": "date_of_birth",
    "amt": "amount",
    "supplier": "vendor",
    "company": "vendor",
}

BOILERPLATE_RE = re.compile(
    r"^(page\s+\d+(\s+of\s+\d+)?|confidential|all\s+rights\s+reserved|generated\s+on|copyright|note|disclaimer|thank\s+you|step\s+\d+)$",
    re.IGNORECASE,
)


def _canonical_tokens(label: str) -> List[str]:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", label.lower())
    return [SYNONYM_MAP.get(t, t) for t in cleaned.split() if t]


def are_labels_equivalent(a: str, b: str) -> bool:
    ca = find_cross_lang_concept(a)
    cb = find_cross_lang_concept(b)
    if ca and cb and ca["en"] == cb["en"]:
        return True
    ta = _canonical_tokens(a)
    tb = _canonical_tokens(b)
    if not ta or not tb:
        return normalize_multilingual_label(a) == normalize_multilingual_label(b)
    sa, sb = set(ta), set(tb)
    for x, y in CONFLICT_PAIRS:
        if (x in sa and y in sb) or (y in sa and x in sb):
            return False
    if "_".join(ta) == "_".join(tb):
        return True
    inter = len(sa & sb)
    union = len(sa | sb)
    return union > 0 and (inter / union) >= 0.75


def _infer_type(label: str, samples: List[str]) -> str:
    low = label.lower()
    s = samples[0] if samples else ""
    if "email" in low or re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]+$", s):
        return "email"
    if any(k in low for k in ("phone", "mobile", "tel")):
        return "phone"
    if "percent" in low or re.match(r"^-?\d+(?:\.\d+)?\s*%$", s):
        return "percentage"
    if "date" in low or "dob" in low:
        return "date"
    if re.search(r"[$€£₹]|USD|INR|EUR|GBP", s) or any(k in low for k in ("amount", "tax", "subtotal", "price")):
        if "marks" not in low:
            return "currency"
    if re.match(r"^-?\d+$", s.replace(",", "")) and "no" not in low and "id" not in low:
        return "integer"
    if re.match(r"^-?\d+\.\d+$", s.replace(",", "")):
        return "decimal"
    if any(k in low for k in ("no", "id", "number", "code", "reg")):
        return "identifier"
    return "text"


def _validate_candidate_label(label: str, value: str) -> Tuple[bool, str]:
    """Reject random words, boilerplate, page numbers, long prose, and OCR garbage."""
    if not label or len(label) < 2 or len(label) > 48:
        return False, "label_length_out_of_bounds"
    if len(label.split()) > 5:
        return False, "too_many_words_prose"
    if BOILERPLATE_RE.match(label):
        return False, "boilerplate_or_page_number"
    if re.match(r"^\d+([./-]\d+)*$", label):
        return False, "standalone_number"
    if not re.search(r"[A-Za-z\u0900-\u097F]{2,}", label):
        return False, "no_alphabetic_word"
    if len(value) > 160:
        return False, "value_too_long_paragraph"
    return True, "ok"


def discover_fields_inventory(
    documents: List[Dict[str, Any]],
    exhaustive: bool = True,
    sample_limit: int = 20,
) -> Dict[str, Any]:
    """
    Analyze parsed documents ({id, filename, text, lines, mean_confidence}) and dynamically
    build a scored, normalized field inventory + rejected candidates for debugging.
    """
    target_docs = documents if exhaustive or len(documents) <= sample_limit else documents[:sample_limit]
    is_estimated = not exhaustive and len(documents) > len(target_docs)

    clusters: List[Dict[str, Any]] = []
    rejected: List[Dict[str, str]] = []

    def register(label: str, val: str, doc_id: str, fname: str, cat: str, conf: float, struct_bonus: int):
        clean_lbl = re.sub(r"\s+", " ", label).strip()
        clean_val = val.strip()
        ok, reason = _validate_candidate_label(clean_lbl, clean_val)
        if not ok:
            if len(rejected) < 100:
                rejected.append({"label": clean_lbl[:60], "reason": reason, "source_doc": fname})
            return

        matched = next((c for c in clusters if are_labels_equivalent(c["display_name"], clean_lbl)), None)
        if not matched:
            matched = {
                "display_name": clean_lbl.title(),
                "original_labels": {clean_lbl},
                "samples": [],
                "doc_ids": set(),
                "doc_names": set(),
                "categories": {},
                "confs": [],
                "struct_scores": [],
            }
            clusters.append(matched)
        else:
            matched["original_labels"].add(clean_lbl)

        matched["doc_ids"].add(doc_id)
        matched["doc_names"].add(fname)
        matched["categories"][cat] = matched["categories"].get(cat, 0) + 1
        matched["confs"].append(conf)
        matched["struct_scores"].append(struct_bonus)
        if len(matched["samples"]) < 4 and clean_val not in matched["samples"]:
            matched["samples"].append(clean_val[:80])

    for doc in target_docs:
        text = doc.get("text", "")
        cat = classify_document(text)
        conf = float(doc.get("mean_confidence", 95.0))
        lines = doc.get("lines") or reconstruct_lines_from_text(text)

        for idx, line_obj in enumerate(lines):
            line = line_obj["text"]
            cols = line_obj.get("columns", [line])

            # 1. Punctuation Key-Value (Label: Value)
            kv = re.match(r"^([A-Za-z\u0900-\u097F][A-Za-z0-9\u0900-\u097F\s./#&()-]{1,48}?)\s*[:=]\s*(.+)$", line)
            if kv:
                register(kv.group(1), kv.group(2), doc["id"], doc["filename"], cat, conf, struct_bonus=92)
                continue

            # 2. Spatial multi-column KV (Label    Value)
            if len(cols) >= 2:
                for c_idx in range(len(cols) - 1):
                    left_col = cols[c_idx].rstrip(":-").strip()
                    right_col = cols[c_idx + 1].strip()
                    if re.match(r"^[A-Za-z\u0900-\u097F]", left_col):
                        register(left_col, right_col, doc["id"], doc["filename"], cat, conf, struct_bonus=84)

            # 3. Pipe-delimited table header
            if "|" in line:
                cells = [c.strip() for c in line.split("|") if c.strip()]
                if 2 <= len(cells) <= 8 and all(len(c) < 30 and re.match(r"^[A-Za-z]", c) for c in cells):
                    for h in cells:
                        register(h, "(Table Column)", doc["id"], doc["filename"], cat, 82.0, struct_bonus=78)

    total = max(1, len(target_docs))
    used_keys: Set[str] = set()
    inventory = []
    uncertain = []

    for c in clusters:
        top_cat = max(c["categories"].items(), key=lambda x: x[1])[0]
        concept = find_cross_lang_concept(c["display_name"])
        raw_for_key = concept["en"] if concept else c["display_name"]
        base_key = re.sub(r"[^\w]+", "_", str(raw_for_key).lower()).strip("_") or "field"
        key = base_key
        n = 2
        while key in used_keys:
            key = f"{base_key}_{n}"
            n += 1
        used_keys.add(key)

        doc_count = len(c["doc_ids"])
        coverage_pct = round((doc_count / total) * 100)
        avg_ocr = sum(c["confs"]) / len(c["confs"]) if c["confs"] else 75.0
        avg_struct = sum(c["struct_scores"]) / len(c["struct_scores"]) if c["struct_scores"] else 70.0
        recurrence_bonus = min(100.0, coverage_pct + 25.0)
        candidate_score = round(avg_struct * 0.45 + avg_ocr * 0.35 + recurrence_bonus * 0.20)

        item = {
            "id": str(uuid.uuid4()),
            "key": key,
            "display_name": c["display_name"],
            "original_labels": sorted(c["original_labels"]),
            "data_type": _infer_type(c["display_name"], c["samples"]),
            "document_count": doc_count,
            "total_analyzed": total,
            "coverage_pct": coverage_pct,
            "is_estimated_coverage": is_estimated,
            "sample_values": c["samples"],
            "confidence": candidate_score,
            "source_docs": sorted(c["doc_names"]),
            "category": top_cat,
        }
        if candidate_score >= 55:
            inventory.append(item)
        else:
            uncertain.append(item)

    inventory.sort(key=lambda x: (x["coverage_pct"], x["confidence"]), reverse=True)
    return {
        "fields": inventory,
        "uncertain_fields": uncertain,
        "rejected_candidates": rejected,
        "total_analyzed": len(target_docs),
        "is_estimated": is_estimated,
    }
