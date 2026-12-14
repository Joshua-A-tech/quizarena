import asyncio
from datetime import datetime, timedelta, timezone
from app.core.security import create_access_token, hash_password
from app.db.session import SessionLocal
from app.models import CompetitionSession, Membership, Organization, User
from app.services.sessions import auto_advance_due_sessions


def _setup_live_session(auto_advance=False):
    db = SessionLocal()
    try:
        owner = User(email="host@example.com", full_name="Host", password_hash=hash_password("host-password-123"))
        org = Organization(name="RT Org", slug="rt-org", contact_email="rt@example.com", status="active")
        db.add_all([owner, org])
        db.flush()
        db.add(Membership(organization_id=org.id, user_id=owner.id, role="owner"))
        db.commit()
        return org.id, owner.id
    finally:
        db.close()


def test_websocket_tickets_broadcast_reconnect_replay_and_auto_advance(client):
    org_id, owner_id = _setup_live_session()
    headers = {"Authorization": f"Bearer {create_access_token(owner_id)}"}

    q1 = client.post(
        f"/api/v1/organizations/{org_id}/questions",
        headers=headers,
        json={
            "text": "Realtime Q1?",
            "options": [
                {"text": "A", "is_correct": True},
                {"text": "B", "is_correct": False},
                {"text": "C", "is_correct": False},
                {"text": "D", "is_correct": False},
            ],
        },
    ).json()
    q2 = client.post(
        f"/api/v1/organizations/{org_id}/questions",
        headers=headers,
        json={
            "text": "Realtime Q2?",
            "options": [
                {"text": "X", "is_correct": False},
                {"text": "Y", "is_correct": True},
                {"text": "Z", "is_correct": False},
                {"text": "W", "is_correct": False},
            ],
        },
    ).json()

    comp = client.post(
        f"/api/v1/organizations/{org_id}/competitions",
        headers=headers,
        json={"title": "WS Comp", "question_time_limit": 20},
    ).json()
    comp_id = comp["id"]
    comp_code = comp["competition_code"]

    client.post(f"/api/v1/organizations/{org_id}/competitions/{comp_id}/questions", headers=headers, json={"question_id": q1["id"], "time_limit_seconds": 20})
    client.post(f"/api/v1/organizations/{org_id}/competitions/{comp_id}/questions", headers=headers, json={"question_id": q2["id"], "time_limit_seconds": 20})
    client.post(f"/api/v1/organizations/{org_id}/competitions/{comp_id}/publish", headers=headers)

    sess = client.post(
        f"/api/v1/sessions/competitions/{comp_id}/create?organization_id={org_id}",
        headers=headers,
        json={"auto_advance": True},
    ).json()
    session_id = sess["id"]

    # Unauthenticated /question must fail
    assert client.get(f"/api/v1/sessions/{session_id}/question").status_code == 401

    p = client.post(f"/api/v1/public/competitions/{comp_code}/register", json={"display_name": "SocketPlayer"}).json()
    p_token = p["participant_token"]

    # Issue participant and spectator WS tickets
    p_ticket = client.post(
        f"/api/v1/sessions/{session_id}/ws-ticket",
        headers={"X-Participant-Token": p_token},
        json={"role": "participant"},
    )
    assert p_ticket.status_code == 200
    s_ticket = client.post(
        f"/api/v1/sessions/{session_id}/ws-ticket",
        json={"role": "spectator"},
    )
    assert s_ticket.status_code == 200

    # Connect participant over /ws/v1/sessions/{session_id}, start session, receive broadcast
    with client.websocket_connect(f"/ws/v1/sessions/{session_id}?ticket={p_ticket.json()['ticket']}") as ws:
        connected = ws.receive_json()
        assert connected["type"] == "connected"
        assert connected["actor_type"] == "participant"

        start = client.post(f"/api/v1/sessions/{session_id}/start", headers=headers)
        assert start.status_code == 200

        ev1 = ws.receive_json()
        ev2 = ws.receive_json()
        assert ev1["type"] == "session.started"
        assert ev2["type"] == "question.released"
        assert ev2["text"] == "Realtime Q1?"
        first_seq = ev1["seq"]

    # Reconnect with since_seq -> replays question.released (ev2) automatically
    with client.websocket_connect(
        f"/ws/v1/sessions/{session_id}?ticket={s_ticket.json()['ticket']}&since_seq={first_seq}"
    ) as ws_replay:
        conn2 = ws_replay.receive_json()
        assert conn2["actor_type"] == "spectator"
        replayed = ws_replay.receive_json()
        assert replayed["type"] == "question.released"
        assert replayed["text"] == "Realtime Q1?"

    # Simulate deadline passing -> submit_answer returns 409, and auto_advance_due_sessions advances to Q2
    db = SessionLocal()
    try:
        row = db.get(CompetitionSession, session_id)
        row.question_deadline = datetime.now(timezone.utc) - timedelta(seconds=2)
        db.commit()
    finally:
        db.close()

    late_ans = client.post(
        f"/api/v1/sessions/{session_id}/answer",
        headers={"X-Participant-Token": p_token},
        json={"selected_option_id": q1["options"][0]["id"]},
    )
    assert late_ans.status_code == 409

    asyncio.run(auto_advance_due_sessions())
    state = client.get(f"/api/v1/sessions/{session_id}/state").json()
    assert state["current_question_index"] == 1
    assert state["status"] == "live"


def test_observability_readiness_and_metrics(client):
    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["database"] is True

    m = client.get("/metrics")
    assert m.status_code == 200
    assert m.json()["http_requests_total"] >= 1
