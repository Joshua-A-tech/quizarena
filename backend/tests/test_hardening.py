from app.core.security import create_access_token, hash_password
from app.db.session import SessionLocal
from app.models import Organization, User, Membership, Competition


def test_organization_cannot_access_another_tenant(client):
    db = SessionLocal()
    try:
        user = User(email="tenant@example.com", full_name="Tenant User",
                    password_hash=hash_password("test-password"))
        org_a = Organization(name="Org A", slug="org-a", contact_email="a@example.com", status="active")
        org_b = Organization(name="Org B", slug="org-b", contact_email="b@example.com", status="active")
        db.add_all([user, org_a, org_b])
        db.flush()
        db.add(Membership(organization_id=org_a.id, user_id=user.id, role="owner"))
        db.commit()
        user_id = user.id
        org_b_id = org_b.id
    finally:
        db.close()

    token = create_access_token(user_id)
    response = client.get(
        f"/api/v1/organizations/{org_b_id}/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 403


def test_participant_answer_requires_participant_auth(client):
    response = client.post(
        "/api/v1/sessions/missing-session/answer",
        json={"selected_option_id": "missing-option"},
    )
    assert response.status_code == 401


def test_competition_creation_is_scoped_to_membership(client):
    db = SessionLocal()
    try:
        user = User(email="owner@example.com", full_name="Owner",
                    password_hash=hash_password("test-password"))
        org = Organization(name="Owned Org", slug="owned-org",
                           contact_email="owned@example.com", status="active")
        db.add_all([user, org])
        db.flush()
        db.add(Membership(organization_id=org.id, user_id=user.id, role="owner"))
        db.commit()
        user_id = user.id
        org_id = org.id
    finally:
        db.close()

    token = create_access_token(user_id)
    response = client.post(
        f"/api/v1/organizations/{org_id}/competitions",
        headers={"Authorization": f"Bearer {token}"},
        json={"title": "Tenant Test", "description": "Scoped", "question_time_limit": 30},
    )
    assert response.status_code == 201


def test_admin_cannot_promote_members_to_owner(client):
    db = SessionLocal()
    try:
        admin = User(email="tenant-admin@example.com", full_name="Tenant Admin",
                     password_hash=hash_password("test-password"))
        member = User(email="tenant-member@example.com", full_name="Tenant Member",
                      password_hash=hash_password("test-password"))
        owner = User(email="tenant-owner@example.com", full_name="Tenant Owner",
                     password_hash=hash_password("test-password"))
        org = Organization(name="Role Org", slug="role-org",
                           contact_email="role@example.com", status="active")
        db.add_all([admin, member, owner, org])
        db.flush()
        db.add_all([
            Membership(organization_id=org.id, user_id=admin.id, role="admin"),
            Membership(organization_id=org.id, user_id=member.id, role="viewer"),
            Membership(organization_id=org.id, user_id=owner.id, role="owner"),
        ])
        db.flush()
        member_membership = db.query(Membership).filter_by(
            organization_id=org.id, user_id=member.id
        ).one()
        db.commit()
        org_id = org.id
        admin_id = admin.id
        member_membership_id = member_membership.id
    finally:
        db.close()

    admin_headers = {"Authorization": f"Bearer {create_access_token(admin_id)}"}
    response = client.patch(
        f"/api/v1/organizations/{org_id}/members/{member_membership_id}",
        headers=admin_headers,
        json={"role": "owner"},
    )
    assert response.status_code == 403


def test_suspended_organization_cannot_mutate_competitions(client):
    db = SessionLocal()
    try:
        owner = User(email="suspended-owner@example.com", full_name="Suspended Owner",
                     password_hash=hash_password("test-password"))
        org = Organization(name="Suspended Org", slug="suspended-org",
                           contact_email="suspended@example.com", status="active")
        db.add_all([owner, org])
        db.flush()
        db.add(Membership(organization_id=org.id, user_id=owner.id, role="owner"))
        comp = Competition(
            organization_id=org.id,
            title="Suspended Comp",
            competition_code="SUSPEND",
            status="draft",
            created_by=owner.id,
        )
        db.add(comp)
        org.status = "suspended"
        db.commit()
        org_id = org.id
        owner_id = owner.id
        comp_id = comp.id
    finally:
        db.close()

    headers = {"Authorization": f"Bearer {create_access_token(owner_id)}"}
    response = client.patch(
        f"/api/v1/organizations/{org_id}/competitions/{comp_id}",
        headers=headers,
        json={"title": "Blocked Mutation"},
    )
    assert response.status_code == 403
