"""Authentication and Workspace RBAC dependencies."""

import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import decode_access_token, hash_api_key, rate_limiter
from app.models import APIKey, Session as DBSession, User, Workspace, WorkspaceMember


ROLE_HIERARCHY = {
    "viewer": 1,
    "reviewer": 2,
    "editor": 3,
    "administrator": 4,
    "owner": 5,
}


def get_current_user(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_api_key: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> User:
    """Resolve authenticated user via HTTP-only cookie, Bearer JWT, or X-API-Key."""
    client_ip = request.client.host if request.client else "unknown"
    if not rate_limiter.allow(f"ip:{client_ip}"):
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Rate limit exceeded")

    # 1. API Key authentication
    if x_api_key:
        hashed = hash_api_key(x_api_key.strip())
        api_key = db.query(APIKey).filter(APIKey.key_hash == hashed, APIKey.is_active == True).first()
        if not api_key:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid API key")
        if api_key.expires_at and api_key.expires_at < datetime.now(timezone.utc):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="API key expired")
        api_key.last_used_at = datetime.now(timezone.utc)
        db.commit()
        user = db.query(User).filter(User.id == api_key.user_id, User.is_active == True).first()
        if not user:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User inactive")
        request.state.api_key_workspace_id = api_key.workspace_id
        request.state.api_key_scopes = json.loads(api_key.scopes or "[]")
        return user

    # 2. Bearer token or HTTP-only cookie
    token: Optional[str] = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    elif settings.COOKIE_NAME in request.cookies:
        token = request.cookies.get(settings.COOKIE_NAME)

    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    payload = decode_access_token(token)
    if not payload or "sub" not in payload or "jti" not in payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    db_session = (
        db.query(DBSession)
        .filter(DBSession.token_jti == payload["jti"], DBSession.is_revoked == False)
        .first()
    )
    if not db_session:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session revoked")

    user = db.query(User).filter(User.id == payload["sub"], User.is_active == True).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")
    return user


def require_superadmin(user: User = Depends(get_current_user)) -> User:
    if not user.is_superadmin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator access required")
    return user


def get_workspace_access(
    workspace_id: str,
    user: User,
    db: Session,
    min_role: str = "viewer",
    request: Optional[Request] = None,
) -> tuple[Workspace, WorkspaceMember]:
    """Enforce workspace-level isolation and RBAC on every workspace query."""
    if request and getattr(request.state, "api_key_workspace_id", None):
        if request.state.api_key_workspace_id != workspace_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="API key is not scoped to this workspace")

    ws = db.query(Workspace).filter(Workspace.id == workspace_id, Workspace.is_archived == False).first()
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")

    member = (
        db.query(WorkspaceMember)
        .filter(WorkspaceMember.workspace_id == workspace_id, WorkspaceMember.user_id == user.id)
        .first()
    )
    if not member:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a member of this workspace")

    if ROLE_HIERARCHY.get(member.role, 0) < ROLE_HIERARCHY.get(min_role, 1):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Requires at least '{min_role}' role in this workspace",
        )
    return ws, member
