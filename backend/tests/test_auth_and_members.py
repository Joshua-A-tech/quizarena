from datetime import datetime, timedelta, timezone
from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.db.session import SessionLocal
from app.models import Competition, Membership, Organization, Participant, User


def _setup_active_org():
    db = SessionLocal()
    try:
        owner = User(email="owner@example.com", full_name="Owner", password_hash=hash_password("password-12345"))
        org = Organization(name="Org One", slug="org-one", contact_email="c@example.com", status="active")
        db.add_all([owner, org])
        db.flush()
        owner_membership = Membership(organization_id=org.id, user_id=owner.id, role="owner")
        db.add(owner_membership)
        db.commit()
        return org.id, owner.id, owner_membership.id
    finally:
        db.close()


def test_refresh_token_rotation_reuse_detection_and_logout(client):
    _setup_active_org()
    login = client.post("/api/v1/auth/login", json={"email": "owner@example.com", "password": "password-12345"})
    assert login.status_code == 200
    r1 = login.json()["refresh_token"]

    # Rotate r1 -> r2
    rot = client.post("/api/v1/auth/refresh", json={"refresh_token": r1})
    assert rot.status_code == 200
    r2 = rot.json()["refresh_token"]
    assert r2 != r1

    # Reusing r1 must detect reuse and revoke the whole family (invalidating r2 too)
    reuse = client.post("/api/v1/auth/refresh", json={"refresh_token": r1})
    assert reuse.status_code == 401
    after_reuse = client.post("/api/v1/auth/refresh", json={"refresh_token": r2})
    assert after_reuse.status_code == 401

    # Fresh login + logout revokes token
    login2 = client.post("/api/v1/auth/login", json={"email": "owner@example.com", "password": "password-12345"})
    r3 = login2.json()["refresh_token"]
    assert client.post("/api/v1/auth/logout", json={"refresh_token": r3}).status_code == 200
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": r3}).status_code == 401


def test_password_reset_flow(client):
    _setup_active_org()
    req = client.post("/api/v1/auth/password-reset/request", json={"email": "owner@example.com"})
    assert req.status_code == 200
    reset_token = req.json()["reset_token"]

    confirm = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": reset_token, "new_password": "new-strong-password-999"},
    )
    assert confirm.status_code == 200
    assert client.post("/api/v1/auth/login", json={"email": "owner@example.com", "password": "password-12345"}).status_code == 401
    assert client.post("/api/v1/auth/login", json={"email": "owner@example.com", "password": "new-strong-password-999"}).status_code == 200


def test_member_management_rbac_and_last_owner_guard(client):
    org_id, owner_id, owner_membership_id = _setup_active_org()
    owner_headers = {"Authorization": f"Bearer {create_access_token(owner_id)}"}

    # Owner invites a viewer
    inv = client.post(
        f"/api/v1/organizations/{org_id}/members",
        headers=owner_headers,
        json={"email": "viewer@example.com", "full_name": "Viewer User", "password": "viewer-password-1", "role": "viewer"},
    )
    assert inv.status_code == 201
    viewer_id = inv.json()["user_id"]
    viewer_membership_id = inv.json()["membership_id"]
    viewer_headers = {"Authorization": f"Bearer {create_access_token(viewer_id)}"}

    # Viewer cannot create competition or invite members
    assert client.post(
        f"/api/v1/organizations/{org_id}/competitions",
        headers=viewer_headers,
        json={"title": "Blocked", "question_time_limit": 30},
    ).status_code == 403
    assert client.post(
        f"/api/v1/organizations/{org_id}/members",
        headers=viewer_headers,
        json={"email": "other@example.com", "full_name": "Other", "password": "other-password-1", "role": "viewer"},
    ).status_code == 403

    # Cannot demote or remove last active owner
    assert client.patch(
        f"/api/v1/organizations/{org_id}/members/{owner_membership_id}",
        headers=owner_headers,
        json={"role": "admin"},
    ).status_code == 409
    assert client.delete(
        f"/api/v1/organizations/{org_id}/members/{owner_membership_id}",
        headers=owner_headers,
    ).status_code == 409

    # Owner promotes viewer -> editor, then removes
    assert client.patch(
        f"/api/v1/organizations/{org_id}/members/{viewer_membership_id}",
        headers=owner_headers,
        json={"role": "editor"},
    ).status_code == 200
    assert client.delete(
        f"/api/v1/organizations/{org_id}/members/{viewer_membership_id}",
        headers=owner_headers,
    ).status_code == 200


def test_participant_token_expiration_enforced(client):
    org_id, owner_id, _ = _setup_active_org()
    db = SessionLocal()
    try:
        comp = Competition(
            organization_id=org_id,
            title="Expiry Comp",
            competition_code="EXP123",
            status="published",
            created_by=owner_id,
        )
        db.add(comp)
        db.commit()
    finally:
        db.close()

    reg = client.post("/api/v1/public/competitions/EXP123/register", json={"display_name": "LatePlayer"})
    assert reg.status_code == 201
    token = reg.json()["participant_token"]
    pid = reg.json()["participant_id"]

    # Backdate registered_at past participant_token_expire_hours
    db = SessionLocal()
    try:
        p = db.get(Participant, pid)
        p.registered_at = datetime.now(timezone.utc) - timedelta(hours=settings.participant_token_expire_hours + 1)
        db.commit()
    finally:
        db.close()

    res = client.post(
        "/api/v1/sessions/any-session/answer",
        headers={"X-Participant-Token": token},
        json={"selected_option_id": "opt"},
    )
    assert res.status_code == 401
    assert "expired" in res.json()["detail"].lower()


def test_rate_limiting_returns_429(client):
    for _ in range(settings.rate_limit_auth_per_minute):
        res = client.post("/api/v1/auth/login", json={"email": "nobody@example.com", "password": "wrong"})
        assert res.status_code == 401
    blocked = client.post("/api/v1/auth/login", json={"email": "nobody@example.com", "password": "wrong"})
    assert blocked.status_code == 429
