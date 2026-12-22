"""Workspace management, team collaboration, API keys, and usage endpoints."""

import json
import re
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_workspace_access
from app.core.database import get_db
from app.core.security import generate_api_key
from app.models import (
    APIKey,
    Document,
    ExtractedRecord,
    ExtractionBatch,
    ProcessingJob,
    UsageRecord,
    User,
    Workspace,
    WorkspaceMember,
)
from app.schemas.common import APIKeyCreate, MemberInviteRequest, MemberRoleUpdate, WorkspaceCreate
from app.services.audit import log_audit

router = APIRouter(prefix="/workspaces", tags=["Workspaces"])


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "workspace"


@router.get("")
def list_workspaces(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    memberships = (
        db.query(Workspace, WorkspaceMember.role)
        .join(WorkspaceMember, Workspace.id == WorkspaceMember.workspace_id)
        .filter(WorkspaceMember.user_id == user.id, Workspace.is_archived == False)
        .order_by(Workspace.created_at.desc())
        .all()
    )
    result = []
    for ws, role in memberships:
        doc_count = db.query(func.count(Document.id)).filter(Document.workspace_id == ws.id, Document.status != "deleted").scalar() or 0
        batch_count = db.query(func.count(ExtractionBatch.id)).filter(ExtractionBatch.workspace_id == ws.id).scalar() or 0
        result.append({
            "id": ws.id,
            "name": ws.name,
            "slug": ws.slug,
            "description": ws.description,
            "owner_id": ws.owner_id,
            "plan_tier": ws.plan_tier,
            "retention_days": ws.retention_days,
            "role": role,
            "document_count": doc_count,
            "batch_count": batch_count,
            "created_at": ws.created_at,
        })
    return {"workspaces": result}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_workspace(
    payload: WorkspaceCreate,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    import secrets
    slug = f"{_slugify(payload.name)}-{secrets.token_hex(3)}"
    ws = Workspace(
        name=payload.name.strip(),
        slug=slug,
        description=payload.description,
        owner_id=user.id,
        plan_tier=user.plan_tier,
    )
    db.add(ws)
    db.flush()
    db.add(WorkspaceMember(workspace_id=ws.id, user_id=user.id, role="owner"))
    db.commit()
    db.refresh(ws)
    log_audit(db, action="workspace.create", user_id=user.id, workspace_id=ws.id, resource_type="workspace", resource_id=ws.id)
    return {
        "workspace": {
            "id": ws.id,
            "name": ws.name,
            "slug": ws.slug,
            "description": ws.description,
            "owner_id": ws.owner_id,
            "plan_tier": ws.plan_tier,
            "retention_days": ws.retention_days,
            "role": "owner",
            "created_at": ws.created_at,
        }
    }


@router.get("/{workspace_id}/overview")
def workspace_overview(
    workspace_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, member = get_workspace_access(workspace_id, user, db, "viewer", request)

    total_docs = db.query(func.count(Document.id)).filter(Document.workspace_id == ws.id, Document.status != "deleted").scalar() or 0
    processed_docs = db.query(func.count(Document.id)).filter(Document.workspace_id == ws.id, Document.status == "extracted").scalar() or 0
    extracted_records = db.query(func.count(ExtractedRecord.id)).filter(ExtractedRecord.workspace_id == ws.id).scalar() or 0
    review_required = db.query(func.count(ExtractedRecord.id)).filter(
        ExtractedRecord.workspace_id == ws.id,
        ExtractedRecord.review_status.in_(["needs_review", "pending"]),
    ).scalar() or 0
    active_jobs = (
        db.query(func.count(ProcessingJob.id))
        .join(ExtractionBatch, ProcessingJob.batch_id == ExtractionBatch.id)
        .filter(ExtractionBatch.workspace_id == ws.id, ProcessingJob.status.in_(["queued", "processing"]))
        .scalar()
        or 0
    )
    storage_bytes = db.query(func.coalesce(func.sum(Document.file_size_bytes), 0)).filter(
        Document.workspace_id == ws.id, Document.status != "deleted"
    ).scalar() or 0

    recent_batches = (
        db.query(ExtractionBatch)
        .filter(ExtractionBatch.workspace_id == ws.id)
        .order_by(ExtractionBatch.created_at.desc())
        .limit(8)
        .all()
    )

    return {
        "workspace": {"id": ws.id, "name": ws.name, "role": member.role, "plan_tier": ws.plan_tier},
        "stats": {
            "total_documents": total_docs,
            "processed_documents": processed_docs,
            "extracted_records": extracted_records,
            "review_required": review_required,
            "active_jobs": active_jobs,
            "storage_bytes": int(storage_bytes),
        },
        "recent_batches": [
            {
                "id": b.id,
                "name": b.name,
                "status": b.status,
                "processing_mode": b.processing_mode,
                "total_documents": b.total_documents,
                "completed_documents": b.completed_documents,
                "failed_documents": b.failed_documents,
                "review_required_documents": b.review_required_documents,
                "created_at": b.created_at,
            }
            for b in recent_batches
        ],
    }


@router.get("/{workspace_id}/members")
def list_members(
    workspace_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    rows = (
        db.query(WorkspaceMember, User)
        .join(User, WorkspaceMember.user_id == User.id)
        .filter(WorkspaceMember.workspace_id == ws.id)
        .all()
    )
    return {
        "members": [
            {
                "id": m.id,
                "user_id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "role": m.role,
                "created_at": m.created_at,
            }
            for m, u in rows
        ]
    }


@router.post("/{workspace_id}/members", status_code=status.HTTP_201_CREATED)
def invite_member(
    workspace_id: str,
    payload: MemberInviteRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "administrator", request)
    target = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No registered user found with that email")

    existing = db.query(WorkspaceMember).filter(WorkspaceMember.workspace_id == ws.id, WorkspaceMember.user_id == target.id).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User is already a workspace member")

    member = WorkspaceMember(workspace_id=ws.id, user_id=target.id, role=payload.role, invited_by_id=user.id)
    db.add(member)
    db.commit()
    log_audit(db, action="workspace.invite_member", user_id=user.id, workspace_id=ws.id, metadata={"target_user_id": target.id, "role": payload.role})
    return {"id": member.id, "user_id": target.id, "email": target.email, "full_name": target.full_name, "role": member.role}


@router.patch("/{workspace_id}/members/{member_id}")
def update_member_role(
    workspace_id: str,
    member_id: str,
    payload: MemberRoleUpdate,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "administrator", request)
    target = db.query(WorkspaceMember).filter(WorkspaceMember.id == member_id, WorkspaceMember.workspace_id == ws.id).first()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")
    if target.role == "owner":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot change owner role")
    target.role = payload.role
    db.commit()
    return {"ok": True, "role": target.role}


@router.delete("/{workspace_id}/members/{member_id}")
def remove_member(
    workspace_id: str,
    member_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "administrator", request)
    target = db.query(WorkspaceMember).filter(WorkspaceMember.id == member_id, WorkspaceMember.workspace_id == ws.id).first()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")
    if target.role == "owner":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot remove workspace owner")
    db.delete(target)
    db.commit()
    return {"ok": True}


@router.get("/{workspace_id}/api-keys")
def list_api_keys(
    workspace_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "administrator", request)
    keys = db.query(APIKey).filter(APIKey.workspace_id == ws.id).order_by(APIKey.created_at.desc()).all()
    return {
        "api_keys": [
            {
                "id": k.id,
                "name": k.name,
                "key_prefix": k.key_prefix,
                "scopes": json.loads(k.scopes or "[]"),
                "is_active": k.is_active,
                "last_used_at": k.last_used_at,
                "created_at": k.created_at,
            }
            for k in keys
        ]
    }


@router.post("/{workspace_id}/api-keys", status_code=status.HTTP_201_CREATED)
def create_api_key(
    workspace_id: str,
    payload: APIKeyCreate,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "administrator", request)
    raw, prefix, hashed = generate_api_key()
    key = APIKey(
        user_id=user.id,
        workspace_id=ws.id,
        name=payload.name.strip(),
        key_prefix=prefix,
        key_hash=hashed,
        scopes=json.dumps(payload.scopes),
    )
    db.add(key)
    db.commit()
    log_audit(db, action="api_key.create", user_id=user.id, workspace_id=ws.id, resource_type="api_key", resource_id=key.id)
    return {
        "id": key.id,
        "name": key.name,
        "key_prefix": prefix,
        "raw_key": raw,
        "scopes": payload.scopes,
        "created_at": key.created_at,
    }


@router.delete("/{workspace_id}/api-keys/{key_id}")
def revoke_api_key(
    workspace_id: str,
    key_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "administrator", request)
    key = db.query(APIKey).filter(APIKey.id == key_id, APIKey.workspace_id == ws.id).first()
    if not key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found")
    key.is_active = False
    db.commit()
    return {"ok": True}


@router.get("/{workspace_id}/usage")
def workspace_usage(
    workspace_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "viewer", request)
    month = datetime.now(timezone.utc).strftime("%Y-%m")
    usage = db.query(UsageRecord).filter(UsageRecord.workspace_id == ws.id, UsageRecord.period_month == month).first()
    return {
        "period_month": month,
        "plan_tier": ws.plan_tier,
        "documents_uploaded": usage.documents_uploaded if usage else 0,
        "pages_processed": usage.pages_processed if usage else 0,
        "records_extracted": usage.records_extracted if usage else 0,
        "storage_bytes": usage.storage_bytes if usage else 0,
        "api_requests": usage.api_requests if usage else 0,
    }
