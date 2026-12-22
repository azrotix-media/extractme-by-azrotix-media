"""250-document Hindi & Mixed Hindi-English benchmark suite for ExtractMe."""

import time
import psutil
from app.extraction.discovery import discover_fields_inventory
from app.extraction.multilingual import detect_script_language, normalize_devanagari_numerals
from app.extraction.pipeline import extract_document_records


def run_hindi_benchmark():
    proc = psutil.Process()
    t0 = time.monotonic()

    docs = []
    # 1. 50 Printed Hindi documents
    for i in range(50):
        docs.append({
            "id": f"hi-printed-{i}",
            "filename": f"hindi_printed_{i:02d}.txt",
            "category_group": "printed_hindi",
            "text": (
                f"आवेदन पत्र\n"
                f"नाम: राहुल कुमार {i}\n"
                f"पिता का नाम: सुरेश कुमार\n"
                f"पंजीकरण संख्या: REG-2026-{i:03d}\n"
                f"जिला: जयपुर\n"
                f"प्राप्त अंक: {420 + (i % 70)}\n"
            ),
            "expected_name": f"राहुल कुमार {i}",
            "expected_reg": f"REG-2026-{i:03d}",
        })

    # 2. 50 Simulated Handwritten Hindi-style documents
    for i in range(50):
        docs.append({
            "id": f"hi-hw-{i}",
            "filename": f"hindi_hw_{i:02d}.txt",
            "category_group": "simulated_handwritten_hindi",
            "text": (
                f"नाम: प्रिया शर्मा {i}\n"
                f"पता: मालवीय नगर, दिल्ली\n"
                f"मोबाइल: 98200{10000+i}\n"
            ),
            "expected_name": f"प्रिया शर्मा {i}",
            "expected_reg": "",
        })

    # 3. 50 Mixed Hindi-English documents
    for i in range(50):
        docs.append({
            "id": f"hi-mix-{i}",
            "filename": f"hindi_mixed_{i:02d}.txt",
            "category_group": "mixed_hindi_english",
            "text": (
                f"STATEMENT OF MARKS / अंकपत्र\n"
                f"Student Name: अमित वर्मा {i}\n"
                f"पंजीकरण संख्या: ENR-2026-{i:03d}\n"
                f"Total Marks: 500\n"
                f"प्राप्त अंक: {400 + i}\n"
            ),
            "expected_name": f"अमित वर्मा {i}",
            "expected_reg": f"ENR-2026-{i:03d}",
        })

    # 4 & 5. 50 Blurry Hindi + 50 Low-Quality Scanned Hindi documents (text representation + Devanagari numerals)
    for group in ("blurry_hindi", "low_quality_hindi"):
        for i in range(50):
            docs.append({
                "id": f"{group}-{i}",
                "filename": f"{group}_{i:02d}.txt",
                "category_group": group,
                "text": (
                    f"नाम: सुनील यादव {i}\n"
                    f"पंजीकरण संख्या: HI-{i:04d}\n"
                    f"कुल राशि: ₹१५००\n"
                ),
                "expected_name": f"सुनील यादव {i}",
                "expected_reg": f"HI-{i:04d}",
            })

    assert len(docs) == 250

    # Test script detection
    assert detect_script_language(docs[0]["text"]) == "hin"
    assert detect_script_language(docs[100]["text"]) == "eng+hin"
    assert normalize_devanagari_numerals("₹१५००") == "₹1500"

    # Cross-language extraction: English query ("Name", "Registration Number") against all 250 Hindi/Mixed docs!
    en_schema = [
        {"name": "Name", "key": "name", "data_type": "text", "alternative_labels": []},
        {"name": "Registration Number", "key": "reg", "data_type": "identifier", "alternative_labels": []},
    ]

    exact_name = 0
    exact_reg = 0
    reg_total = 0

    for d in docs:
        insp = {
            "pages": [{"page_number": 1, "text": d["text"], "mean_confidence": 96.0, "words": [], "tables": []}],
            "combined_text": d["text"],
            "tables": [],
        }
        recs = extract_document_records(insp, en_schema, processing_mode="fast")
        vals = recs[0]["values"]
        if vals["name"]["value"] == d["expected_name"]:
            exact_name += 1
        if d["expected_reg"]:
            reg_total += 1
            if vals["reg"]["value"] == d["expected_reg"]:
                exact_reg += 1

    # Field discovery across all 250 Hindi & mixed docs
    disc = discover_fields_inventory(docs, exhaustive=True)
    disc_keys = {f["key"] for f in disc["fields"]}

    elapsed = time.monotonic() - t0
    mem_mb = round(proc.memory_info().rss / (1024 * 1024), 1)

    print(f"250-Doc Hindi & Mixed Benchmark completed in {elapsed:.2f}s | RSS Memory: {mem_mb} MB")
    print(f"Cross-Language Name Extraction (EN query -> HI/Mixed docs): {exact_name}/250 ({exact_name/250*100:.2f}%)")
    print(f"Cross-Language RegNo Extraction (EN query -> HI/Mixed docs): {exact_reg}/{reg_total} ({exact_reg/reg_total*100:.2f}%)")
    print(f"Discovered Clean Multilingual Fields: {len(disc['fields'])} | Sample keys: {sorted(list(disc_keys))[:8]}")

    assert exact_name == 250, f"Expected 250/250 cross-lang names, got {exact_name}"
    assert exact_reg == reg_total, f"Expected {reg_total}/{reg_total} cross-lang reg nos, got {exact_reg}"


if __name__ == "__main__":
    run_hindi_benchmark()
