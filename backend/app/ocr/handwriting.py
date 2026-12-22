"""Handwriting region segmentation and printed/handwritten line classification."""

from pathlib import Path
from typing import Any, Dict, List
import cv2
import numpy as np


def segment_text_lines(image_path: Path) -> List[Dict[str, Any]]:
    """Segment horizontal text lines via projection profile and classify printed vs potential handwriting."""
    gray = cv2.imread(str(image_path), cv2.IMREAD_GRAYSCALE)
    if gray is None:
        return []
    h, w = gray.shape
    _, binary = cv2.threshold(gray, 175, 1, cv2.THRESH_BINARY_INV)
    row_sums = np.sum(binary, axis=1)
    min_dark = max(2, int(w * 0.005))

    bands = []
    in_band = False
    start = 0
    for y in range(h):
        if row_sums[y] >= min_dark:
            if not in_band:
                in_band = True
                start = y
        elif in_band:
            if y - start >= 8:
                bands.append((max(0, start - 4), min(h, y + 4)))
            in_band = False
    if in_band and h - start >= 8:
        bands.append((max(0, start - 4), h))

    heights = sorted([y1 - y0 for y0, y1 in bands])
    median_h = heights[len(heights) // 2] if heights else 24

    regions: List[Dict[str, Any]] = []
    for y0, y1 in bands[:60]:
        bh = y1 - y0
        region_type = "potential_handwriting" if (bh > median_h * 1.45 or bh > 44) else "printed"
        regions.append({"y0": y0, "y1": y1, "height": bh, "region_type": region_type})
    return regions
