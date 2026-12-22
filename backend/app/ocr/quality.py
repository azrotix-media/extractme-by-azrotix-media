"""Backend Document Quality Assessment using OpenCV and histogram analysis."""

from pathlib import Path
from typing import Any, Dict, List
import cv2
import numpy as np


def assess_image_quality(image_path: Path) -> Dict[str, Any]:
    """Analyze sharpness, blur, resolution, brightness, contrast, shadow distribution, and noise."""
    img = cv2.imread(str(image_path), cv2.IMREAD_GRAYSCALE)
    if img is None:
        return {
            "width": 0,
            "height": 0,
            "laplacian_variance": 100.0,
            "blur_severity": "sharp",
            "mean_brightness": 180.0,
            "contrast_std": 40.0,
            "shadow_unevenness": 10.0,
            "is_low_resolution": False,
            "has_shadow": False,
            "recommended_mode": "fast",
            "reasons": [],
        }

    h, w = img.shape
    lap_var = float(cv2.Laplacian(img, cv2.CV_64F).var())
    mean_b = float(np.mean(img))
    contrast_std = float(np.std(img))

    # Quadrant brightness range for shadow unevenness
    mh, mw = h // 2, w // 2
    q_means = [
        float(np.mean(img[:mh, :mw])),
        float(np.mean(img[:mh, mw:])),
        float(np.mean(img[mh:, :mw])),
        float(np.mean(img[mh:, mw:])),
    ]
    shadow_unevenness = max(q_means) - min(q_means)

    is_low_res = max(w, h) < 1000
    has_shadow = shadow_unevenness > 32.0
    blur_sev = "blurry" if lap_var < 60.0 else ("mild_blur" if lap_var < 160.0 else "sharp")

    reasons: List[str] = []
    if is_low_res:
        reasons.append("low_resolution")
    if blur_sev != "sharp":
        reasons.append(blur_sev)
    if has_shadow:
        reasons.append("uneven_lighting_or_shadow")
    if contrast_std < 28.0:
        reasons.append("low_contrast")

    recommended = "fast"
    if len(reasons) >= 2 or blur_sev == "blurry" or has_shadow:
        recommended = "deep"
    elif len(reasons) == 1:
        recommended = "smart"

    return {
        "width": w,
        "height": h,
        "laplacian_variance": round(lap_var, 2),
        "blur_severity": blur_sev,
        "mean_brightness": round(mean_b, 2),
        "contrast_std": round(contrast_std, 2),
        "shadow_unevenness": round(shadow_unevenness, 2),
        "is_low_resolution": is_low_res,
        "has_shadow": has_shadow,
        "recommended_mode": recommended,
        "reasons": reasons,
    }
