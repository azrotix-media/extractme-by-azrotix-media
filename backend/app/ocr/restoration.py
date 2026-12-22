"""Quality-profile-driven OpenCV image restoration (deskew, shadow normalization, CLAHE, sharpen, Otsu)."""

from pathlib import Path
from typing import Dict, Any
import cv2
import numpy as np


def restore_image_for_ocr(image_path: Path, preset: str, quality: Dict[str, Any]) -> np.ndarray:
    """Apply targeted OpenCV restoration without blindly destroying thin strokes."""
    img = cv2.imread(str(image_path))
    if img is None:
        raise ValueError(f"Could not read image: {image_path}")
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # Resolution-aware upscaling for low-res inputs
    h, w = gray.shape
    if quality.get("is_low_resolution") or max(h, w) < 1200:
        scale = max(1.5, 1400.0 / max(1, max(h, w)))
        gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

    if preset == "shadow_norm":
        dilated = cv2.dilate(gray, np.ones((15, 15), np.uint8))
        bg = cv2.medianBlur(dilated, 21)
        norm = 255 - cv2.absdiff(gray, bg)
        gray = cv2.normalize(norm, None, 0, 255, cv2.NORM_MINMAX)

    if preset in {"contrast", "shadow_norm"}:
        clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
        gray = clahe.apply(gray)

    if preset == "sharpen":
        blurred = cv2.GaussianBlur(gray, (0, 0), 2.0)
        gray = cv2.addWeighted(gray, 1.6, blurred, -0.6, 0)

    if preset == "denoise":
        gray = cv2.fastNlMeansDenoising(gray, h=9)

    if preset == "otsu_binary":
        _, gray = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)

    # Gentle deskew for small skew angles (0.5..15 deg)
    _, inv = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    coords = np.column_stack(np.where(inv > 0))
    if len(coords) > 150:
        angle = cv2.minAreaRect(coords)[-1]
        angle = -(90 + angle) if angle < -45 else -angle
        if 0.5 < abs(angle) < 15.0:
            (bh, bw) = gray.shape
            M = cv2.getRotationMatrix2D((bw // 2, bh // 2), angle, 1.0)
            gray = cv2.warpAffine(gray, M, (bw, bh), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

    return gray
