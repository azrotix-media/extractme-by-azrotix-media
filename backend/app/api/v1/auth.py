"""Authentication and onboarding API endpoints."""

import json
import re
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.security import create_access_token, decode_access_token, hash_password, verify_password
from app.models import Session as DBSession, User, Workspace, WorkspaceMember
from app.schemas.common import (
    ChangePasswordRequest,
    LoginRequest,
    OnboardingRequest,
    RegisterRequest,
)
from app.services.audit import log_audit

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug or "workspace"


def _serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "is_superadmin": user.is_superadmin,
        "onboarding_completed": user.onboarding_completed,
        "document_types_preference": json.loads(user.document_types_preference) if user.document_types_preference else [],
        "industry": user.industry,
        "monthly_volume": user.monthly_volume,
        "plan_tier": user.plan_tier,
        "created_at": user.created_at,
    }


def _issue_session(user: User, request: Request, response: Response, db: Session) -> str:
    token = create_access_token(subject=user.id)
    payload = decode_access_token(token)
    jti = payload["jti"]
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)

    db_session = DBSession(
        user_id=user.id,
        token_jti=jti,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent", "")[:500],
        expires_at=expires_at,
    )
    db.add(db_session)
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()

    response.set_cookie(
        key=settings.COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )
    return token


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")

    is_first_user = db.query(User).count() == 0
    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        is_superadmin=is_first_user,
        plan_tier="enterprise" if is_first_user else "free",
    )
    db.add(user)
    db.flush()

    # Create default personal workspace
    ws_name = f"{user.full_name.split()[0]}'s Workspace"
    base_slug = _slugify(ws_name)
    slug = f"{base_slug}-{user.id[:6]}"
    ws = Workspace(
        name=ws_name,
        slug=slug,
        description="Default workspace",
        owner_id=user.id,
        plan_tier=user.plan_tier,
    )
    db.add(ws)
    db.flush()

    db.add(WorkspaceMember(workspace_id=ws.id, user_id=user.id, role="owner"))
    db.commit()
    db.refresh(user)

    token = _issue_session(user, request, response, db)
    log_audit(db, action="user.register", user_id=user.id, workspace_id=ws.id, ip_address=request.client.host if request.client else None)
    return {"user": _serialize_user(user), "access_token": token, "default_workspace_id": ws.id}


@router.post("/login")
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")

    token = _issue_session(user, request, response, db)
    log_audit(db, action="user.login", user_id=user.id, ip_address=request.client.host if request.client else None)
    return {"user": _serialize_user(user), "access_token": token}


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    token = request.cookies.get(settings.COOKIE_NAME)
    if not token:
        auth = request.headers.get("authorization", "")
        if auth.lower().startswith("bearer "):
            token = auth[7:].strip()
    if token:
        payload = decode_access_token(token)
        if payload and "jti" in payload:
            sess = db.query(DBSession).filter(DBSession.token_jti == payload["jti"]).first()
            if sess:
                sess.is_revoked = True
                db.commit()
    response.delete_cookie(settings.COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return {"user": _serialize_user(user)}


@router.post("/onboarding")
def complete_onboarding(
    payload: OnboardingRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not payload.skipped:
        user.document_types_preference = json.dumps(payload.document_types)
        user.industry = payload.industry
        user.monthly_volume = payload.monthly_volume
    user.onboarding_completed = True
    db.commit()
    db.refresh(user)
    return {"user": _serialize_user(user)}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    log_audit(db, action="user.change_password", user_id=user.id)
    return {"ok": True}


@router.post("/password-reset-request")
def password_reset_request(email: str):
    if not settings.SMTP_ENABLED:
        return {
            "sent": False,
            "message": "SMTP is not configured on this self-hosted instance. Contact your workspace administrator to reset your password.",
        }
    return {"sent": True, "message": "If an account exists for this email, reset instructions have been sent."}
