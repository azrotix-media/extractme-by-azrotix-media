"""Export engine for XLSX, CSV, JSON, and TSV with formula-injection protection."""

import csv
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_spreadsheet_cell(value: Any) -> Any:
    """Protect against spreadsheet formula injection in untrusted extracted text."""
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return value
    s = str(value)
    if s.startswith(FORMULA_PREFIXES):
        return f"'{s}"
    return s


def _coerce_excel_value(val: Optional[str], data_type: str) -> Any:
    if val is None or str(val).strip() == "":
        return None
    s = str(val).strip()
    if data_type == "integer":
        try:
            return int(re.sub(r"[^\d\-]", "", s))
        except ValueError:
            return sanitize_spreadsheet_cell(s)
    if data_type in {"decimal", "currency"}:
        try:
            return float(re.sub(r"[^\d.\-]", "", s))
        except ValueError:
            return sanitize_spreadsheet_cell(s)
    return sanitize_spreadsheet_cell(s)


def generate_export_file(
    output_path: Path,
    fmt: str,
    sheets_data: Dict[str, List[Dict[str, Any]]],
    schema_fields: List[Dict[str, Any]],
    options: Dict[str, Any],
    validation_issues: Optional[List[Dict[str, Any]]] = None,
) -> int:
    """Generate XLSX, CSV, JSON, or TSV file and return total exported row count."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    field_types = {f["key"]: f.get("data_type", "text") for f in schema_fields}

    if fmt == "json":
        payload = {"sheets": sheets_data, "validation_issues": validation_issues or []}
        output_path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")
        return sum(len(rows) for rows in sheets_data.values())

    # Flatten primary sheet for CSV / TSV
    if fmt in {"csv", "tsv"}:
        delimiter = "\t" if fmt == "tsv" else ","
        first_sheet = next(iter(sheets_data.values()), [])
        if not first_sheet:
            output_path.write_text("", encoding="utf-8")
            return 0
        headers = list(first_sheet[0].keys())
        with open(output_path, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=headers, delimiter=delimiter)
            writer.writeheader()
            for row in first_sheet:
                writer.writerow({k: sanitize_spreadsheet_cell(v) for k, v in row.items()})
        return len(first_sheet)

    # XLSX using OpenPyXL
    wb = Workbook()
    # Remove default empty sheet once we add real ones
    default_ws = wb.active
    header_fill = PatternFill(start_color="166534", end_color="166534", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")

    total_rows = 0
    for idx, (sheet_name, rows) in enumerate(sheets_data.items()):
        ws = default_ws if idx == 0 else wb.create_sheet(title=sheet_name[:31])
        ws.title = sheet_name[:31]
        if not rows:
            ws.append(["No records"])
            continue

        headers = list(rows[0].keys())
        ws.append(headers)
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal="left", vertical="center")

        for r in rows:
            total_rows += 1
            row_cells = []
            for h in headers:
                dtype = field_types.get(h, "text")
                row_cells.append(_coerce_excel_value(r.get(h), dtype))
            ws.append(row_cells)

        ws.freeze_panes = "A2"
        ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{len(rows) + 1}"

        # Auto-fit column widths
        for col_idx, h in enumerate(headers, start=1):
            max_len = max([len(str(h))] + [len(str(r.get(h) or "")) for r in rows[:200]])
            ws.column_dimensions[get_column_letter(col_idx)].width = min(max(max_len + 4, 12), 48)

    if validation_issues:
        v_ws = wb.create_sheet(title="Validation Report")
        v_headers = ["record_id", "field_key", "severity", "issue_code", "message"]
        v_ws.append(v_headers)
        for col_idx in range(1, len(v_headers) + 1):
            c = v_ws.cell(row=1, column=col_idx)
            c.fill = header_fill
            c.font = header_font
        for iss in validation_issues:
            v_ws.append([sanitize_spreadsheet_cell(iss.get(k)) for k in v_headers])
        v_ws.freeze_panes = "A2"

    wb.save(str(output_path))
    return total_rows
