"""Unit tests for ExtractMe extraction pipeline, AST formula evaluator, and export security."""

from pathlib import Path
from app.extraction.pipeline import inspect_and_extract_pages, extract_document_records
from app.validation.cleaner import safe_eval_formula, clean_cell_value
from app.exports.exporter import sanitize_spreadsheet_cell, generate_export_file
from app.services.upload import detect_file_type_by_magic, sanitize_filename


def test_magic_byte_validation():
    ok, mime = detect_file_type_by_magic(b"%PDF-1.7\n", ".pdf")
    assert ok and mime == "application/pdf"
    bad, _ = detect_file_type_by_magic(b"NOT_A_PDF", ".pdf")
    assert not bad
    assert sanitize_filename("../../etc/passwd") == "passwd"


def test_safe_ast_formula_and_cleaning():
    assert safe_eval_formula("obtained / total * 100", {"obtained": "438", "total": "500"}) == 87.6
    assert safe_eval_formula("__import__('os').system('id')", {}) is None
    assert clean_cell_value("  john   doe ", "standardize_names", {}) == "John Doe"
    assert clean_cell_value("Nov 14, 2026", "normalize_dates", {}) == "2026-11-14"


def test_formula_injection_sanitizer_and_xlsx_export(tmp_path: Path):
    assert sanitize_spreadsheet_cell("=CMD|' /C calc'!A0") == "'=CMD|' /C calc'!A0"
    assert sanitize_spreadsheet_cell("+1+1") == "'+1+1"
    out = tmp_path / "out.xlsx"
    rows = generate_export_file(
        output_path=out,
        fmt="xlsx",
        sheets_data={"Main": [{"vendor_name": "=HYPERLINK()", "total_amount": "1416.00"}]},
        schema_fields=[{"key": "vendor_name", "name": "Vendor Name", "data_type": "text"}],
        options={},
    )
    assert rows == 1
    assert out.exists() and out.read_bytes().startswith(b"PK")


def test_synthetic_pdf_and_docx_extraction():
    samples_dir = Path(__file__).resolve().parents[2] / "sample_documents"
    inv_pdf = samples_dir / "invoice_digital_01.pdf"
    insp = inspect_and_extract_pages(inv_pdf, "pdf", "unit-doc-1", "unit-ws", processing_mode="fast")
    assert insp["page_count"] == 1
    assert insp["category"] == "invoice"

    fields = [
        {"name": "Vendor Name", "key": "vendor_name", "data_type": "text", "alternative_labels": []},
        {"name": "Invoice Number", "key": "invoice_number", "data_type": "identifier", "alternative_labels": []},
        {"name": "Total Amount", "key": "total_amount", "data_type": "currency", "alternative_labels": []},
    ]
    recs = extract_document_records(insp, fields, processing_mode="fast")
    assert len(recs) == 1
    vals = recs[0]["values"]
    assert vals["vendor_name"]["value"] == "Northwind Industrial Supply"
    assert vals["invoice_number"]["value"] == "INV-2026-041"
    assert vals["total_amount"]["value"] == "$1,416.00"
