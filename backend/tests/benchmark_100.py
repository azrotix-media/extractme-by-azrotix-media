"""100-document synthetic benchmark against expected_results.csv for ExtractMe."""

import csv
import time
from pathlib import Path
import psutil
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

from app.extraction.discovery import discover_fields_inventory
from app.extraction.pipeline import extract_document_records, inspect_and_extract_pages


BENCH_DIR = Path(__file__).resolve().parents[2] / "sample_documents" / "benchmark_100"
EXPECTED_CSV = Path(__file__).resolve().parents[2] / "sample_documents" / "expected_results.csv"


def generate_benchmark_dataset():
    BENCH_DIR.mkdir(parents=True, exist_ok=True)
    rows = []

    for i in range(100):
        fname = f"doc_{i:03d}.pdf"
        fpath = BENCH_DIR / fname
        c = canvas.Canvas(str(fpath), pagesize=letter)

        if i < 40:
            # Structured PDF Invoices with varying / abbreviated labels and spatial columns
            vendor = f"Northwind Supply {i}"
            inv_no = f"INV-2026-{1000+i}"
            total = f"${250 + i * 5}.00"
            c.drawString(60, 750, "TAX INVOICE")
            c.drawString(60, 720, f"Vendor Name: {vendor}" if i % 2 == 0 else f"Supplier    {vendor}")
            c.drawString(60, 695, f"Invoice Number: {inv_no}" if i % 2 == 0 else f"Inv. No.: {inv_no}")
            if i % 5 == 0:
                # Missing total_amount intentionally
                total_exp = ""
            else:
                c.drawString(60, 670, f"Total Amount: {total}")
                total_exp = total
            rows.append({"filename": fname, "doc_type": "invoice", "primary_name": vendor, "identifier": inv_no, "metric": total_exp})

        elif i < 75:
            # Academic Marksheets with abbreviations & vertical layout
            student = f"Student Name {i}"
            reg = f"REG-2026-{i:03d}"
            obtained = str(400 + (i % 90))
            c.drawString(60, 750, "STATEMENT OF MARKS")
            c.drawString(60, 720, f"Student Name: {student}" if i % 2 == 0 else f"Candidate Name: {student}")
            c.drawString(60, 695, f"Registration Number: {reg}" if i % 2 == 0 else f"Enrolment No.: {reg}")
            c.drawString(60, 670, "Total Marks: 500")
            if i % 3 == 0:
                # Vertical label above value
                c.drawString(60, 645, "Obtained Marks")
                c.drawString(60, 625, obtained)
            else:
                c.drawString(60, 645, f"Obtained Marks: {obtained}")
            rows.append({"filename": fname, "doc_type": "marksheet", "primary_name": student, "identifier": reg, "metric": obtained})

        else:
            # Unlabeled contextual prose sentences (NER extraction)
            person = f"Rahul Kumar" if i % 2 == 0 else f"Priya Sharma"
            degree = "Bachelor of Technology"
            yr = str(2020 + (i % 7))
            c.drawString(60, 740, f"{person} completed his {degree} in Computer Science in {yr}.")
            rows.append({"filename": fname, "doc_type": "unlabeled_prose", "primary_name": person, "identifier": degree, "metric": yr})

        c.showPage()
        c.save()

    with open(EXPECTED_CSV, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["filename", "doc_type", "primary_name", "identifier", "metric"])
        writer.writeheader()
        writer.writerows(rows)
    return rows


def run_benchmark():
    expected_rows = generate_benchmark_dataset()
    proc = psutil.Process()
    t0 = time.monotonic()

    inspected_docs = []
    exact_matches = 0
    norm_matches = 0
    total_fields = 0
    missing_expected = 0
    missing_detected = 0
    false_extractions = 0

    for row in expected_rows:
        fpath = BENCH_DIR / row["filename"]
        insp = inspect_and_extract_pages(fpath, "pdf", row["filename"], "bench-ws", processing_mode="fast")
        inspected_docs.append({
            "id": row["filename"],
            "filename": row["filename"],
            "text": insp["combined_text"],
            "lines": insp["pages"][0].get("lines", []),
            "mean_confidence": 99.0,
        })

        if row["doc_type"] == "invoice":
            schema = [
                {"name": "Vendor Name", "key": "primary_name", "data_type": "text", "alternative_labels": []},
                {"name": "Invoice Number", "key": "identifier", "data_type": "identifier", "alternative_labels": []},
                {"name": "Total Amount", "key": "metric", "data_type": "currency", "alternative_labels": []},
            ]
        elif row["doc_type"] == "marksheet":
            schema = [
                {"name": "Student Name", "key": "primary_name", "data_type": "text", "alternative_labels": []},
                {"name": "Registration Number", "key": "identifier", "data_type": "identifier", "alternative_labels": []},
                {"name": "Obtained Marks", "key": "metric", "data_type": "integer", "alternative_labels": []},
            ]
        else:
            schema = [
                {"name": "Person Name", "key": "primary_name", "data_type": "text", "alternative_labels": []},
                {"name": "Degree", "key": "identifier", "data_type": "text", "alternative_labels": []},
                {"name": "Completion Year", "key": "metric", "data_type": "integer", "alternative_labels": []},
            ]

        recs = extract_document_records(insp, schema, processing_mode="fast")
        vals = recs[0]["values"]

        for k in ("primary_name", "identifier", "metric"):
            total_fields += 1
            exp_val = row[k]
            got_val = vals[k]["value"] or ""
            if exp_val == "":
                missing_expected += 1
                if got_val == "":
                    missing_detected += 1
                    exact_matches += 1
                    norm_matches += 1
                else:
                    false_extractions += 1
            else:
                if got_val == exp_val:
                    exact_matches += 1
                    norm_matches += 1
                elif got_val.strip().lower() == exp_val.strip().lower():
                    norm_matches += 1

    disc = discover_fields_inventory(inspected_docs[:75], exhaustive=True)
    elapsed = time.monotonic() - t0
    mem_mb = round(proc.memory_info().rss / (1024 * 1024), 1)

    print(f"Benchmark 100 PDFs completed in {elapsed:.2f}s | RSS Memory: {mem_mb} MB")
    print(f"Total Evaluated Fields: {total_fields}")
    print(f"Exact-Match Accuracy: {exact_matches}/{total_fields} ({exact_matches/total_fields*100:.2f}%)")
    print(f"Normalized Accuracy:  {norm_matches}/{total_fields} ({norm_matches/total_fields*100:.2f}%)")
    print(f"Missing Field Detection: {missing_detected}/{missing_expected} | False Extractions: {false_extractions}")
    print(f"Discovered Clean Fields (75 structured docs): {len(disc['fields'])} | Rejected Noise: {len(disc['rejected_candidates'])}")

    assert exact_matches / total_fields >= 0.99, f"Exact match below 99%: {exact_matches/total_fields:.3f}"
    assert false_extractions == 0, f"False extractions detected: {false_extractions}"


if __name__ == "__main__":
    run_benchmark()
