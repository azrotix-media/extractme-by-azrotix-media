"""Bulk document upload, listing, page preview serving, and permanent deletion."""

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_workspace_access
from app.core.config import settings
from app.core.database import get_db
from app.models import Document, DocumentPage, OCRResult, UsageRecord, User
from app.services.audit import log_audit
from app.services.upload import handle_uploaded_file

router = APIRouter(prefix="/workspaces/{workspace_id}/documents", tags=["Documents"])


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_documents(
    workspace_id: str,
    request: Request,
    files: List[UploadFile] = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    if len(files) > settings.MAX_BATCH_FILES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Batch exceeds maximum of {settings.MAX_BATCH_FILES} files",
        )

    uploaded_docs: List[Document] = []
    for f in files:
        docs = await handle_uploaded_file(f, ws.id, user.id, db)
        uploaded_docs.extend(docs)

    month = datetime.now(timezone.utc).strftime("%Y-%m")
    usage = db.query(UsageRecord).filter(UsageRecord.workspace_id == ws.id, UsageRecord.period_month == month).first()
    if not usage:
        usage = UsageRecord(workspace_id=ws.id, user_id=user.id, period_month=month)
        db.add(usage)
    usage.documents_uploaded += len(uploaded_docs)
    usage.storage_bytes += sum(d.file_size_bytes for d in uploaded_docs)
    db.commit()

    log_audit(
        db,
        action="documents.upload",
        user_id=user.id,
        workspace_id=ws.id,
        metadata={"count": len(uploaded_docs)},
    )

    return {
        "uploaded_count": len(uploaded_docs),
        "documents": [
            {
                "id": d.id,
                "original_filename": d.original_filename,
                "file_extension": d.file_extension,
                "file_size_bytes": d.file_size_bytes,
                "sha256_hash": d.sha256_hash,
                "is_duplicate": d.is_duplicate,
                "duplicate_of_id": d.duplicate_of_id,
                "status": d.status,
                "created_at": d.created_at,
            }
            for d in uploaded_docs
        ],
    }


@router.get("")
def list_documents(
    workspace_id: str,
    request: Request,
    search: Optional[str] = Query(default=None),
    doc_status: Optional[str] = Query(default=None, alias="status"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    q = db.query(Document).filter(Document.workspace_id == ws.id, Document.status != "deleted")
    if doc_status:
        q = q.filter(Document.status == doc_status)
    if search:
        q = q.filter(Document.original_filename.ilike(f"%{search}%"))
    docs = q.order_by(Document.created_at.desc()).limit(500).all()
    return {
        "documents": [
            {
                "id": d.id,
                "original_filename": d.original_filename,
                "file_extension": d.file_extension,
                "file_size_bytes": d.file_size_bytes,
                "page_count": d.page_count,
                "is_scanned": d.is_scanned,
                "document_category": d.document_category,
                "is_duplicate": d.is_duplicate,
                "status": d.status,
                "created_at": d.created_at,
            }
            for d in docs
        ]
    }


@router.get("/{document_id}")
def get_document(
    workspace_id: str,
    document_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    doc = db.query(Document).filter(Document.id == document_id, Document.workspace_id == ws.id, Document.status != "deleted").first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    pages = db.query(DocumentPage).filter(DocumentPage.document_id == doc.id).order_by(DocumentPage.page_number.asc()).all()
    pages_out = []
    for p in pages:
        ocr = db.query(OCRResult).filter(OCRResult.page_id == p.id).first()
        pages_out.append({
            "page_number": p.page_number,
            "width_px": p.width_px,
            "height_px": p.height_px,
            "has_preview": bool(p.preview_image_path and Path(p.preview_image_path).exists()),
            "text": ocr.full_text if ocr else (p.embedded_text or ""),
            "engine": ocr.engine if ocr else None,
            "mean_confidence": ocr.mean_confidence if ocr else None,
        })

    return {
        "document": {
            "id": doc.id,
            "original_filename": doc.original_filename,
            "mime_type": doc.mime_type,
            "file_extension": doc.file_extension,
            "file_size_bytes": doc.file_size_bytes,
            "page_count": doc.page_count,
            "is_scanned": doc.is_scanned,
            "has_embedded_text": doc.has_embedded_text,
            "document_category": doc.document_category,
            "status": doc.status,
            "created_at": doc.created_at,
        },
        "pages": pages_out,
    }


@router.get("/{document_id}/pages/{page_number}/image")
def get_page_image(
    workspace_id: str,
    document_id: str,
    page_number: int,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    doc = db.query(Document).filter(Document.id == document_id, Document.workspace_id == ws.id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    page = db.query(DocumentPage).filter(DocumentPage.document_id == doc.id, DocumentPage.page_number == page_number).first()
    if page and page.preview_image_path and Path(page.preview_image_path).exists():
        return FileResponse(page.preview_image_path, media_type="image/png")

    # Fallback for raw image documents
    if doc.file_extension in {"png", "jpg", "jpeg", "webp"} and Path(doc.storage_path).exists():
        return FileResponse(doc.storage_path, media_type=doc.mime_type)

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Page preview image not available")


@router.get("/{document_id}/file")
def download_original_document(
    workspace_id: str,
    document_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    doc = db.query(Document).filter(Document.id == document_id, Document.workspace_id == ws.id, Document.status != "deleted").first()
    if not doc or not Path(doc.storage_path).exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")
    return FileResponse(doc.storage_path, media_type=doc.mime_type, filename=doc.original_filename)


@router.delete("/{document_id}")
def delete_document(
    workspace_id: str,
    document_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    doc = db.query(Document).filter(Document.id == document_id, Document.workspace_id == ws.id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    if doc.storage_path and Path(doc.storage_path).exists():
        try:
            os.remove(doc.storage_path)
        except OSError:
            pass
    doc.status = "deleted"
    db.commit()
    log_audit(db, action="document.delete", user_id=user.id, workspace_id=ws.id, resource_type="document", resource_id=doc.id)
    return {"ok": True}
