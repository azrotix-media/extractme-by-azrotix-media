"""Context-aware OCR ambiguity correction and multi-pass scoring."""

import re
from typing import Any, Dict


NUMERIC_CONFUSIONS = {
    "O": "0",
    "o": "0",
    "Q": "0",
    "I": "1",
    "l": "1",
    "|": "1",
    "S": "5",
    "s": "5",
    "B": "8",
    "Z": "2",
    "z": "2",
    "G": "6",
}


def score_ocr_pass(text: str, confidence: float) -> float:
    """Rank OCR passes by confidence and alphanumeric coherence (never raw length)."""
    trimmed = text.strip()
    if not trimmed:
        return 0.0
    alnum = len(re.findall(r"[A-Za-z0-9\u0900-\u097F]", trimmed))
    coherence = min(100.0, (alnum / max(1, len(trimmed))) * 125.0)
    return round(confidence * 0.6 + coherence * 0.4, 2)


def apply_context_aware_correction(raw_value: str, data_type: str) -> Dict[str, Any]:
    """Resolve O/0, I/l/1, S/5, B/8 in numeric fields while flagging uncertain identifiers."""
    orig = raw_value.strip()
    if not orig:
        return {"original": orig, "corrected": orig, "was_modified": False, "requires_verification": False}

    if data_type in {"integer", "decimal", "currency", "percentage"}:
        replaced = re.sub(
            r"(?<=\d)[OoQl|SBZGsz]|^[OoQl|SBZGsz](?=\d)",
            lambda m: NUMERIC_CONFUSIONS.get(m.group(0), m.group(0)),
            orig,
        )
        if replaced != orig:
            return {
                "original": orig,
                "corrected": replaced,
                "was_modified": True,
                "requires_verification": True,
                "note": f"Disambiguated numeric OCR characters ('{orig}' -> '{replaced}')",
            }

    if data_type == "identifier" and re.search(r"[A-Za-z]\d[A-Za-z]|\d[OoIl]\d", orig):
        return {
            "original": orig,
            "corrected": orig,
            "was_modified": False,
            "requires_verification": True,
            "note": "Identifier has potential O/0 or I/1 ambiguity; verify against source.",
        }

    return {"original": orig, "corrected": orig, "was_modified": False, "requires_verification": False}
