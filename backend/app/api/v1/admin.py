"""Admin dashboard, system capabilities, and analytics endpoints."""

import psutil
from fastapi import APIRouter, Depends, Request
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_workspace_access, require_superadmin
from app.core.database import get_db
from app.local_ai.ollama_client import check_ollama_status
from app.models import (
    AuditLog,
    Document,
    ExtractedRecord,
    ExtractionBatch,
    ProcessingJob,
    User,
    Workspace,
)
from app.ocr.engine import get_ocr_status
from app.workers.local_queue import worker_instance

router = APIRouter(tags=["Admin & System"])


@router.get("/system/capabilities")
def system_capabilities():
    """Public capability check for OCR, local AI providers, hardware, and worker."""
    mem = psutil.virtual_memory()
    return {
        "ocr": get_ocr_status(),
        "ollama": check_ollama_status(),
        "hardware": {
            "cpu_percent": psutil.cpu_percent(interval=0.05),
            "memory_percent": mem.percent,
            "memory_available_mb": round(mem.available / (1024 * 1024)),
        },
        "worker": worker_instance.status(),
    }


@router.get("/workspaces/{workspace_id}/analytics")
def workspace_analytics(
    workspace_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)

    by_category = (
        db.query(Document.document_category, func.count(Document.id))
        .filter(Document.workspace_id == ws.id, Document.status != "deleted")
        .group_by(Document.document_category)
        .all()
    )
    by_status = (
        db.query(Document.status, func.count(Document.id))
        .filter(Document.workspace_id == ws.id, Document.status != "deleted")
        .group_by(Document.status)
        .all()
    )
    batches = (
        db.query(ExtractionBatch)
        .filter(ExtractionBatch.workspace_id == ws.id)
        .order_by(ExtractionBatch.created_at.desc())
        .limit(15)
        .all()
    )
    avg_conf = db.query(func.avg(ExtractedRecord.overall_confidence)).filter(ExtractedRecord.workspace_id == ws.id).scalar()

    return {
        "documents_by_category": [{"category": c or "general_document", "count": n} for c, n in by_category],
        "documents_by_status": [{"status": s, "count": n} for s, n in by_status],
        "average_confidence": round(float(avg_conf), 1) if avg_conf is not None else None,
        "recent_batch_throughput": [
            {
                "name": b.name[:24],
                "completed": b.completed_documents,
                "failed": b.failed_documents,
                "review": b.review_required_documents,
            }
            for b in reversed(batches)
        ],
    }


@router.get("/admin/overview")
def admin_overview(
    _admin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    total_users = db.query(func.count(User.id)).scalar() or 0
    total_workspaces = db.query(func.count(Workspace.id)).filter(Workspace.is_archived == False).scalar() or 0
    total_documents = db.query(func.count(Document.id)).filter(Document.status != "deleted").scalar() or 0
    total_batches = db.query(func.count(ExtractionBatch.id)).scalar() or 0
    storage_bytes = db.query(func.coalesce(func.sum(Document.file_size_bytes), 0)).filter(Document.status != "deleted").scalar() or 0

    failed_jobs = (
        db.query(ProcessingJob)
        .filter(ProcessingJob.status == "failed")
        .order_by(ProcessingJob.created_at.desc())
        .limit(25)
        .all()
    )
    recent_users = db.query(User).order_by(User.created_at.desc()).limit(25).all()
    audit_logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(40).all()

    mem = psutil.virtual_memory()
    cpu_pct = psutil.cpu_percent(interval=0.1)

    return {
        "counts": {
            "users": total_users,
            "workspaces": total_workspaces,
            "documents": total_documents,
            "batches": total_batches,
            "storage_bytes": int(storage_bytes),
        },
        "system": {
            "cpu_percent": cpu_pct,
            "memory_total_bytes": mem.total,
            "memory_used_bytes": mem.used,
            "memory_percent": mem.percent,
        },
        "capabilities": {
            "ocr": get_ocr_status(),
            "ollama": check_ollama_status(),
            "worker": worker_instance.status(),
        },
        "failed_jobs": [
            {
                "id": j.id,
                "batch_id": j.batch_id,
                "document_id": j.document_id,
                "error_message": j.error_message,
                "attempts": j.attempts,
                "created_at": j.created_at,
            }
            for j in failed_jobs
        ],
        "users": [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "is_superadmin": u.is_superadmin,
                "plan_tier": u.plan_tier,
                "created_at": u.created_at,
            }
            for u in recent_users
        ],
        "audit_logs": [
            {
                "id": a.id,
                "action": a.action,
                "user_id": a.user_id,
                "workspace_id": a.workspace_id,
                "resource_type": a.resource_type,
                "created_at": a.created_at,
            }
            for a in audit_logs
        ],
    }
