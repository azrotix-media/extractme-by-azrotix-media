"""Extraction templates CRUD, duplicate, import, and JSON export."""

import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_workspace_access
from app.core.database import get_db
from app.models import Template, User
from app.schemas.common import TemplateCreate

router = APIRouter(prefix="/templates", tags=["Templates"])


def _serialize_template(t: Template) -> dict:
    return {
        "id": t.id,
        "workspace_id": t.workspace_id,
        "name": t.name,
        "category": t.category,
        "description": t.description,
        "fields": json.loads(t.schema_json or "[]"),
        "rules": json.loads(t.rules_json or "{}"),
        "is_system": t.is_system,
        "is_shared": t.is_shared,
        "usage_count": t.usage_count,
        "created_at": t.created_at,
    }


@router.get("")
def list_templates(
    request: Request,
    workspace_id: Optional[str] = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if workspace_id:
        get_workspace_access(workspace_id, user, db, "viewer", request)
        items = (
            db.query(Template)
            .filter(or_(Template.is_system == True, Template.workspace_id == workspace_id))
            .order_by(Template.is_system.desc(), Template.created_at.desc())
            .all()
        )
    else:
        items = db.query(Template).filter(Template.is_system == True).all()
    return {"templates": [_serialize_template(t) for t in items]}


@router.post("/workspaces/{workspace_id}", status_code=status.HTTP_201_CREATED)
def create_template(
    workspace_id: str,
    payload: TemplateCreate,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    fields_data = [f.model_dump() for f in payload.fields]
    tpl = Template(
        workspace_id=ws.id,
        name=payload.name.strip(),
        category=payload.category,
        description=payload.description,
        schema_json=json.dumps(fields_data),
        rules_json=json.dumps(payload.rules),
        is_system=False,
        is_shared=payload.is_shared,
        created_by_id=user.id,
    )
    db.add(tpl)
    db.commit()
    db.refresh(tpl)
    return {"template": _serialize_template(tpl)}


@router.post("/workspaces/{workspace_id}/{template_id}/duplicate", status_code=status.HTTP_201_CREATED)
def duplicate_template(
    workspace_id: str,
    template_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    src = db.query(Template).filter(Template.id == template_id).first()
    if not src or (not src.is_system and src.workspace_id != ws.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")

    copy = Template(
        workspace_id=ws.id,
        name=f"{src.name} (Copy)",
        category=src.category,
        description=src.description,
        schema_json=src.schema_json,
        rules_json=src.rules_json,
        is_system=False,
        is_shared=True,
        created_by_id=user.id,
    )
    db.add(copy)
    db.commit()
    db.refresh(copy)
    return {"template": _serialize_template(copy)}


@router.delete("/workspaces/{workspace_id}/{template_id}")
def delete_template(
    workspace_id: str,
    template_id: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ws, _ = get_workspace_access(workspace_id, user, db, "editor", request)
    tpl = db.query(Template).filter(Template.id == template_id, Template.workspace_id == ws.id, Template.is_system == False).first()
    if not tpl:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Custom template not found")
    db.delete(tpl)
    db.commit()
    return {"ok": True}
