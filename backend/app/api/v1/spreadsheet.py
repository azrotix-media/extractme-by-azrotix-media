"""Editable spreadsheet workspace, data cleaning, validation, undo/revisions, and exports."""

import json
import re
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_workspace_access
from app.core.config import settings
from app.core.database import get_db
from app.exports.exporter import generate_export_file
from app.models import (
    Document,
    ExportHistory,
    ExtractedRecord,
    ExtractedValue,
    ExtractionBatch,
    ExtractionSchema,
    SchemaField,
    SourceEvidence,
    SpreadsheetRevision,
    User,
    ValidationIssue,
)
from app.schemas.common import BulkCleanRequest, CellEditRequest, ExportRequest, SchemaFieldIn
from app.services.audit import log_audit
from app.validation.cleaner import clean_cell_value, safe_eval_formula, validate_record_values

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["Spreadsheet & Export"])


def _get_batch_or_404(workspace_id: str, batch_id: str, db: Session) -> ExtractionBatch:
    batch = db.query(ExtractionBatch).filter(ExtractionBatch.id == batch_id, ExtractionBatch.workspace_id == workspace_id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found")
    return batch


@router.get("/batches/{batch_id}/grid")
def get_spreadsheet_grid(
    workspace_id: str,
    batch_id: str,
    request: Request,
    sheet_name: str = Query(default="Main"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    batch = _get_batch_or_404(ws.id, batch_id, db)

    schema = db.query(ExtractionSchema).filter(ExtractionSchema.id == batch.schema_id).first()
    schema_fields = (
        db.query(SchemaField)
        .filter(SchemaField.schema_id == schema.id)
        .order_by(SchemaField.order_index.asc())
        .all()
        if schema
        else []
    )

    all_records = (
        db.query(ExtractedRecord)
        .filter(ExtractedRecord.batch_id == batch.id)
        .order_by(ExtractedRecord.row_index.asc(), ExtractedRecord.created_at.asc())
        .all()
    )
    available_sheets = sorted(list({r.sheet_name for r in all_records} | {"Main"}))
    records = [r for r in all_records if r.sheet_name == sheet_name]

    doc_ids = {r.document_id for r in records if r.document_id}
    docs_map = {
        d.id: d.original_filename
        for d in db.query(Document).filter(Document.id.in_(doc_ids)).all()
    } if doc_ids else {}

    rows = []
    discovered_keys = []
    for r in records:
        vals = db.query(ExtractedValue).filter(ExtractedValue.record_id == r.id).all()
        cells: Dict[str, Any] = {}
        flat: Dict[str, Any] = {
            "_record_id": r.id,
            "_document_id": r.document_id,
            "_source_filename": docs_map.get(r.document_id, ""),
            "_review_status": r.review_status,
            "_overall_confidence": r.overall_confidence,
        }
        for v in vals:
            if v.field_key not in discovered_keys:
                discovered_keys.append(v.field_key)
            display_val = v.edited_value if v.is_edited else v.extracted_value
            ev = db.query(SourceEvidence).filter(SourceEvidence.extracted_value_id == v.id).first()
            flat[v.field_key] = display_val
            cells[v.field_key] = {
                "value": display_val,
                "extracted_value": v.extracted_value,
                "edited_value": v.edited_value,
                "is_edited": v.is_edited,
                "confidence": v.confidence,
                "review_status": v.review_status,
                "method": v.extraction_method,
                "evidence": {
                    "document_id": ev.document_id if ev else r.document_id,
                    "page_number": ev.page_number if ev else 1,
                    "raw_source_text": ev.raw_source_text if ev else None,
                    "bbox": (
                        {"x": ev.bbox_x, "y": ev.bbox_y, "w": ev.bbox_w, "h": ev.bbox_h}
                        if ev and ev.bbox_x is not None
                        else None
                    ),
                },
            }
        flat["_cells"] = cells
        rows.append(flat)

    if sheet_name == "Main":
        columns = [
            {
                "key": f.key,
                "name": f.name,
                "data_type": f.data_type,
                "is_required": f.is_required,
            }
            for f in schema_fields
            if (f.sheet_name or "Main") == "Main"
        ]
        # Append any dynamically added/discovered keys
        col_keys = {c["key"] for c in columns}
        for k in discovered_keys:
            if k not in col_keys:
                columns.append({"key": k, "name": k.replace("_", " ").title(), "data_type": "text", "is_required": False})
    else:
        columns = [{"key": k, "name": k.replace("_", " ").title(), "data_type": "text", "is_required": False} for k in discovered_keys]

    issues = db.query(ValidationIssue).filter(ValidationIssue.batch_id == batch.id, ValidationIssue.is_resolved == False).all()

    return {
        "batch": {
            "id": batch.id,
            "name": batch.name,
            "status": batch.status,
            "total_documents": batch.total_documents,
            "completed_documents": batch.completed_documents,
            "failed_documents": batch.failed_documents,
        },
        "sheet_name": sheet_name,
        "available_sheets": available_sheets,
        "columns": columns,
        "rows": rows,
        "validation_issues": [
            {
                "id": i.id,
                "record_id": i.record_id,
                "field_key": i.field_key,
                "severity": i.severity,
                "issue_code": i.issue_code,
                "message": i.message,
            }
            for i in issues
        ],
    }


@router.patch("/batches/{batch_id}/cells")
def edit_cell(
    workspace_id: str,
    batch_id: str,
    payload: CellEditRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "reviewer", request)
    batch = _get_batch_or_404(ws.id, batch_id, db)

    rec = db.query(ExtractedRecord).filter(ExtractedRecord.id == payload.record_id, ExtractedRecord.batch_id == batch.id).first()
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found")

    val = (
        db.query(ExtractedValue)
        .filter(ExtractedValue.record_id == rec.id, ExtractedValue.field_key == payload.field_key)
        .first()
    )
    old_val = None
    if not val:
        val = ExtractedValue(
            record_id=rec.id,
            field_key=payload.field_key,
            extracted_value=None,
            edited_value=payload.new_value,
            is_edited=True,
            extraction_method="manual",
            confidence=100.0 if payload.new_value else None,
            review_status=payload.review_status or ("approved" if payload.new_value else "missing"),
            edited_by_id=user.id,
        )
        db.add(val)
    else:
        old_val = val.edited_value if val.is_edited else val.extracted_value
        val.edited_value = payload.new_value
        val.is_edited = True
        val.edited_by_id = user.id
        if payload.review_status:
            val.review_status = payload.review_status
        elif payload.new_value is not None:
            val.review_status = "approved"

    db.add(
        SpreadsheetRevision(
            batch_id=batch.id,
            user_id=user.id,
            action_type="cell_edit",
            summary=f"Edited {payload.field_key}",
            diff_json=json.dumps([
                {"record_id": rec.id, "field_key": payload.field_key, "old": old_val, "new": payload.new_value}
            ]),
        )
    )
    db.commit()
    return {"ok": True}


@router.post("/batches/{batch_id}/rows", status_code=status.HTTP_201_CREATED)
def add_row(
    workspace_id: str,
    batch_id: str,
    request: Request,
    sheet_name: str = Query(default="Main"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    batch = _get_batch_or_404(ws.id, batch_id, db)
    max_idx = db.query(ExtractedRecord).filter(ExtractedRecord.batch_id == batch.id).count()
    rec = ExtractedRecord(
        workspace_id=ws.id,
        batch_id=batch.id,
        document_id=None,
        sheet_name=sheet_name,
        row_index=max_idx,
        review_status="pending",
        overall_confidence=100.0,
    )
    db.add(rec)
    db.commit()
    return {"record_id": rec.id}


@router.delete("/batches/{batch_id}/rows/{record_id}")
def delete_row(
    workspace_id: str,
    batch_id: str,
    record_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    batch = _get_batch_or_404(ws.id, batch_id, db)
    rec = db.query(ExtractedRecord).filter(ExtractedRecord.id == record_id, ExtractedRecord.batch_id == batch.id).first()
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Row not found")
    db.delete(rec)
    db.commit()
    return {"ok": True}


@router.post("/batches/{batch_id}/columns", status_code=status.HTTP_201_CREATED)
def add_column(
    workspace_id: str,
    batch_id: str,
    payload: SchemaFieldIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    batch = _get_batch_or_404(ws.id, batch_id, db)
    if not batch.schema_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Batch has no linked schema")
    key = payload.key or re.sub(r"[^a-z0-9]+", "_", payload.name.lower()).strip("_")
    count = db.query(SchemaField).filter(SchemaField.schema_id == batch.schema_id).count()
    field = SchemaField(
        schema_id=batch.schema_id,
        name=payload.name.strip(),
        key=key,
        data_type=payload.data_type,
        is_required=payload.is_required,
        order_index=count,
        sheet_name=payload.sheet_name or "Main",
    )
    db.add(field)
    db.commit()
    return {"key": key, "name": field.name}


@router.post("/batches/{batch_id}/records/{record_id}/approve")
def approve_record(
    workspace_id: str,
    batch_id: str,
    record_id: str,
    request: Request,
    status_value: str = Query(default="approved", pattern="^(approved|needs_review|rejected|pending)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "reviewer", request)
    batch = _get_batch_or_404(ws.id, batch_id, db)
    rec = db.query(ExtractedRecord).filter(ExtractedRecord.id == record_id, ExtractedRecord.batch_id == batch.id).first()
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Record not found")
    rec.review_status = status_value
    db.query(ExtractedValue).filter(ExtractedValue.record_id == rec.id).update({"review_status": status_value})
    db.commit()
    return {"ok": True, "review_status": status_value}


@router.post("/batches/{batch_id}/clean")
def clean_or_calculate(
    workspace_id: str,
    batch_id: str,
    payload: BulkCleanRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    batch = _get_batch_or_404(ws.id, batch_id, db)
    records = db.query(ExtractedRecord).filter(ExtractedRecord.batch_id == batch.id, ExtractedRecord.sheet_name == "Main").all()

    changes = []

    if payload.operation == "remove_empty_rows":
        empty_ids = []
        for r in records:
            vals = db.query(ExtractedValue).filter(ExtractedValue.record_id == r.id).all()
            if all((v.edited_value if v.is_edited else v.extracted_value) in (None, "") for v in vals):
                empty_ids.append(r.id)
        if not payload.preview_only and empty_ids:
            db.query(ExtractedRecord).filter(ExtractedRecord.id.in_(empty_ids)).delete(synchronize_session=False)
            db.commit()
        return {"preview_only": payload.preview_only, "affected_rows": len(empty_ids), "changes": [{"record_id": rid, "action": "delete_empty_row"} for rid in empty_ids[:50]]}

    if payload.operation == "remove_duplicates":
        seen = set()
        dup_ids = []
        for r in records:
            vals = db.query(ExtractedValue).filter(ExtractedValue.record_id == r.id).all()
            sig_items = sorted(
                (v.field_key, (v.edited_value if v.is_edited else v.extracted_value) or "")
                for v in vals
                if not payload.field_keys or v.field_key in payload.field_keys
            )
            sig = tuple(sig_items)
            if sig in seen:
                dup_ids.append(r.id)
            else:
                seen.add(sig)
        if not payload.preview_only and dup_ids:
            db.query(ExtractedRecord).filter(ExtractedRecord.id.in_(dup_ids)).delete(synchronize_session=False)
            db.commit()
        return {"preview_only": payload.preview_only, "affected_rows": len(dup_ids), "changes": [{"record_id": rid, "action": "delete_duplicate_row"} for rid in dup_ids[:50]]}

    if payload.operation == "calculated_column":
        target_key = payload.params.get("target_key", "calculated_value")
        target_name = payload.params.get("target_name", target_key.replace("_", " ").title())
        expression = payload.params.get("expression", "")
        if not expression:
            raise HTTPException(status_code=400, detail="Missing formula expression")

        if not payload.preview_only and batch.schema_id:
            exists = db.query(SchemaField).filter(SchemaField.schema_id == batch.schema_id, SchemaField.key == target_key).first()
            if not exists:
                cnt = db.query(SchemaField).filter(SchemaField.schema_id == batch.schema_id).count()
                db.add(SchemaField(schema_id=batch.schema_id, name=target_name, key=target_key, data_type="decimal", order_index=cnt))
                db.flush()

        for r in records:
            vals = db.query(ExtractedValue).filter(ExtractedValue.record_id == r.id).all()
            row_map = {v.field_key: (v.edited_value if v.is_edited else v.extracted_value) for v in vals}
            result = safe_eval_formula(expression, row_map)
            if result is not None:
                res_str = str(result)
                changes.append({"record_id": r.id, "field_key": target_key, "old": row_map.get(target_key), "new": res_str})
                if not payload.preview_only:
                    existing_v = next((v for v in vals if v.field_key == target_key), None)
                    if existing_v:
                        existing_v.edited_value = res_str
                        existing_v.is_edited = True
                    else:
                        db.add(
                            ExtractedValue(
                                record_id=r.id,
                                field_key=target_key,
                                extracted_value=res_str,
                                extraction_method="calculated",
                                confidence=100.0,
                                review_status="verified",
                            )
                        )
        if not payload.preview_only and changes:
            db.add(SpreadsheetRevision(batch_id=batch.id, user_id=user.id, action_type="calculate", summary=f"Calculated {target_key}", diff_json=json.dumps(changes)))
            db.commit()
        return {"preview_only": payload.preview_only, "affected_cells": len(changes), "changes": changes[:50]}

    # Cell-level transformations
    for r in records:
        vals = db.query(ExtractedValue).filter(ExtractedValue.record_id == r.id).all()
        for v in vals:
            if payload.field_keys and v.field_key not in payload.field_keys:
                continue
            current = v.edited_value if v.is_edited else v.extracted_value
            updated = clean_cell_value(current, payload.operation, payload.params)
            if updated != current:
                changes.append({"record_id": r.id, "field_key": v.field_key, "old": current, "new": updated})
                if not payload.preview_only:
                    v.edited_value = updated
                    v.is_edited = True
                    v.edited_by_id = user.id

    if not payload.preview_only and changes:
        db.add(
            SpreadsheetRevision(
                batch_id=batch.id,
                user_id=user.id,
                action_type="bulk_clean",
                summary=f"Applied {payload.operation} ({len(changes)} cells)",
                diff_json=json.dumps(changes),
            )
        )
        db.commit()

    return {"preview_only": payload.preview_only, "affected_cells": len(changes), "changes": changes[:50]}


@router.post("/batches/{batch_id}/undo")
def undo_last_revision(
    workspace_id: str,
    batch_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    batch = _get_batch_or_404(ws.id, batch_id, db)
    rev = (
        db.query(SpreadsheetRevision)
        .filter(SpreadsheetRevision.batch_id == batch.id)
        .order_by(SpreadsheetRevision.created_at.desc())
        .first()
    )
    if not rev:
        return {"undone": False, "message": "Nothing to undo"}

    diffs = json.loads(rev.diff_json or "[]")
    for d in diffs:
        val = (
            db.query(ExtractedValue)
            .filter(ExtractedValue.record_id == d["record_id"], ExtractedValue.field_key == d["field_key"])
            .first()
        )
        if val:
            val.edited_value = d.get("old")
            val.is_edited = d.get("old") != val.extracted_value

    summary = rev.summary
    db.delete(rev)
    db.commit()
    return {"undone": True, "summary": summary}


@router.post("/batches/{batch_id}/export")
def export_batch(
    workspace_id: str,
    batch_id: str,
    payload: ExportRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    batch = _get_batch_or_404(ws.id, batch_id, db)

    schema_fields = (
        db.query(SchemaField)
        .filter(SchemaField.schema_id == batch.schema_id)
        .order_by(SchemaField.order_index.asc())
        .all()
        if batch.schema_id
        else []
    )
    schema_list = [{"key": f.key, "name": f.name, "data_type": f.data_type, "sheet_name": f.sheet_name} for f in schema_fields]

    records = (
        db.query(ExtractedRecord)
        .filter(ExtractedRecord.batch_id == batch.id)
        .order_by(ExtractedRecord.row_index.asc())
        .all()
    )
    doc_ids = {r.document_id for r in records if r.document_id}
    docs_map = {d.id: d.original_filename for d in db.query(Document).filter(Document.id.in_(doc_ids)).all()} if doc_ids else {}

    sheets_data: Dict[str, List[Dict[str, Any]]] = {}
    for r in records:
        if payload.sheet_name and r.sheet_name != payload.sheet_name:
            continue
        vals = db.query(ExtractedValue).filter(ExtractedValue.record_id == r.id).all()
        row_obj: Dict[str, Any] = {}
        if payload.include_source_filename:
            row_obj["source_filename"] = docs_map.get(r.document_id, "")
        for v in vals:
            row_obj[v.field_key] = v.edited_value if v.is_edited else v.extracted_value
            if payload.include_confidence:
                row_obj[f"{v.field_key}_confidence"] = v.confidence
            if payload.include_original_values:
                row_obj[f"{v.field_key}_original"] = v.extracted_value
        if payload.include_review_status:
            row_obj["review_status"] = r.review_status
        sheets_data.setdefault(r.sheet_name or "Main", []).append(row_obj)

    if not sheets_data:
        sheets_data = {"Main": []}

    issues = db.query(ValidationIssue).filter(ValidationIssue.batch_id == batch.id).all()
    issues_list = [
        {
            "record_id": i.record_id,
            "field_key": i.field_key,
            "severity": i.severity,
            "issue_code": i.issue_code,
            "message": i.message,
        }
        for i in issues
    ]

    export_id = str(uuid.uuid4())
    safe_batch = re.sub(r"[^a-zA-Z0-9_-]+", "_", batch.name).strip("_") or "extractme_export"
    filename = f"{safe_batch}.{payload.format}"
    out_path = settings.storage_path / "exports" / ws.id / f"{export_id}_{filename}"

    row_count = generate_export_file(
        output_path=out_path,
        fmt=payload.format,
        sheets_data=sheets_data,
        schema_fields=schema_list,
        options=payload.model_dump(),
        validation_issues=issues_list if issues_list else None,
    )

    exp = ExportHistory(
        id=export_id,
        workspace_id=ws.id,
        batch_id=batch.id,
        user_id=user.id,
        format=payload.format,
        filename=filename,
        file_path=str(out_path),
        row_count=row_count,
        options_json=json.dumps(payload.model_dump()),
    )
    db.add(exp)
    db.commit()
    log_audit(db, action="batch.export", user_id=user.id, workspace_id=ws.id, resource_type="export", resource_id=export_id)

    return {
        "export_id": export_id,
        "filename": filename,
        "format": payload.format,
        "row_count": row_count,
        "download_url": f"/api/v1/workspaces/{ws.id}/exports/{export_id}/download",
    }


@router.get("/exports/{export_id}/download")
def download_export(
    workspace_id: str,
    export_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    exp = db.query(ExportHistory).filter(ExportHistory.id == export_id, ExportHistory.workspace_id == ws.id).first()
    if not exp or not Path(exp.file_path).exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Export file not found")
    return FileResponse(exp.file_path, filename=exp.filename)
