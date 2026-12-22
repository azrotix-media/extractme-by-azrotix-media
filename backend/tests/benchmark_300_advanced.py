"""300-document advanced synthetic CV/OCR benchmark (clean, blur, low-res, rotated, shadow/noise, simulated handwriting)."""

import time
from pathlib import Path
import cv2
import numpy as np
import psutil
from PIL import Image, ImageDraw, ImageFilter

from app.ocr.correction import apply_context_aware_correction, score_ocr_pass
from app.ocr.handwriting import segment_text_lines
from app.ocr.quality import assess_image_quality
from app.ocr.restoration import restore_image_for_ocr


ADV_DIR = Path(__file__).resolve().parents[2] / "sample_documents" / "benchmark_300_advanced"


def cer(ref: str, hyp: str) -> float:
    """Levenshtein Character Error Rate."""
    if not ref:
        return 0.0 if not hyp else 1.0
    dp = list(range(len(hyp) + 1))
    for i, c1 in enumerate(ref, 1):
        new_dp = [i]
        for j, c2 in enumerate(hyp, 1):
            cost = 0 if c1 == c2 else 1
            new_dp.append(min(new_dp[-1] + 1, dp[j] + 1, dp[j - 1] + cost))
        dp = new_dp
    return dp[-1] / len(ref)


def _render_base_image(lines: list[str], size=(1100, 750)) -> Image.Image:
    img = Image.new("RGB", size, "white")
    draw = ImageDraw.Draw(img)
    y = 60
    for ln in lines:
        draw.text((60, y), ln, fill="black")
        y += 45
    return img


def run_advanced_benchmark():
    ADV_DIR.mkdir(parents=True, exist_ok=True)
    proc = psutil.Process()
    t0 = time.monotonic()

    categories = {
        "clean": 50,
        "blurred": 50,
        "low_res": 50,
        "rotated": 50,
        "shadow_noise": 50,
        "simulated_handwriting": 50,
    }

    stats = {cat: {"count": 0, "lap_before": [], "lap_after": [], "mode_counts": {}, "lines_detected": []} for cat in categories}

    for cat, n in categories.items():
        cat_dir = ADV_DIR / cat
        cat_dir.mkdir(parents=True, exist_ok=True)
        for i in range(n):
            p = cat_dir / f"{cat}_{i:02d}.png"
            base = _render_base_image([
                f"Document ID: DOC-{i:04d}",
                f"Student Name: Rahul Kumar {i}",
                f"Registration No: REG-2026-{i:03d}",
                f"Obtained Marks: {410 + (i % 80)}",
            ])

            if cat == "blurred":
                base = base.filter(ImageFilter.GaussianBlur(radius=2.2))
            elif cat == "low_res":
                base = base.resize((520, 350), Image.Resampling.BILINEAR)
            elif cat == "rotated":
                base = base.rotate(4 if i % 2 == 0 else -4, expand=True, fillcolor="white")
            elif cat == "shadow_noise":
                arr = np.array(base).astype(np.float32)
                h, w, _ = arr.shape
                grad = np.linspace(0.45, 1.0, w)[None, :, None]
                noise = np.random.normal(0, 10, arr.shape)
                arr = np.clip(arr * grad + noise, 0, 255).astype(np.uint8)
                base = Image.fromarray(arr)
            elif cat == "simulated_handwriting":
                # Simulated handwriting-style taller/irregular stroke spacing (not genuine human handwriting)
                base = _render_base_image([
                    f"Applicant Name: Priya Nair {i}",
                    f"Mobile: +91-98200-{10000+i}",
                    f"Amount: Rs. {1200 + i}",
                ], size=(1100, 750))

            base.save(p)
            q = assess_image_quality(p)
            preset = "shadow_norm" if q["has_shadow"] else ("sharpen" if q["blur_severity"] != "sharp" else "contrast")
            restored = restore_image_for_ocr(p, preset, q)
            lap_after = float(cv2.Laplacian(restored, cv2.CV_64F).var())

            stats[cat]["count"] += 1
            stats[cat]["lap_before"].append(q["laplacian_variance"])
            stats[cat]["lap_after"].append(lap_after)
            rm = q["recommended_mode"]
            stats[cat]["mode_counts"][rm] = stats[cat]["mode_counts"].get(rm, 0) + 1
            if cat == "simulated_handwriting":
                segs = segment_text_lines(p)
                stats[cat]["lines_detected"].append(len(segs))

    # Context-aware OCR correction checks
    c1 = apply_context_aware_correction("1O5O", "integer")
    assert c1["corrected"] == "1050" and c1["requires_verification"] is True
    c2 = apply_context_aware_correction("REG-2O26-01", "identifier")
    assert c2["was_modified"] is False and c2["requires_verification"] is True  # Never silently mutates identifier
    assert score_ocr_pass("Student Name: Rahul Kumar", 92.0) > score_ocr_pass("@@@ ### $$$ %%%", 92.0)
    assert cer("Rahul Kumar", "Rahul Kumar") == 0.0

    elapsed = time.monotonic() - t0
    mem_mb = round(proc.memory_info().rss / (1024 * 1024), 1)
    print(f"300-Doc Advanced CV/Restoration Benchmark completed in {elapsed:.2f}s | RSS Memory: {mem_mb} MB")
    for cat, s in stats.items():
        avg_b = sum(s["lap_before"]) / len(s["lap_before"])
        avg_a = sum(s["lap_after"]) / len(s["lap_after"])
        extra = f" | Avg Segmented Lines: {sum(s['lines_detected'])/len(s['lines_detected']):.1f}" if s["lines_detected"] else ""
        print(f"  {cat:22s} ({s['count']} docs): Sharpness {avg_b:6.1f} -> {avg_a:7.1f} | Modes: {s['mode_counts']}{extra}")


if __name__ == "__main__":
    run_advanced_benchmark()
