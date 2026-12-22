"""Extraction schema CRUD, Natural Language schema generation, and Auto-Discovery."""

import json
import re
from pathlib import Path
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_workspace_access
from app.core.database import get_db
from app.extraction.pipeline import inspect_and_extract_pages
from app.local_ai.ollama_client import generate_schema_from_prompt
from app.models import Document, ExtractionSchema, SchemaField, User
from app.schemas.common import AutoDiscoverSchemaRequest, NaturalLanguageSchemaRequest, SchemaCreate

router = APIRouter(prefix="/workspaces/{workspace_id}/schemas", tags=["Schemas"])


def _serialize_schema(schema: ExtractionSchema) -> dict:
    return {
        "id": schema.id,
        "workspace_id": schema.workspace_id,
        "name": schema.name,
        "description": schema.description,
        "extraction_mode": schema.extraction_mode,
        "natural_language_prompt": schema.natural_language_prompt,
        "record_cardinality": schema.record_cardinality,
        "merge_key_field": schema.merge_key_field,
        "created_at": schema.created_at,
        "fields": [
            {
                "id": f.id,
                "name": f.name,
                "key": f.key,
                "description": f.description,
                "data_type": f.data_type,
                "is_required": f.is_required,
                "alternative_labels": json.loads(f.alternative_labels or "[]"),
                "validation_rules": json.loads(f.validation_rules or "{}"),
                "default_value": f.default_value,
                "extraction_instructions": f.extraction_instructions,
                "allow_multiple": f.allow_multiple,
                "order_index": f.order_index,
                "sheet_name": f.sheet_name,
            }
            for f in schema.fields
        ],
    }


@router.get("")
def list_schemas(
    workspace_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    schemas = db.query(ExtractionSchema).filter(ExtractionSchema.workspace_id == ws.id).order_by(ExtractionSchema.created_at.desc()).all()
    return {"schemas": [_serialize_schema(s) for s in schemas]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_schema(
    workspace_id: str,
    payload: SchemaCreate,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    schema = ExtractionSchema(
        workspace_id=ws.id,
        name=payload.name.strip(),
        description=payload.description,
        extraction_mode=payload.extraction_mode,
        natural_language_prompt=payload.natural_language_prompt,
        record_cardinality=payload.record_cardinality,
        merge_key_field=payload.merge_key_field,
        created_by_id=user.id,
    )
    db.add(schema)
    db.flush()

    used_keys = set()
    for idx, f in enumerate(payload.fields):
        raw_key = f.key or re.sub(r"[^a-z0-9]+", "_", f.name.lower()).strip("_") or f"field_{idx}"
        key = raw_key
        suffix = 1
        while key in used_keys:
            suffix += 1
            key = f"{raw_key}_{suffix}"
        used_keys.add(key)

        db.add(
            SchemaField(
                schema_id=schema.id,
                name=f.name.strip(),
                key=key,
                description=f.description,
                data_type=f.data_type,
                is_required=f.is_required,
                alternative_labels=json.dumps(f.alternative_labels),
                validation_rules=json.dumps(f.validation_rules),
                default_value=f.default_value,
                extraction_instructions=f.extraction_instructions,
                allow_multiple=f.allow_multiple,
                order_index=f.order_index if f.order_index else idx,
                sheet_name=f.sheet_name or "Main",
            )
        )
    db.commit()
    db.refresh(schema)
    return {"schema": _serialize_schema(schema)}


@router.post("/from-nl")
def schema_from_natural_language(
    workspace_id: str,
    payload: NaturalLanguageSchemaRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    sample_text = ""
    if payload.sample_document_ids:
        doc = db.query(Document).filter(Document.id == payload.sample_document_ids[0], Document.workspace_id == ws.id).first()
        if doc and Path(doc.storage_path).exists():
            insp = inspect_and_extract_pages(Path(doc.storage_path), doc.file_extension, doc.id, ws.id, processing_mode="fast")
            sample_text = insp.get("combined_text", "")[:2000]

    result = generate_schema_from_prompt(payload.prompt, sample_text=sample_text)
    return result


@router.post("/auto-discover")
def auto_discover_schema(
    workspace_id: str,
    payload: AutoDiscoverSchemaRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    docs = (
        db.query(Document)
        .filter(Document.workspace_id == ws.id, Document.id.in_(payload.document_ids), Document.status != "deleted")
        .all()
    )
    if not docs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No matching documents found")

    discovered_labels = {}
    detected_category = "general_document"

    for doc in docs[:3]:
        if not Path(doc.storage_path).exists():
            continue
        insp = inspect_and_extract_pages(Path(doc.storage_path), doc.file_extension, doc.id, ws.id, processing_mode="balanced")
        detected_category = insp.get("category", "general_document")
        for line in insp.get("combined_text", "").splitlines():
            m = re.match(r"^([A-Za-z][A-Za-z0-9\s./#-]{1,40}?)\s*[:\-]\s*(.+)$", line.strip())
            if m:
                lbl = m.group(1).strip()
                val = m.group(2).strip()
                if len(val) > 0 and len(lbl.split()) <= 5:
                    key = re.sub(r"[^a-z0-9]+", "_", lbl.lower()).strip("_")
                    if key and key not in discovered_labels:
                        dtype = "text"
                        if "@" in val:
                            dtype = "email"
                        elif re.match(r"^-?\d+$", val.replace(",", "")):
                            dtype = "integer"
                        elif re.match(r"^(?:[$€£₹]|USD|INR)\s*-?\d", val):
                            dtype = "currency"
                        elif "%" in val:
                            dtype = "percentage"
                        discovered_labels[key] = {
                            "name": lbl.title(),
                            "key": key,
                            "data_type": dtype,
                            "is_required": False,
                            "alternative_labels": [],
                            "sample_value": val[:80],
                            "order_index": len(discovered_labels),
                            "sheet_name": "Main",
                        }

    return {
        "detected_category": detected_category,
        "fields": list(discovered_labels.values())[:25],
    }
