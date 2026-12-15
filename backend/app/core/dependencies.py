from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.db.session import SessionLocal
from app.db.tenant import set_tenant_context
from app.core.security import decode_token
from app.models import User, Membership, Organization, PlatformUser

bearer = HTTPBearer(auto_error=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def token_payload(credentials: HTTPAuthorizationCredentials = Depends(bearer)):
    if not credentials:
        raise HTTPException(401, "Authentication required")
    try:
        payload = decode_token(credentials.credentials)
    except Exception:
        raise HTTPException(401, "Invalid or expired token")
    if payload.get("iss") != "quizarena" or payload.get("aud") != payload.get("type"):
        raise HTTPException(401, "Invalid token audience")
    return payload


def optional_token_payload(credentials: HTTPAuthorizationCredentials = Depends(bearer)):
    if not credentials:
        return None
    try:
        return decode_token(credentials.credentials)
    except Exception:
        return None


def current_user(payload=Depends(token_payload), db: Session = Depends(get_db)):
    if payload.get("type") != "admin":
        raise HTTPException(401, "Invalid administrator token")
    user = db.get(User, payload.get("sub"))
    if not user or not user.is_active:
        raise HTTPException(401, "Inactive or unknown user")
    return user


def current_platform_user(payload=Depends(token_payload), db: Session = Depends(get_db)):
    if payload.get("type") != "platform":
        raise HTTPException(403, "Platform administrator access required")
    user = db.get(PlatformUser, payload.get("sub"))
    if not user or not user.is_active:
        raise HTTPException(401, "Inactive or unknown platform user")
    return user


def organization_membership(organization_id: str, user: User, db: Session, roles=None):
    set_tenant_context(db, organization_id)
    organization = db.get(Organization, organization_id)
    if not organization or organization.status != "active":
        raise HTTPException(403, "Organization is not active")
    membership = db.query(Membership).filter_by(
        organization_id=organization_id, user_id=user.id, is_active=True
    ).first()
    if not membership or (roles and membership.role not in roles):
        raise HTTPException(403, "You do not have access to this organization")
    return membership
