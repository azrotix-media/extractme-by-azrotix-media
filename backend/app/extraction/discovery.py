"""Dynamic field discovery and semantic label normalization across arbitrary documents."""

import re
import uuid
from typing import Any, Dict, List, Set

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


def _canonical_tokens(label: str) -> List[str]:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", label.lower())
    return [SYNONYM_MAP.get(t, t) for t in cleaned.split() if t]


def are_labels_equivalent(a: str, b: str) -> bool:
    ta = _canonical_tokens(a)
    tb = _canonical_tokens(b)
    if not ta or not tb:
        return False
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


def discover_fields_inventory(
    documents: List[Dict[str, Any]],
    exhaustive: bool = True,
    sample_limit: int = 20,
) -> Dict[str, Any]:
    """
    Analyze parsed documents ({id, filename, text, mean_confidence}) and dynamically
    build a normalized field inventory with coverage and sample values.
    """
    target_docs = documents if exhaustive or len(documents) <= sample_limit else documents[:sample_limit]
    is_estimated = not exhaustive and len(documents) > len(target_docs)

    clusters: List[Dict[str, Any]] = []

    def register(label: str, val: str, doc_id: str, fname: str, cat: str, conf: float):
        clean_lbl = re.sub(r"\s+", " ", label).strip()
        clean_val = val.strip()
        if not clean_lbl or len(clean_lbl) < 2 or len(clean_lbl) > 50 or not clean_val:
            return
        if len(clean_lbl.split()) > 5:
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
            }
            clusters.append(matched)
        else:
            matched["original_labels"].add(clean_lbl)

        matched["doc_ids"].add(doc_id)
        matched["doc_names"].add(fname)
        matched["categories"][cat] = matched["categories"].get(cat, 0) + 1
        matched["confs"].append(conf)
        if len(matched["samples"]) < 4 and clean_val not in matched["samples"]:
            matched["samples"].append(clean_val[:80])

    for doc in target_docs:
        text = doc.get("text", "")
        cat = classify_document(text)
        conf = float(doc.get("mean_confidence", 95.0))
        for raw_line in text.splitlines():
            line = raw_line.strip()
            if not line:
                continue
            kv = re.match(r"^([A-Za-z][A-Za-z0-9\s./#&()-]{1,48}?)\s*[:=\-]\s*(.+)$", line)
            if kv:
                register(kv.group(1), kv.group(2), doc["id"], doc["filename"], cat, conf)
                continue
            if "|" in line:
                cells = [c.strip() for c in line.split("|") if c.strip()]
                if 2 <= len(cells) <= 8 and all(len(c) < 30 and re.match(r"^[A-Za-z]", c) for c in cells):
                    for h in cells:
                        register(h, "(Table Column)", doc["id"], doc["filename"], cat, 80.0)

    total = max(1, len(target_docs))
    used_keys: Set[str] = set()
    inventory = []
    for c in clusters:
        top_cat = max(c["categories"].items(), key=lambda x: x[1])[0]
        base_key = re.sub(r"[^a-z0-9]+", "_", c["display_name"].lower()).strip("_") or "field"
        key = base_key
        n = 2
        while key in used_keys:
            key = f"{base_key}_{n}"
            n += 1
        used_keys.add(key)

        doc_count = len(c["doc_ids"])
        inventory.append({
            "id": str(uuid.uuid4()),
            "key": key,
            "display_name": c["display_name"],
            "original_labels": sorted(c["original_labels"]),
            "data_type": _infer_type(c["display_name"], c["samples"]),
            "document_count": doc_count,
            "total_analyzed": total,
            "coverage_pct": round((doc_count / total) * 100),
            "is_estimated_coverage": is_estimated,
            "sample_values": c["samples"],
            "confidence": round(sum(c["confs"]) / len(c["confs"])) if c["confs"] else 75,
            "source_docs": sorted(c["doc_names"]),
            "category": top_cat,
        })

    inventory.sort(key=lambda x: (x["coverage_pct"], x["confidence"]), reverse=True)
    return {"fields": inventory, "total_analyzed": len(target_docs), "is_estimated": is_estimated}
