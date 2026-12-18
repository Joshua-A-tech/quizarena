from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Body, Depends, Header, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.dependencies import (
    current_user,
    get_db,
    optional_token_payload,
    organization_membership,
)
from app.core.observability import metrics
from app.core.rate_limit import rate_limit
from app.core.security import (
    create_ws_ticket,
    decode_token,
    ensure_utc,
    hash_token,
    new_participant_token,
)
from app.db.tenant import set_tenant_context
from app.models import (
    Competition,
    CompetitionQuestion,
    CompetitionSession,
    Membership,
    Organization,
    Participant,
    ParticipantAnswer,
    ParticipantScore,
    Question,
    ScoreEvent,
    SessionEvent,
    SessionQuestionSnapshot,
    User,
)
from app.realtime.manager import manager
from app.schemas import AnswerSubmit, ParticipantRegister, SessionCreate, WSTicketRequest
from app.services.audit import record_audit
from app.services.scoring import calculate_score
from app.services.sessions import (
    advance_session_state,
    append_session_event,
    create_session_snapshots,
    get_session_snapshots,
    question_released_payload,
)

participants = APIRouter(prefix="/public/competitions", tags=["Participants"])
sessions = APIRouter(prefix="/sessions", tags=["Live sessions"])


def participant_from_token(token: str, db: Session) -> Participant:
    hashed = hash_token(token)
    participant = db.query(Participant).filter_by(token_hash=hashed).first()
    if not participant:
        raise HTTPException(401, "Invalid participant token")
    if participant.token_revoked_at:
        raise HTTPException(401, "Participant token revoked")
    expires_at = ensure_utc(participant.token_expires_at)
    reg_at = ensure_utc(participant.registered_at)
    now = datetime.now(timezone.utc)
    if (
        (expires_at and now > expires_at)
        or (reg_at and now > reg_at + timedelta(hours=settings.participant_token_expire_hours))
    ):
        raise HTTPException(401, "Participant token expired")
    return participant


def participant_token(
    participant_token: str | None = None,
    x_participant_token: str | None = Header(default=None, alias="X-Participant-Token"),
) -> str:
    token = x_participant_token or participant_token
    if not token:
        raise HTTPException(401, "Participant authentication required")
    return token


def optional_participant_token(
    participant_token: str | None = None,
    x_participant_token: str | None = Header(default=None, alias="X-Participant-Token"),
) -> str | None:
    return x_participant_token or participant_token


def _leaderboard_rows(db: Session, session_id: str) -> list[dict]:
    rows = (
        db.query(ParticipantScore, Participant.display_name)
        .join(Participant, Participant.id == ParticipantScore.participant_id)
        .filter(ParticipantScore.session_id == session_id)
        .order_by(
            ParticipantScore.total_points.desc(),
            ParticipantScore.correct_answers.desc(),
            ParticipantScore.longest_streak.desc(),
            ParticipantScore.total_response_time_ms.asc(),
        )
        .all()
    )
    return [
        {
            "rank": i + 1,
            "display_name": name,
            "points": score.total_points,
            "correct_answers": score.correct_answers,
            "current_streak": score.current_streak,
            "longest_streak": score.longest_streak,
        }
        for i, (score, name) in enumerate(rows)
    ]


@participants.get("/{competition_code}")
def public_competition(competition_code: str, db: Session = Depends(get_db)):
    set_tenant_context(db, None)
    comp = db.query(Competition).filter_by(
        competition_code=competition_code.upper(), status="published", is_archived=False
    ).first()
    if not comp:
        raise HTTPException(404, "Competition not found or unavailable")
    organization = db.get(Organization, comp.organization_id)
    if not organization or organization.status != "active":
        raise HTTPException(404, "Competition not found or unavailable")
    session = (
        db.query(CompetitionSession)
        .filter_by(competition_id=comp.id)
        .order_by(CompetitionSession.started_at.desc().nullslast(), CompetitionSession.id.desc())
        .first()
    )
    return {
        "title": comp.title,
        "code": comp.competition_code,
        "status": comp.status,
        "session_id": session.id if session else None,
        "session_status": session.status if session else None,
    }


def _participant_reconnect_payload(
    db: Session,
    participant: Participant,
    competition: Competition,
    session: CompetitionSession | None,
) -> dict:
    score = None
    rank = None
    if session:
        score_row = db.query(ParticipantScore).filter_by(
            session_id=session.id,
            participant_id=participant.id,
        ).first()
        if score_row:
            leaderboard = _leaderboard_rows(db, session.id)
            rank_row = next(
                (row for row in leaderboard if row["display_name"] == participant.display_name),
                None,
            )
            rank = rank_row["rank"] if rank_row else None
            score = {
                "total_points": score_row.total_points,
                "correct_answers": score_row.correct_answers,
                "current_streak": score_row.current_streak,
                "longest_streak": score_row.longest_streak,
            }
    return {
        "participant_id": participant.id,
        "display_name": participant.display_name,
        "participant_token": None,
        "session_id": session.id if session else None,
        "session_status": session.status if session else None,
        "reconnected": True,
        "score": score,
        "rank": rank,
    }


@participants.post(
    "/{competition_code}/register",
    status_code=201,
    dependencies=[Depends(rate_limit("participant_register", settings.rate_limit_register_per_minute))],
)
def register_participant(competition_code: str, data: ParticipantRegister, db: Session = Depends(get_db)):
    set_tenant_context(db, None)
    comp = db.query(Competition).filter_by(
        competition_code=competition_code.upper(), status="published", is_archived=False
    ).first()
    if not comp:
        raise HTTPException(404, "Competition not found or unavailable")
    organization = db.get(Organization, comp.organization_id)
    if not organization or organization.status != "active":
        raise HTTPException(404, "Competition not found or unavailable")
    clean_name = data.display_name.strip()
    if len(clean_name) < 2:
        raise HTTPException(422, "Display name must be at least 2 characters")
    session = (
        db.query(CompetitionSession)
        .filter_by(competition_id=comp.id)
        .order_by(CompetitionSession.started_at.desc().nullslast(), CompetitionSession.id.desc())
        .first()
    )
    if data.participant_token:
        try:
            participant = participant_from_token(data.participant_token, db)
        except HTTPException as exc:
            raise exc
        if participant.competition_id != comp.id or participant.organization_id != comp.organization_id:
            raise HTTPException(403, "Participant token does not belong to this competition")
        payload = _participant_reconnect_payload(db, participant, comp, session)
        payload["participant_token"] = data.participant_token
        payload["reconnected"] = True
        return payload

    existing = db.query(Participant).filter(
        Participant.competition_id == comp.id,
        func.lower(Participant.display_name) == clean_name.lower(),
    ).first()
    if existing:
        raise HTTPException(
            409,
            "That display name is already registered. Use the participant recovery token from this browser "
            "or ask the organizer to verify your identity.",
        )
    raw_token = new_participant_token()
    participant = Participant(
        organization_id=comp.organization_id,
        competition_id=comp.id,
        display_name=clean_name,
        token_hash=hash_token(raw_token),
        token_expires_at=datetime.now(timezone.utc) + timedelta(hours=settings.participant_token_expire_hours),
    )
    db.add(participant)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That display name is already registered")
    db.commit()
    db.refresh(participant)
    return {
        "participant_id": participant.id,
        "display_name": participant.display_name,
        "participant_token": raw_token,
        "session_id": session.id if session else None,
        "session_status": session.status if session else None,
        "reconnected": False,
    }


@participants.post(
    "/{competition_code}/reconnect",
    dependencies=[Depends(rate_limit("participant_register", settings.rate_limit_register_per_minute))],
)
def reconnect_participant(
    competition_code: str,
    participant_token: str = Depends(participant_token),
    db: Session = Depends(get_db),
):
    set_tenant_context(db, None)
    comp = db.query(Competition).filter_by(
        competition_code=competition_code.upper(),
        status="published",
        is_archived=False,
    ).first()
    if not comp:
        raise HTTPException(404, "Competition not found or unavailable")
    participant = participant_from_token(participant_token, db)
    if participant.competition_id != comp.id or participant.organization_id != comp.organization_id:
        raise HTTPException(403, "Participant token does not belong to this competition")
    session = (
        db.query(CompetitionSession)
        .filter_by(competition_id=comp.id)
        .order_by(CompetitionSession.started_at.desc().nullslast(), CompetitionSession.id.desc())
        .first()
    )
    payload = _participant_reconnect_payload(db, participant, comp, session)
    payload["participant_token"] = participant_token
    return payload


@sessions.post("/competitions/{competition_id}/create")
def create_session(
    competition_id: str,
    organization_id: str,
    data: SessionCreate | None = Body(default=None),
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    comp = db.query(Competition).filter_by(
        id=competition_id, organization_id=organization_id, status="published", is_archived=False
    ).first()
    if not comp:
        raise HTTPException(404, "Published competition not found")
    session = CompetitionSession(
        organization_id=organization_id,
        competition_id=comp.id,
        auto_advance=data.auto_advance if data else False,
    )
    db.add(session)
    db.flush()
    create_session_snapshots(db, session)
    record_audit(db, "user", user.id, "session.created", "session", session.id, organization_id=organization_id)
    db.commit()
    db.refresh(session)
    return session


@sessions.post("/{session_id}/start")
async def start_session(session_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    organization_membership(session.organization_id, user, db, {"owner", "admin", "editor"})
    if session.status not in {"waiting", "paused"}:
        raise HTTPException(409, "Session cannot be started")

    snapshots = create_session_snapshots(db, session)
    if not snapshots:
        raise HTTPException(400, "Competition has no questions")

    now = datetime.now(timezone.utc)
    first = snapshots[0]
    session.status = "live"
    session.started_at = session.started_at or now
    session.paused_at = None
    session.current_question_index = 0
    session.current_question_id = first.question_id
    session.question_started_at = now
    session.question_deadline = now + timedelta(seconds=first.time_limit_seconds)

    started_event = append_session_event(db, session, "session.started", {"status": "live"})
    released_event = append_session_event(db, session, "question.released", question_released_payload(session, first, now))
    record_audit(db, "user", user.id, "session.started", "session", session.id, organization_id=session.organization_id)
    metrics.inc("sessions_started")
    db.commit()

    await manager.broadcast(session_id, started_event)
    await manager.broadcast(session_id, released_event)
    return {
        "session_id": session.id,
        "status": session.status,
        "question_id": session.current_question_id,
        "deadline": session.question_deadline,
    }


@sessions.post("/{session_id}/pause")
async def pause_session(session_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    organization_membership(session.organization_id, user, db, {"owner", "admin", "editor"})
    if session.status != "live":
        raise HTTPException(409, "Only a live session can be paused")
    now = datetime.now(timezone.utc)
    session.status = "paused"
    session.paused_at = now
    paused_event = append_session_event(db, session, "session.paused", {"paused_at": now.isoformat()})
    record_audit(db, "user", user.id, "session.paused", "session", session.id, organization_id=session.organization_id)
    db.commit()
    await manager.broadcast(session_id, paused_event)
    return {"session_id": session.id, "status": session.status, "paused_at": session.paused_at}


@sessions.post("/{session_id}/resume")
async def resume_session(session_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    organization_membership(session.organization_id, user, db, {"owner", "admin", "editor"})
    if session.status != "paused":
        raise HTTPException(409, "Only a paused session can be resumed")
    now = datetime.now(timezone.utc)
    paused_at = ensure_utc(session.paused_at)
    old_deadline = ensure_utc(session.question_deadline)
    remaining = timedelta(seconds=10)
    if paused_at and old_deadline and old_deadline > paused_at:
        remaining = old_deadline - paused_at
    session.status = "live"
    session.paused_at = None
    if session.current_question_id:
        session.question_deadline = now + remaining
    resumed_event = append_session_event(
        db,
        session,
        "session.resumed",
        {"deadline": session.question_deadline.isoformat() if session.question_deadline else None},
    )
    record_audit(db, "user", user.id, "session.resumed", "session", session.id, organization_id=session.organization_id)
    db.commit()
    await manager.broadcast(session_id, resumed_event)
    return {"session_id": session.id, "status": session.status, "deadline": session.question_deadline}


@sessions.post("/{session_id}/end")
async def end_session(session_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    organization_membership(session.organization_id, user, db, {"owner", "admin", "editor"})
    if session.status == "completed":
        raise HTTPException(409, "Session is already completed")
    now = datetime.now(timezone.utc)
    session.status = "completed"
    session.completed_at = now
    session.paused_at = None
    session.current_question_id = None
    session.question_started_at = None
    session.question_deadline = None
    done_event = append_session_event(db, session, "competition.completed", {"ended_early": True})
    record_audit(db, "user", user.id, "session.ended", "session", session.id, organization_id=session.organization_id)
    metrics.inc("sessions_completed")
    db.commit()
    await manager.broadcast(session_id, done_event)
    return {"session_id": session.id, "status": session.status}


@sessions.post("/{session_id}/advance")
async def advance_question(session_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    """Close the active question and reveal its answer, then release the next question."""
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    organization_membership(session.organization_id, user, db, {"owner", "admin", "editor"})
    result, events = advance_session_state(db, session, force=False)
    for ev in events:
        await manager.broadcast(session_id, ev)
    return result


@sessions.get("/{session_id}/state")
def session_state(
    session_id: str,
    p_token: str | None = Depends(optional_participant_token),
    db: Session = Depends(get_db),
):
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    total_questions = db.query(SessionQuestionSnapshot).filter_by(session_id=session_id).count()
    if total_questions == 0:
        total_questions = db.query(CompetitionQuestion).filter_by(competition_id=session.competition_id).count()
    participant_count = db.query(Participant).filter_by(competition_id=session.competition_id).count()
    answered_count = (
        db.query(ParticipantAnswer)
        .filter_by(session_id=session.id, question_id=session.current_question_id)
        .count()
        if session.current_question_id
        else 0
    )
    result = {
        "session_id": session.id,
        "competition_id": session.competition_id,
        "status": session.status,
        "current_question_index": session.current_question_index,
        "total_questions": total_questions,
        "participant_count": participant_count,
        "answered_count": answered_count,
        "question_deadline": ensure_utc(session.question_deadline),
        "server_time": datetime.now(timezone.utc),
        "auto_advance": session.auto_advance,
        "event_seq": session.event_seq or 0,
    }
    if p_token:
        try:
            participant = participant_from_token(p_token, db)
        except HTTPException:
            participant = None
        if participant and participant.competition_id == session.competition_id:
            score = db.query(ParticipantScore).filter_by(
                session_id=session.id,
                participant_id=participant.id,
            ).first()
            answer = None
            if session.current_question_id:
                answer = db.query(ParticipantAnswer).filter_by(
                    session_id=session.id,
                    participant_id=participant.id,
                    question_id=session.current_question_id,
                ).first()
            leaderboard = _leaderboard_rows(db, session.id)
            rank_row = next(
                (row for row in leaderboard if row["display_name"] == participant.display_name),
                None,
            )
            result["participant"] = {
                "participant_id": participant.id,
                "display_name": participant.display_name,
                "score": {
                    "total_points": score.total_points if score else 0,
                    "correct_answers": score.correct_answers if score else 0,
                    "current_streak": score.current_streak if score else 0,
                    "longest_streak": score.longest_streak if score else 0,
                },
                "rank": rank_row["rank"] if rank_row else None,
                "has_answered_current": answer is not None,
                "submitted_option_id": answer.selected_option_id if answer else None,
            }
    return result


@sessions.get("/{session_id}/participants")
def session_participants(session_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    organization_membership(session.organization_id, user, db)
    rows = (
        db.query(Participant)
        .filter_by(competition_id=session.competition_id, organization_id=session.organization_id)
        .order_by(Participant.registered_at.asc())
        .all()
    )
    return {
        "count": len(rows),
        "participants": [
            {"id": p.id, "display_name": p.display_name, "registered_at": p.registered_at}
            for p in rows
        ],
    }


@sessions.get("/{session_id}/question")
def current_question(
    session_id: str,
    p_token: str | None = Depends(optional_participant_token),
    user_payload: dict | None = Depends(optional_token_payload),
    db: Session = Depends(get_db),
):
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "No active question")

    authorized = False
    if p_token:
        p = participant_from_token(p_token, db)
        if p.competition_id == session.competition_id and p.organization_id == session.organization_id:
            authorized = True
    elif user_payload and user_payload.get("type") == "admin":
        user = db.get(User, user_payload.get("sub"))
        if user and user.is_active:
            membership = db.query(Membership).filter_by(
                organization_id=session.organization_id, user_id=user.id, is_active=True
            ).first()
            if membership:
                authorized = True

    if not authorized:
        raise HTTPException(401, "Participant or host authentication required")

    if session.status != "live" or not session.current_question_id:
        raise HTTPException(404, "No active question")

    snap = (
        db.query(SessionQuestionSnapshot)
        .filter_by(session_id=session.id, question_id=session.current_question_id)
        .first()
    )
    if snap:
        return {
            "session_id": session.id,
            "question_id": snap.question_id,
            "sequence": snap.sequence,
            "text": snap.question_text,
            "category": snap.category,
            "difficulty": snap.difficulty,
            "options": [{"id": o["id"], "text": o["text"]} for o in snap.options_json],
            "server_time": datetime.now(timezone.utc),
            "deadline": ensure_utc(session.question_deadline),
        }

    q = db.get(Question, session.current_question_id)
    return {
        "session_id": session.id,
        "question_id": q.id,
        "text": q.text,
        "options": [{"id": o.id, "text": o.text} for o in q.options],
        "server_time": datetime.now(timezone.utc),
        "deadline": ensure_utc(session.question_deadline),
    }


@sessions.post("/{session_id}/answer", dependencies=[Depends(rate_limit("submit_answer", settings.rate_limit_answer_per_minute))])
async def submit_answer(
    session_id: str,
    data: AnswerSubmit,
    participant_token: str = Depends(participant_token),
    db: Session = Depends(get_db),
):
    participant = participant_from_token(participant_token, db)
    set_tenant_context(db, participant.organization_id)
    session = db.get(CompetitionSession, session_id)
    if not session or session.organization_id != participant.organization_id or session.competition_id != participant.competition_id:
        raise HTTPException(404, "Session not found")
    if session.status != "live" or not session.current_question_id:
        raise HTTPException(409, "No active question")

    now = datetime.now(timezone.utc)
    deadline = ensure_utc(session.question_deadline)
    if deadline and now > deadline:
        raise HTTPException(409, "Question deadline has passed")

    snap = (
        db.query(SessionQuestionSnapshot)
        .filter_by(session_id=session.id, question_id=session.current_question_id)
        .first()
    )
    time_limit_seconds = 20
    is_correct = False
    if snap:
        opt = next((o for o in snap.options_json if o["id"] == data.selected_option_id), None)
        if not opt:
            raise HTTPException(422, "Invalid answer option")
        is_correct = bool(opt.get("is_correct"))
        time_limit_seconds = snap.time_limit_seconds
    else:
        from app.models import QuestionOption
        option = db.query(QuestionOption).filter_by(
            id=data.selected_option_id,
            question_id=session.current_question_id,
            organization_id=participant.organization_id,
        ).first()
        if not option:
            raise HTTPException(422, "Invalid answer option")
        is_correct = bool(option.is_correct)
        qlink = db.query(CompetitionQuestion).filter_by(
            competition_id=session.competition_id, question_id=session.current_question_id
        ).first()
        if qlink:
            time_limit_seconds = qlink.time_limit_seconds

    started_at = ensure_utc(session.question_started_at) or now
    elapsed_ms = max(0, int((now - started_at).total_seconds() * 1000))

    score_query = db.query(ParticipantScore).filter_by(session_id=session.id, participant_id=participant.id)
    if db.get_bind().dialect.name == "postgresql":
        score_query = score_query.with_for_update()
    prior = score_query.first()
    if not prior:
        prior = ParticipantScore(
            organization_id=participant.organization_id,
            session_id=session.id,
            participant_id=participant.id,
        )
        db.add(prior)
        db.flush()

    duplicate = db.query(ParticipantAnswer).filter_by(
        participant_id=participant.id, session_id=session.id, question_id=session.current_question_id
    ).first()
    if duplicate:
        raise HTTPException(409, "Answer already submitted")

    comp = db.get(Competition, session.competition_id)
    cfg = (comp.scoring_config if comp and comp.scoring_config else None) or {}
    score = calculate_score(
        is_correct,
        elapsed_ms,
        prior.current_streak,
        duration_seconds=time_limit_seconds,
        base_points=int(cfg.get("base", 10)),
        speed_max=int(cfg.get("speed_max", 5)),
        streak_step=int(cfg.get("streak_step", 2)),
        streak_cap=int(cfg.get("streak_cap", 10)),
    )

    answer = ParticipantAnswer(
        organization_id=participant.organization_id,
        participant_id=participant.id,
        session_id=session.id,
        question_id=session.current_question_id,
        selected_option_id=data.selected_option_id,
        is_correct=is_correct,
        response_time_ms=elapsed_ms,
        points_awarded=score["total"],
    )
    db.add(answer)
    db.flush()

    db.add(
        ScoreEvent(
            organization_id=participant.organization_id,
            session_id=session.id,
            participant_id=participant.id,
            question_id=session.current_question_id,
            answer_id=answer.id,
            base_points=score["base"],
            speed_points=score["speed"],
            streak_points=score["streak"],
            total_points=score["total"],
            streak_after=score["streak_after"],
        )
    )
    prior.total_points += score["total"]
    prior.correct_answers += int(is_correct)
    prior.current_streak = score["streak_after"]
    prior.longest_streak = max(prior.longest_streak, prior.current_streak)
    prior.total_response_time_ms += elapsed_ms if is_correct else 0

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Answer already submitted")
    metrics.inc("answers_submitted")
    return {"accepted": True, "message": "Answer received. Correctness and points are revealed when the question closes."}


@sessions.get("/{session_id}/my-answers")
def my_answers(
    session_id: str,
    participant_token: str = Depends(participant_token),
    db: Session = Depends(get_db),
):
    """Return a participant's graded results for questions that have already closed."""
    participant = participant_from_token(participant_token, db)
    session = db.get(CompetitionSession, session_id)
    if not session or session.competition_id != participant.competition_id:
        raise HTTPException(404, "Session not found")
    rows = (
        db.query(ParticipantAnswer)
        .filter_by(session_id=session_id, participant_id=participant.id)
        .all()
    )
    return [
        {
            "question_id": r.question_id,
            "selected_option_id": r.selected_option_id,
            # Do not reveal correctness while the question is still active.
            "is_correct": None if r.question_id == session.current_question_id else r.is_correct,
            "points_awarded": None if r.question_id == session.current_question_id else r.points_awarded,
            "response_time_ms": r.response_time_ms,
        }
        for r in rows
    ]


@sessions.get("/{session_id}/results")
def session_results(session_id: str, db: Session = Depends(get_db)):
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    if session.status != "completed":
        raise HTTPException(409, "Final results are available after the competition completes")
    return {"session_id": session_id, "status": session.status, "results": _leaderboard_rows(db, session_id)}


@sessions.get("/{session_id}/leaderboard")
def leaderboard(session_id: str, db: Session = Depends(get_db)):
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    return _leaderboard_rows(db, session_id)


@sessions.post("/{session_id}/ws-ticket", dependencies=[Depends(rate_limit("ws_ticket", settings.rate_limit_auth_per_minute))])
def issue_ws_ticket(
    session_id: str,
    data: WSTicketRequest | None = Body(default=None),
    p_token: str | None = Depends(optional_participant_token),
    user_payload: dict | None = Depends(optional_token_payload),
    db: Session = Depends(get_db),
):
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    role = data.role if data else "participant"

    if role == "participant":
        if not p_token:
            raise HTTPException(401, "Participant authentication required")
        participant = participant_from_token(p_token, db)
        if participant.competition_id != session.competition_id:
            raise HTTPException(403, "Participant does not belong to this session")
        ticket = create_ws_ticket(
            session.id, session.organization_id, "participant", participant.id, participant.display_name
        )
    elif role == "host":
        if not user_payload or user_payload.get("type") != "admin":
            raise HTTPException(401, "Host authentication required")
        user = db.get(User, user_payload.get("sub"))
        if not user or not user.is_active:
            raise HTTPException(401, "Invalid user")
        organization_membership(session.organization_id, user, db)
        ticket = create_ws_ticket(session.id, session.organization_id, "host", user.id, user.full_name)
    else:
        # Spectator access is allowed for published competitions.
        comp = db.get(Competition, session.competition_id)
        if not comp or comp.status != "published":
            raise HTTPException(403, "Session is not open to spectators")
        ticket = create_ws_ticket(session.id, session.organization_id, "spectator", "spectator", "Spectator")

    return {"ticket": ticket, "expires_in": settings.ws_ticket_expire_seconds}


async def handle_session_socket(
    websocket: WebSocket,
    session_id: str,
    ticket: str | None = None,
    participant_token: str | None = None,
    since_seq: int = 0,
):
    db = next(get_db())
    actor_type = "participant"
    current_seq = 0
    replay: list[dict] = []
    try:
        if ticket:
            try:
                payload = decode_token(ticket)
            except Exception:
                await websocket.close(code=4401)
                return
            if (
                payload.get("iss") != "quizarena"
                or payload.get("aud") != "ws_ticket"
                or payload.get("type") != "ws_ticket"
                or payload.get("session_id") != session_id
                or not payload.get("organization_id")
            ):
                await websocket.close(code=4403)
                return
            actor_type = payload.get("actor_type", "participant")
            set_tenant_context(db, payload["organization_id"])
            session = db.get(CompetitionSession, session_id)
            if not session or session.organization_id != payload["organization_id"]:
                await websocket.close(code=4403)
                return
        elif participant_token:
            try:
                participant = participant_from_token(participant_token, db)
            except HTTPException:
                await websocket.close(code=4401)
                return
            set_tenant_context(db, participant.organization_id)
            session = db.get(CompetitionSession, session_id)
            if not session or participant.competition_id != session.competition_id:
                await websocket.close(code=4403)
                return
        else:
            await websocket.close(code=4401)
            return

        current_seq = session.event_seq or 0
        if since_seq > 0:
            events = (
                db.query(SessionEvent)
                .filter(SessionEvent.session_id == session_id, SessionEvent.seq > since_seq)
                .order_by(SessionEvent.seq.asc())
                .all()
            )
            replay = [ev.payload_json for ev in events]
    finally:
        db.close()

    await manager.connect(session_id, websocket)
    try:
        await websocket.send_json({
            "type": "connected",
            "session_id": session_id,
            "actor_type": actor_type,
            "current_seq": current_seq,
        })
        for event in replay:
            await websocket.send_json(event)
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        await manager.disconnect(session_id, websocket)
