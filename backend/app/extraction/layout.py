"""Spatial layout reconstruction for PDF word coordinates and OCR bounding boxes."""

import re
from typing import Any, Dict, List, Optional


def reconstruct_lines_from_words(
    words: List[Dict[str, Any]],
    y_tolerance: float = 4.5,
) -> List[Dict[str, Any]]:
    """
    Group positioned words ({text, x, y, w, h, conf}) into spatially ordered lines,
    detecting large horizontal column gaps as tab/column separators.
    """
    if not words:
        return []

    sorted_words = sorted(words, key=lambda w: (float(w.get("y", 0)), float(w.get("x", 0))))
    lines_raw: List[List[Dict[str, Any]]] = []

    for w in sorted_words:
        txt = str(w.get("text", "")).strip()
        if not txt:
            continue
        wy = float(w.get("y", 0))
        if not lines_raw:
            lines_raw.append([w])
            continue
        last_line_y = sum(float(x.get("y", 0)) for x in lines_raw[-1]) / len(lines_raw[-1])
        if abs(wy - last_line_y) <= y_tolerance:
            lines_raw[-1].append(w)
        else:
            lines_raw.append([w])

    reconstructed: List[Dict[str, Any]] = []
    for line_words in lines_raw:
        line_words.sort(key=lambda w: float(w.get("x", 0)))
        parts: List[str] = []
        columns: List[str] = []
        cur_col: List[str] = []

        for idx, w in enumerate(line_words):
            txt = str(w.get("text", "")).strip()
            if idx == 0:
                parts.append(txt)
                cur_col.append(txt)
                continue
            prev = line_words[idx - 1]
            prev_right = float(prev.get("x", 0)) + float(prev.get("w", 0))
            cur_x = float(w.get("x", 0))
            gap = cur_x - prev_right
            avg_char = max(4.0, float(prev.get("w", 10)) / max(1, len(str(prev.get("text", "")))))

            if gap > avg_char * 1.9:
                # Significant horizontal gap -> column boundary
                columns.append(" ".join(cur_col))
                cur_col = [txt]
                parts.append("    " + txt)
            else:
                cur_col.append(txt)
                parts.append(" " + txt)

        if cur_col:
            columns.append(" ".join(cur_col))

        min_x = min(float(w.get("x", 0)) for w in line_words)
        min_y = min(float(w.get("y", 0)) for w in line_words)
        max_r = max(float(w.get("x", 0)) + float(w.get("w", 0)) for w in line_words)
        max_b = max(float(w.get("y", 0)) + float(w.get("h", 0)) for w in line_words)

        reconstructed.append({
            "text": "".join(parts).strip(),
            "columns": [c.strip() for c in columns if c.strip()],
            "x": round(min_x, 1),
            "y": round(min_y, 1),
            "w": round(max_r - min_x, 1),
            "h": round(max_b - min_y, 1),
            "words": line_words,
        })

    return reconstructed


def reconstruct_lines_from_text(text: str) -> List[Dict[str, Any]]:
    """Fallback spatial line representation for plain text or DOCX paragraphs."""
    lines: List[Dict[str, Any]] = []
    for idx, raw in enumerate(text.splitlines()):
        stripped = raw.strip()
        if not stripped:
            continue
        # Detect multi-space column splits
        cols = [c.strip() for c in re.split(r"\s{3,}|\t+|\|", stripped) if c.strip()]
        lines.append({
            "text": stripped,
            "columns": cols if len(cols) > 1 else [stripped],
            "x": 0.0,
            "y": float(idx * 20),
            "w": float(len(stripped) * 7),
            "h": 16.0,
            "words": [],
        })
    return lines
