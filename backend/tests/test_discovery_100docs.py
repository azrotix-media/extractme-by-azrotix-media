"""Tests for dynamic field discovery, semantic normalization, and 100-document mixed dataset."""

from pathlib import Path
from app.extraction.discovery import are_labels_equivalent, discover_fields_inventory
from app.extraction.pipeline import inspect_and_extract_pages


def _build_100_synthetic_docs():
    docs = []
    # 25 Invoices with varying labels
    for i in range(25):
        lbl_inv = "Invoice No." if i % 2 == 0 else "Invoice Number"
        lbl_ven = "Vendor Name" if i % 2 == 0 else "Supplier"
        docs.append({
            "id": f"inv-{i}",
            "filename": f"invoices/inv_{i}.txt",
            "text": f"TAX INVOICE\n{lbl_ven}: Vendor Corp {i}\n{lbl_inv}: INV-{1000+i}\nTotal Amount: ${100+i}.00\n",
            "mean_confidence": 99.0,
        })
    # 25 Marksheets with equivalent registration labels AND conflicting Total vs Obtained marks
    for i in range(25):
        reg_lbl = "Reg. No." if i % 2 == 0 else "Enrolment No."
        docs.append({
            "id": f"mark-{i}",
            "filename": f"academic/mark_{i}.txt",
            "text": f"STATEMENT OF MARKS\nStudent Name: Student {i}\n{reg_lbl}: REG-2026-{i}\nTotal Marks: 500\nObtained Marks: {400+i}\n",
            "mean_confidence": 99.0,
        })
    # 25 Resumes
    for i in range(25):
        phone_lbl = "Mobile" if i % 2 == 0 else "Phone Number"
        docs.append({
            "id": f"res-{i}",
            "filename": f"resumes/res_{i}.txt",
            "text": f"RESUME\nCandidate Name: Person {i}\nEmail: person{i}@example.org\n{phone_lbl}: +91-98000-{10000+i}\n",
            "mean_confidence": 99.0,
        })
    # 25 Unknown layout / Certificates / Repeated tables
    for i in range(25):
        docs.append({
            "id": f"unk-{i}",
            "filename": f"inspections/insp_{i}.txt",
            "text": f"FACILITY AUDIT\nFacility ID: FAC-{i}\nInspection Score: {80 + (i % 20)}%\nItem | Qty | Unit Price\n",
            "mean_confidence": 95.0,
        })
    return docs


def test_semantic_normalization_and_conflict_guard():
    assert are_labels_equivalent("Reg. No.", "Registration Number")
    assert are_labels_equivalent("Invoice No.", "Invoice Number")
    assert are_labels_equivalent("Student Name", "Candidate Name")
    # Must NEVER merge conflicting meanings
    assert not are_labels_equivalent("Total Marks", "Obtained Marks")
    assert not are_labels_equivalent("Issue Date", "Due Date")
    assert not are_labels_equivalent("Subtotal", "Total Amount")


def test_100_document_mixed_discovery_exhaustive_and_sampled():
    docs = _build_100_synthetic_docs()
    assert len(docs) == 100

    # Exhaustive discovery across all 100 mixed documents
    res = discover_fields_inventory(docs, exhaustive=True)
    assert res["total_analyzed"] == 100
    assert res["is_estimated"] is False

    keys = {f["key"]: f for f in res["fields"]}
    # Verify Total Marks and Obtained Marks remained separate
    assert "total_marks" in keys
    assert "obtained_marks" in keys
    # Verify unknown layout & table headers were discovered dynamically
    assert "facility_id" in keys
    assert "inspection_score" in keys
    assert "qty" in keys

    # Verify sampled discovery marks coverage as estimated
    sampled = discover_fields_inventory(docs, exhaustive=False, sample_limit=15)
    assert sampled["total_analyzed"] == 15
    assert sampled["is_estimated"] is True


def test_discovery_changes_with_document_type():
    # Unknown custom document with zero predefined schema
    doc_a = [{"id": "a", "filename": "custom_a.txt", "text": "Vessel Name: MV Aurora\nCargo Tonnage: 12400\n", "mean_confidence": 99.0}]
    res_a = discover_fields_inventory(doc_a)
    keys_a = {f["key"] for f in res_a["fields"]}
    assert "vessel_name" in keys_a and "cargo_tonnage" in keys_a

    # Existing synthetic scanned rotated PNG invoice
    samples_dir = Path(__file__).resolve().parents[2] / "sample_documents"
    insp = inspect_and_extract_pages(samples_dir / "scanned_invoice_rotated.png", "png", "scan-1", "ws-1", processing_mode="fast")
    assert insp["page_count"] == 1
