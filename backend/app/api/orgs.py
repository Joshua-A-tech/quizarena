from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.dependencies import current_platform_user, current_user, get_db, organization_membership
from app.core.rate_limit import rate_limit
from app.core.security import hash_password
from app.db.tenant import set_tenant_context
from app.models import AuditLog, Membership, Organization, User
from app.schemas import MemberInvite, MemberUpdate, OrganizationCreate
from app.services.audit import record_audit

platform = APIRouter(prefix="/platform", tags=["Platform"])
organizations = APIRouter(prefix="/organizations", tags=["Organizations"])


def _require_active_org(db: Session, organization_id: str) -> Organization:
    org = db.get(Organization, organization_id)
    if not org or org.status != "active":
        raise HTTPException(403, "Organization is not active")
    return org


@organizations.post("/register", status_code=201, dependencies=[Depends(rate_limit("org_register", settings.rate_limit_register_per_minute))])
def register_organization(data: OrganizationCreate, db: Session = Depends(get_db)):
    if db.query(Organization).filter(
        (Organization.slug == data.slug) | (func.lower(Organization.contact_email) == data.contact_email.lower())
    ).first():
        raise HTTPException(409, "Organization slug or contact email already exists")
    if db.query(User).filter(func.lower(User.email) == data.owner_email.lower()).first():
        raise HTTPException(409, "Owner email already registered; sign in and request an invitation instead")
    org = Organization(name=data.name, slug=data.slug, contact_email=data.contact_email, status="pending")
    user = User(email=data.owner_email.lower(), full_name=data.owner_name, password_hash=hash_password(data.password))
    db.add_all([org, user])
    db.flush()
    db.add(Membership(organization_id=org.id, user_id=user.id, role="owner"))
    record_audit(db, "user", user.id, "organization.registered", "organization", org.id, organization_id=org.id)
    db.commit()
    return {"organization_id": org.id, "status": org.status, "message": "Organization registered; awaiting platform approval"}


@platform.get("/organizations")
def list_organizations(db: Session = Depends(get_db), admin=Depends(current_platform_user)):
    set_tenant_context(db, None)
    return db.query(Organization).order_by(Organization.created_at.desc()).all()


@platform.post("/organizations/{organization_id}/approve")
def approve_organization(organization_id: str, db: Session = Depends(get_db), admin=Depends(current_platform_user)):
    set_tenant_context(db, None)
    org = db.get(Organization, organization_id)
    if not org:
        raise HTTPException(404, "Organization not found")
    org.status = "active"
    record_audit(db, "platform", admin.id, "organization.approved", "organization", org.id, organization_id=org.id)
    db.commit()
    return {"organization_id": org.id, "status": org.status}


@platform.post("/organizations/{organization_id}/suspend")
def suspend_organization(organization_id: str, db: Session = Depends(get_db), admin=Depends(current_platform_user)):
    set_tenant_context(db, None)
    org = db.get(Organization, organization_id)
    if not org:
        raise HTTPException(404, "Organization not found")
    org.status = "suspended"
    record_audit(db, "platform", admin.id, "organization.suspended", "organization", org.id, organization_id=org.id)
    db.commit()
    return {"organization_id": org.id, "status": org.status}


@platform.get("/audit-logs")
def platform_audit_logs(limit: int = 50, db: Session = Depends(get_db), admin=Depends(current_platform_user)):
    set_tenant_context(db, None)
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(min(limit, 200)).all()
    return [
        {
            "id": r.id,
            "organization_id": r.organization_id,
            "actor_type": r.actor_type,
            "actor_id": r.actor_id,
            "action": r.action,
            "resource_type": r.resource_type,
            "resource_id": r.resource_id,
            "metadata": r.metadata_json,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@organizations.get("/{organization_id}/me")
def organization_me(organization_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    membership = organization_membership(organization_id, user, db)
    org = _require_active_org(db, organization_id)
    return {"organization": org, "role": membership.role, "user": {"id": user.id, "email": user.email, "full_name": user.full_name}}


@organizations.get("/{organization_id}/members")
def list_members(organization_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db)
    _require_active_org(db, organization_id)
    rows = (
        db.query(Membership, User)
        .join(User, User.id == Membership.user_id)
        .filter(Membership.organization_id == organization_id)
        .order_by(User.full_name)
        .all()
    )
    return [
        {
            "membership_id": m.id,
            "user_id": u.id,
            "email": u.email,
            "full_name": u.full_name,
            "role": m.role,
            "is_active": m.is_active,
        }
        for m, u in rows
    ]


@organizations.post("/{organization_id}/members", status_code=201)
def invite_member(organization_id: str, data: MemberInvite, db: Session = Depends(get_db), user=Depends(current_user)):
    membership = organization_membership(organization_id, user, db, {"owner", "admin"})
    _require_active_org(db, organization_id)
    if data.role == "owner" and membership.role != "owner":
        raise HTTPException(403, "Only organization owners can assign the owner role")
    target = db.query(User).filter(func.lower(User.email) == data.email.lower()).first()
    if not target:
        if not data.full_name or not data.password:
            raise HTTPException(422, "full_name and password are required when inviting a new user")
        target = User(
            email=data.email.lower(),
            full_name=data.full_name,
            password_hash=hash_password(data.password),
        )
        db.add(target)
        db.flush()

    existing = db.query(Membership).filter_by(organization_id=organization_id, user_id=target.id).first()
    if existing and existing.is_active:
        raise HTTPException(409, "User is already an active member of this organization")
    if existing:
        existing.role = data.role
        existing.is_active = True
        membership = existing
    else:
        membership = Membership(organization_id=organization_id, user_id=target.id, role=data.role, is_active=True)
        db.add(membership)
        db.flush()

    record_audit(
        db,
        "user",
        user.id,
        "member.added",
        "membership",
        membership.id,
        organization_id=organization_id,
        metadata={"target_user_id": target.id, "role": data.role},
    )
    db.commit()
    return {
        "membership_id": membership.id,
        "user_id": target.id,
        "email": target.email,
        "full_name": target.full_name,
        "role": membership.role,
        "is_active": membership.is_active,
    }


def _active_owner_count(db: Session, organization_id: str) -> int:
    return (
        db.query(Membership)
        .filter_by(organization_id=organization_id, role="owner", is_active=True)
        .count()
    )


@organizations.patch("/{organization_id}/members/{membership_id}")
def update_member(
    organization_id: str,
    membership_id: str,
    data: MemberUpdate,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    membership = organization_membership(organization_id, user, db, {"owner", "admin"})
    _require_active_org(db, organization_id)
    target = db.query(Membership).filter_by(id=membership_id, organization_id=organization_id).first()
    if not target:
        raise HTTPException(404, "Membership not found")
    if (data.role == "owner" or target.role == "owner") and membership.role != "owner":
        raise HTTPException(403, "Only organization owners can manage owner roles")

    if target.role == "owner" and target.is_active:
        demoting = data.role is not None and data.role != "owner"
        deactivating = data.is_active is False
        if (demoting or deactivating) and _active_owner_count(db, organization_id) <= 1:
            raise HTTPException(409, "Cannot remove or demote the last active owner")

    if data.role is not None:
        target.role = data.role
    if data.is_active is not None:
        target.is_active = data.is_active
    record_audit(
        db,
        "user",
        user.id,
        "member.updated",
        "membership",
        target.id,
        organization_id=organization_id,
        metadata={"role": target.role, "is_active": target.is_active},
    )
    db.commit()
    return {"membership_id": target.id, "role": target.role, "is_active": target.is_active}


@organizations.delete("/{organization_id}/members/{membership_id}")
def remove_member(
    organization_id: str,
    membership_id: str,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    membership = organization_membership(organization_id, user, db, {"owner", "admin"})
    _require_active_org(db, organization_id)
    target = db.query(Membership).filter_by(id=membership_id, organization_id=organization_id).first()
    if not target:
        raise HTTPException(404, "Membership not found")
    if target.role == "owner" and membership.role != "owner":
        raise HTTPException(403, "Only organization owners can remove owners")
    if target.role == "owner" and target.is_active and _active_owner_count(db, organization_id) <= 1:
        raise HTTPException(409, "Cannot remove the last active owner")
    target.is_active = False
    record_audit(db, "user", user.id, "member.removed", "membership", target.id, organization_id=organization_id)
    db.commit()
    return {"removed": True}


@organizations.get("/{organization_id}/audit-logs")
def organization_audit_logs(
    organization_id: str,
    limit: int = 50,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db, {"owner", "admin"})
    rows = (
        db.query(AuditLog)
        .filter_by(organization_id=organization_id)
        .order_by(AuditLog.created_at.desc())
        .limit(min(limit, 200))
        .all()
    )
    return [
        {
            "id": r.id,
            "actor_type": r.actor_type,
            "actor_id": r.actor_id,
            "action": r.action,
            "resource_type": r.resource_type,
            "resource_id": r.resource_id,
            "metadata": r.metadata_json,
            "created_at": r.created_at,
        }
        for r in rows
    ]
