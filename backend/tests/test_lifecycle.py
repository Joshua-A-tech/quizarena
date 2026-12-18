from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models import PlatformUser, ScoreEvent


def _seed_platform_admin(email="super@example.com", password="super-secret-password"):
    db = SessionLocal()
    try:
        admin = PlatformUser(
            email=email,
            full_name="Super Admin",
            password_hash=hash_password(password),
            role="superadmin",
        )
        db.add(admin)
        db.commit()
        return admin.id
    finally:
        db.close()


def test_full_competition_lifecycle_with_snapshots_and_scoring(client):
    _seed_platform_admin()

    # Register organization
    reg = client.post(
        "/api/v1/organizations/register",
        json={
            "name": "Acme Quiz",
            "slug": "acme-quiz",
            "contact_email": "org@example.com",
            "owner_name": "Alice Owner",
            "owner_email": "alice@example.com",
            "password": "strong-password-123",
        },
    )
    assert reg.status_code == 201
    org_id = reg.json()["organization_id"]

    # Platform login & approve
    p_login = client.post(
        "/api/v1/auth/platform/login",
        json={"email": "super@example.com", "password": "super-secret-password"},
    )
    assert p_login.status_code == 200
    p_headers = {"Authorization": f"Bearer {p_login.json()['access_token']}"}

    approve = client.post(f"/api/v1/platform/organizations/{org_id}/approve", headers=p_headers)
    assert approve.status_code == 200
    assert approve.json()["status"] == "active"

    # Org login discovers organizations automatically
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "strong-password-123"},
    )
    assert login.status_code == 200
    assert login.json()["organizations"][0]["id"] == org_id
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    # Create two questions
    q1 = client.post(
        f"/api/v1/organizations/{org_id}/questions",
        headers=headers,
        json={
            "text": "Original Q1 text?",
            "category": "Science",
            "difficulty": "easy",
            "explanation": "Because Mars is red.",
            "options": [
                {"text": "Venus", "is_correct": False},
                {"text": "Mars", "is_correct": True},
                {"text": "Jupiter", "is_correct": False},
                {"text": "Mercury", "is_correct": False},
            ],
        },
    )
    assert q1.status_code == 201
    q1_id = q1.json()["id"]

    q2 = client.post(
        f"/api/v1/organizations/{org_id}/questions",
        headers=headers,
        json={
            "text": "Original Q2 text?",
            "options": [
                {"text": "3", "is_correct": False},
                {"text": "4", "is_correct": True},
                {"text": "5", "is_correct": False},
                {"text": "6", "is_correct": False},
            ],
        },
    )
    assert q2.status_code == 201
    q2_id = q2.json()["id"]

    # List questions includes options (without is_correct) and search filter works
    q_list = client.get(f"/api/v1/organizations/{org_id}/questions?search=Q1", headers=headers)
    assert q_list.status_code == 200
    assert len(q_list.json()) == 1
    assert len(q_list.json()[0]["options"]) == 4
    assert "is_correct" not in q_list.json()[0]["options"][0]

    # Create competition with custom scoring_config
    comp = client.post(
        f"/api/v1/organizations/{org_id}/competitions",
        headers=headers,
        json={
            "title": "Spring Championship",
            "description": "Annual trivia",
            "question_time_limit": 30,
            "scoring_config": {"base": 20, "speed_max": 10, "streak_step": 5, "streak_cap": 15},
        },
    )
    assert comp.status_code == 201
    comp_id = comp.json()["id"]
    comp_code = comp.json()["competition_code"]

    # Attach questions and reorder them (q2 first, q1 second -> then back)
    a1 = client.post(f"/api/v1/organizations/{org_id}/competitions/{comp_id}/questions", headers=headers, json={"question_id": q1_id, "time_limit_seconds": 30})
    a2 = client.post(f"/api/v1/organizations/{org_id}/competitions/{comp_id}/questions", headers=headers, json={"question_id": q2_id, "time_limit_seconds": 30})
    assert a1.status_code == 200 and a2.status_code == 200
    cq1_id, cq2_id = a1.json()["id"], a2.json()["id"]

    reorder = client.patch(
        f"/api/v1/organizations/{org_id}/competitions/{comp_id}/questions/reorder",
        headers=headers,
        json={"competition_question_ids": [cq2_id, cq1_id]},
    )
    assert reorder.status_code == 200
    comp_detail = client.get(f"/api/v1/organizations/{org_id}/competitions/{comp_id}", headers=headers)
    assert [q["question_id"] for q in comp_detail.json()["questions"]] == [q2_id, q1_id]

    # Reorder back so q1 is first
    client.patch(
        f"/api/v1/organizations/{org_id}/competitions/{comp_id}/questions/reorder",
        headers=headers,
        json={"competition_question_ids": [cq1_id, cq2_id]},
    )

    # Publish competition
    pub = client.post(f"/api/v1/organizations/{org_id}/competitions/{comp_id}/publish", headers=headers)
    assert pub.status_code == 200

    # Create session (freezes snapshots)
    sess = client.post(
        f"/api/v1/sessions/competitions/{comp_id}/create?organization_id={org_id}",
        headers=headers,
        json={"auto_advance": False},
    )
    assert sess.status_code == 200
    session_id = sess.json()["id"]

    # Mutate Q1 text AFTER session creation -> snapshot must stay "Original Q1 text?"
    upd_q1 = client.patch(
        f"/api/v1/organizations/{org_id}/questions/{q1_id}",
        headers=headers,
        json={"text": "Modified Q1 text after snapshot!"},
    )
    assert upd_q1.status_code == 200

    # Register two participants (case-insensitive duplicate rejected)
    p1 = client.post(f"/api/v1/public/competitions/{comp_code}/register", json={"display_name": "PlayerOne"})
    assert p1.status_code == 201
    p1_token = p1.json()["participant_token"]
    dup = client.post(f"/api/v1/public/competitions/{comp_code}/register", json={"display_name": "playerone"})
    assert dup.status_code == 409
    reconnected = client.post(
        f"/api/v1/public/competitions/{comp_code}/register",
        json={"display_name": "playerone", "participant_token": p1_token},
    )
    assert reconnected.status_code == 201
    assert reconnected.json()["participant_id"] == p1.json()["participant_id"]
    assert reconnected.json()["reconnected"] is True

    p2 = client.post(f"/api/v1/public/competitions/{comp_code}/register", json={"display_name": "PlayerTwo"})
    assert p2.status_code == 201
    p2_token = p2.json()["participant_token"]

    # Start session
    start = client.post(f"/api/v1/sessions/{session_id}/start", headers=headers)
    assert start.status_code == 200

    # Pause & Resume
    assert client.post(f"/api/v1/sessions/{session_id}/pause", headers=headers).status_code == 200
    assert client.post(f"/api/v1/sessions/{session_id}/resume", headers=headers).status_code == 200

    # Fetch active question -> verifies snapshot text is still "Original Q1 text?"
    q_active = client.get(f"/api/v1/sessions/{session_id}/question", headers={"X-Participant-Token": p1_token})
    assert q_active.status_code == 200
    assert q_active.json()["text"] == "Original Q1 text?"
    mars_opt = next(o["id"] for o in q_active.json()["options"] if o["text"] == "Mars")
    venus_opt = next(o["id"] for o in q_active.json()["options"] if o["text"] == "Venus")

    # Submit answers
    ans1 = client.post(
        f"/api/v1/sessions/{session_id}/answer",
        headers={"X-Participant-Token": p1_token},
        json={"selected_option_id": mars_opt},
    )
    assert ans1.status_code == 200
    # Duplicate answer rejected
    ans1_dup = client.post(
        f"/api/v1/sessions/{session_id}/answer",
        headers={"X-Participant-Token": p1_token},
        json={"selected_option_id": mars_opt},
    )
    assert ans1_dup.status_code == 409

    ans2 = client.post(
        f"/api/v1/sessions/{session_id}/answer",
        headers={"X-Participant-Token": p2_token},
        json={"selected_option_id": venus_opt},
    )
    assert ans2.status_code == 200

    # Both participants answered -> host can advance before deadline
    adv1 = client.post(f"/api/v1/sessions/{session_id}/advance", headers=headers)
    assert adv1.status_code == 200
    assert adv1.json()["reveal"]["correct_option_id"] == mars_opt

    # Check ScoreEvent ledger recorded custom scoring (base=20 + speed_max=10 = 30 for p1)
    db = SessionLocal()
    try:
        events = db.query(ScoreEvent).filter_by(session_id=session_id).all()
        assert len(events) == 2
        assert any(e.total_points == 30 and e.base_points == 20 for e in events)
    finally:
        db.close()

    # End session early and verify results
    end = client.post(f"/api/v1/sessions/{session_id}/end", headers=headers)
    assert end.status_code == 200
    results = client.get(f"/api/v1/sessions/{session_id}/results")
    assert results.status_code == 200
    assert results.json()["results"][0]["display_name"] == "PlayerOne"
    assert results.json()["results"][0]["points"] == 30

    # Verify audit logs recorded
    org_logs = client.get(f"/api/v1/organizations/{org_id}/audit-logs", headers=headers)
    assert org_logs.status_code == 200
    actions = {item["action"] for item in org_logs.json()}
    assert {"organization.registered", "organization.approved", "competition.published", "session.started", "session.ended"} <= actions
