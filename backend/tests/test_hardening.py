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
