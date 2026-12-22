"""Extraction batch creation, job monitoring, SSE progress, retry, pause, and cancel."""

import asyncio
import json
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_workspace_access
from app.core.database import SessionLocal, get_db
from app.models import Document, ExtractionBatch, ExtractionSchema, ProcessingJob, User
from app.schemas.common import BatchCreateRequest
from app.services.audit import log_audit

router = APIRouter(prefix="/workspaces/{workspace_id}/batches", tags=["Extraction Batches"])


def _serialize_batch(b: ExtractionBatch) -> dict:
    return {
        "id": b.id,
        "workspace_id": b.workspace_id,
        "schema_id": b.schema_id,
        "name": b.name,
        "processing_mode": b.processing_mode,
        "status": b.status,
        "total_documents": b.total_documents,
        "completed_documents": b.completed_documents,
        "failed_documents": b.failed_documents,
        "review_required_documents": b.review_required_documents,
        "is_test_run": b.is_test_run,
        "started_at": b.started_at,
        "completed_at": b.completed_at,
        "created_at": b.created_at,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_batch(
    workspace_id: str,
    payload: BatchCreateRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    schema = db.query(ExtractionSchema).filter(ExtractionSchema.id == payload.schema_id, ExtractionSchema.workspace_id == ws.id).first()
    if not schema:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Extraction schema not found")

    doc_ids = payload.document_ids[:3] if payload.is_test_run else payload.document_ids
    docs = (
        db.query(Document)
        .filter(Document.workspace_id == ws.id, Document.id.in_(doc_ids), Document.status != "deleted")
        .all()
    )
    if not docs:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No valid documents selected")

    batch = ExtractionBatch(
        workspace_id=ws.id,
        schema_id=schema.id,
        name=payload.name.strip(),
        processing_mode=payload.processing_mode,
        status="queued",
        total_documents=len(docs),
        is_test_run=payload.is_test_run,
        created_by_id=user.id,
    )
    db.add(batch)
    db.flush()

    for d in docs:
        db.add(ProcessingJob(batch_id=batch.id, document_id=d.id, status="queued"))
    db.commit()
    db.refresh(batch)

    log_audit(db, action="batch.create", user_id=user.id, workspace_id=ws.id, resource_type="batch", resource_id=batch.id)
    return {"batch": _serialize_batch(batch)}


@router.get("")
def list_batches(
    workspace_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    batches = db.query(ExtractionBatch).filter(ExtractionBatch.workspace_id == ws.id).order_by(ExtractionBatch.created_at.desc()).limit(100).all()
    return {"batches": [_serialize_batch(b) for b in batches]}


@router.get("/{batch_id}")
def get_batch(
    workspace_id: str,
    batch_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    batch = db.query(ExtractionBatch).filter(ExtractionBatch.id == batch_id, ExtractionBatch.workspace_id == ws.id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found")

    jobs = (
        db.query(ProcessingJob, Document.original_filename)
        .join(Document, ProcessingJob.document_id == Document.id)
        .filter(ProcessingJob.batch_id == batch.id)
        .all()
    )
    return {
        "batch": _serialize_batch(batch),
        "jobs": [
            {
                "id": j.id,
                "document_id": j.document_id,
                "filename": fname,
                "status": j.status,
                "checkpoint_stage": j.checkpoint_stage,
                "attempts": j.attempts,
                "error_message": j.error_message,
                "processing_ms": j.processing_ms,
            }
            for j, fname in jobs
        ],
    }


@router.get("/{batch_id}/events")
async def stream_batch_events(
    workspace_id: str,
    batch_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Server-Sent Events stream for real-time batch progress."""
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    batch = db.query(ExtractionBatch).filter(ExtractionBatch.id == batch_id, ExtractionBatch.workspace_id == ws.id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found")

    async def event_generator():
        for _ in range(300):
            if await request.is_disconnected():
                break
            poll_db = SessionLocal()
            try:
                b = poll_db.query(ExtractionBatch).filter(ExtractionBatch.id == batch_id).first()
                if not b:
                    break
                data = _serialize_batch(b)
                yield f"data: {json.dumps(data, default=str)}\n\n"
                if b.status in {"completed", "partially_completed", "failed", "cancelled"}:
                    break
            finally:
                poll_db.close()
            await asyncio.sleep(1.0)

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.post("/{batch_id}/retry")
def retry_failed_jobs(
    workspace_id: str,
    batch_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    batch = db.query(ExtractionBatch).filter(ExtractionBatch.id == batch_id, ExtractionBatch.workspace_id == ws.id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found")

    failed_jobs = db.query(ProcessingJob).filter(ProcessingJob.batch_id == batch.id, ProcessingJob.status == "failed").all()
    for j in failed_jobs:
        j.status = "queued"
        j.attempts = 0
        j.error_message = None
    if failed_jobs:
        batch.status = "queued"
        batch.failed_documents = 0
    db.commit()
    return {"retried_count": len(failed_jobs), "batch": _serialize_batch(batch)}


@router.post("/{batch_id}/cancel")
def cancel_batch(
    workspace_id: str,
    batch_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    batch = db.query(ExtractionBatch).filter(ExtractionBatch.id == batch_id, ExtractionBatch.workspace_id == ws.id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found")

    batch.status = "cancelled"
    db.query(ProcessingJob).filter(ProcessingJob.batch_id == batch.id, ProcessingJob.status == "queued").update({"status": "cancelled"})
    db.commit()
    return {"batch": _serialize_batch(batch)}


@router.post("/{batch_id}/pause")
def pause_batch(
    workspace_id: str,
    batch_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    batch = db.query(ExtractionBatch).filter(ExtractionBatch.id == batch_id, ExtractionBatch.workspace_id == ws.id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found")
    batch.status = "paused"
    db.commit()
    return {"batch": _serialize_batch(batch)}


@router.post("/{batch_id}/resume")
def resume_batch(
    workspace_id: str,
    batch_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    batch = db.query(ExtractionBatch).filter(ExtractionBatch.id == batch_id, ExtractionBatch.workspace_id == ws.id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found")
    batch.status = "queued"
    db.commit()
    return {"batch": _serialize_batch(batch)}
