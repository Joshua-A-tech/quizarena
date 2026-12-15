import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.dependencies import current_user, get_db
from app.core.rate_limit import rate_limit
from app.core.security import (
    create_access_token,
    ensure_utc,
    hash_password,
    hash_token,
    new_opaque_token,
    verify_password,
)
from app.models import Membership, Organization, PasswordResetToken, PlatformUser, RefreshToken, User
from app.schemas import Login, PasswordResetConfirm, PasswordResetRequest, RefreshTokenRequest

auth = APIRouter(prefix="/auth", tags=["Authentication"])


def _issue_session_tokens(db: Session, subject_id: str, subject_type: str, family_id: str | None = None) -> tuple[str, str, RefreshToken]:
    access_token = create_access_token(subject_id, subject_type)
    raw_refresh = new_opaque_token(36)
    row = RefreshToken(
        subject_id=subject_id,
        subject_type=subject_type,
        token_hash=hash_token(raw_refresh),
        family_id=family_id or str(uuid.uuid4()),
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_expire_days),
    )
    db.add(row)
    db.flush()
    return access_token, raw_refresh, row


def _user_organizations(db: Session, user_id: str) -> list[dict]:
    rows = (
        db.query(Membership, Organization)
        .join(Organization, Organization.id == Membership.organization_id)
        .filter(Membership.user_id == user_id, Membership.is_active.is_(True))
        .order_by(Organization.name)
        .all()
    )
    return [
        {"id": org.id, "name": org.name, "slug": org.slug, "status": org.status, "role": m.role}
        for m, org in rows
    ]


@auth.post("/login", dependencies=[Depends(rate_limit("auth_login", settings.rate_limit_auth_per_minute))])
def login(data: Login, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == data.email.lower()).first()
    if not user or not user.is_active or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Invalid email or password")
    access_token, refresh_token, _ = _issue_session_tokens(db, user.id, "admin")
    orgs = _user_organizations(db, user.id)
    db.commit()
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": {"id": user.id, "email": user.email, "full_name": user.full_name},
        "organizations": orgs,
    }


@auth.post("/platform/login", dependencies=[Depends(rate_limit("auth_platform_login", settings.rate_limit_auth_per_minute))])
def platform_login(data: Login, db: Session = Depends(get_db)):
    user = db.query(PlatformUser).filter(func.lower(PlatformUser.email) == data.email.lower()).first()
    if not user or not user.is_active or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Invalid platform credentials")
    access_token, refresh_token, _ = _issue_session_tokens(db, user.id, "platform")
    db.commit()
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": {"id": user.id, "email": user.email, "full_name": user.full_name, "role": user.role},
    }


@auth.post("/refresh", dependencies=[Depends(rate_limit("auth_refresh", settings.rate_limit_auth_per_minute))])
def refresh_tokens(data: RefreshTokenRequest, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    existing = db.query(RefreshToken).filter_by(token_hash=hash_token(data.refresh_token)).first()
    if not existing:
        raise HTTPException(401, "Invalid refresh token")
    if existing.revoked_at is not None:
        # Reuse detected: revoke the entire token family.
        db.query(RefreshToken).filter(
            RefreshToken.family_id == existing.family_id,
            RefreshToken.revoked_at.is_(None),
        ).update({"revoked_at": now})
        db.commit()
        raise HTTPException(401, "Refresh token reuse detected; session revoked")
    if ensure_utc(existing.expires_at) <= now:
        raise HTTPException(401, "Refresh token expired")

    if existing.subject_type == "platform":
        subject = db.get(PlatformUser, existing.subject_id)
    else:
        subject = db.get(User, existing.subject_id)
    if not subject or not subject.is_active:
        raise HTTPException(401, "Inactive or unknown user")

    access_token, new_refresh, new_row = _issue_session_tokens(
        db, existing.subject_id, existing.subject_type, family_id=existing.family_id
    )
    existing.revoked_at = now
    existing.replaced_by_id = new_row.id
    db.commit()
    return {"access_token": access_token, "refresh_token": new_refresh, "token_type": "bearer"}


@auth.post("/logout")
def logout(data: RefreshTokenRequest, db: Session = Depends(get_db)):
    row = db.query(RefreshToken).filter_by(token_hash=hash_token(data.refresh_token)).first()
    if row and row.revoked_at is None:
        row.revoked_at = datetime.now(timezone.utc)
        db.commit()
    return {"logged_out": True}


@auth.post("/password-reset/request", dependencies=[Depends(rate_limit("auth_reset", settings.rate_limit_register_per_minute))])
def request_password_reset(data: PasswordResetRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == data.email.lower()).first()
    response = {"message": "If an account exists for that email, password reset instructions have been issued."}
    if user and user.is_active:
        raw = new_opaque_token(32)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_token(raw),
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.password_reset_expire_minutes),
            )
        )
        db.commit()
        if settings.environment.lower() != "production":
            response["reset_token"] = raw
    return response


@auth.post("/password-reset/confirm", dependencies=[Depends(rate_limit("auth_reset_confirm", settings.rate_limit_register_per_minute))])
def confirm_password_reset(data: PasswordResetConfirm, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    reset = db.query(PasswordResetToken).filter_by(token_hash=hash_token(data.token)).first()
    if not reset or reset.used_at is not None or ensure_utc(reset.expires_at) <= now:
        raise HTTPException(400, "Invalid or expired password reset token")
    user = db.get(User, reset.user_id)
    if not user or not user.is_active:
        raise HTTPException(400, "Invalid account")
    user.password_hash = hash_password(data.new_password)
    reset.used_at = now
    db.query(RefreshToken).filter(
        RefreshToken.subject_id == user.id,
        RefreshToken.subject_type == "admin",
        RefreshToken.revoked_at.is_(None),
    ).update({"revoked_at": now})
    db.commit()
    return {"message": "Password updated successfully"}


@auth.get("/me")
def auth_me(db: Session = Depends(get_db), user: User = Depends(current_user)):
    return {
        "user": {"id": user.id, "email": user.email, "full_name": user.full_name},
        "organizations": _user_organizations(db, user.id),
    }
