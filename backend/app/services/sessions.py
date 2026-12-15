import asyncio
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.observability import metrics
from app.core.security import ensure_utc
from app.db.session import SessionLocal
from app.db.tenant import set_tenant_context
from app.models import (
    CompetitionQuestion,
    CompetitionSession,
    Participant,
    ParticipantAnswer,
    Question,
    SessionEvent,
    SessionQuestionSnapshot,
)


def create_session_snapshots(db: Session, session: CompetitionSession) -> list[SessionQuestionSnapshot]:
    """Freeze competition questions and options into immutable session snapshots."""
    existing = (
        db.query(SessionQuestionSnapshot)
        .filter_by(session_id=session.id, organization_id=session.organization_id)
        .order_by(SessionQuestionSnapshot.sequence)
        .all()
    )
    if existing:
        return existing

    links = (
        db.query(CompetitionQuestion)
        .filter_by(competition_id=session.competition_id, organization_id=session.organization_id)
        .order_by(CompetitionQuestion.sequence)
        .all()
    )
    snapshots: list[SessionQuestionSnapshot] = []
    for idx, link in enumerate(links, start=1):
        q = db.get(Question, link.question_id)
        if not q:
            continue
        snap = SessionQuestionSnapshot(
            organization_id=session.organization_id,
            session_id=session.id,
            question_id=q.id,
            sequence=idx,
            time_limit_seconds=link.time_limit_seconds,
            question_text=q.text,
            category=q.category,
            difficulty=q.difficulty,
            explanation=q.explanation,
            options_json=[{"id": o.id, "text": o.text, "is_correct": bool(o.is_correct)} for o in q.options],
        )
        db.add(snap)
        snapshots.append(snap)
    db.flush()
    return snapshots


def get_session_snapshots(db: Session, session_id: str) -> list[SessionQuestionSnapshot]:
    return (
        db.query(SessionQuestionSnapshot)
        .filter_by(session_id=session_id)
        .order_by(SessionQuestionSnapshot.sequence)
        .all()
    )


def append_session_event(
    db: Session,
    session: CompetitionSession,
    event_type: str,
    payload: dict,
) -> dict:
    session.event_seq = (session.event_seq or 0) + 1
    full_payload = {"type": event_type, "seq": session.event_seq, "session_id": session.id, **payload}
    db.add(
        SessionEvent(
            organization_id=session.organization_id,
            session_id=session.id,
            seq=session.event_seq,
            event_type=event_type,
            payload_json=full_payload,
        )
    )
    return full_payload


def question_released_payload(session: CompetitionSession, snap: SessionQuestionSnapshot, now: datetime) -> dict:
    return {
        "question_id": snap.question_id,
        "sequence": snap.sequence,
        "text": snap.question_text,
        "category": snap.category,
        "difficulty": snap.difficulty,
        "options": [{"id": o["id"], "text": o["text"]} for o in snap.options_json],
        "server_time": now.isoformat(),
        "deadline": ensure_utc(session.question_deadline).isoformat() if session.question_deadline else None,
        "time_limit_seconds": snap.time_limit_seconds,
    }


def advance_session_state(db: Session, session: CompetitionSession, force: bool = False) -> tuple[dict, list[dict]]:
    """Close current question, reveal answer, and release next question or complete session."""
    if db.get_bind().dialect.name == "postgresql":
        locked = db.query(CompetitionSession).filter_by(id=session.id).with_for_update().first()
        if locked:
            session = locked
    if session.status != "live" or not session.current_question_id:
        raise HTTPException(409, "There is no active question")

    now = datetime.now(timezone.utc)
    deadline = ensure_utc(session.question_deadline)
    if not force:
        participant_count = db.query(Participant).filter_by(
            organization_id=session.organization_id, competition_id=session.competition_id
        ).count()
        answered_count = db.query(ParticipantAnswer).filter_by(
            session_id=session.id, question_id=session.current_question_id
        ).count()
        if deadline and now < deadline and answered_count < participant_count:
            raise HTTPException(409, "Question is still open; wait for the deadline or all participants to answer")

    snapshots = create_session_snapshots(db, session)
    current_snap = next((s for s in snapshots if s.question_id == session.current_question_id), None)
    if current_snap:
        correct_opt = next((o for o in current_snap.options_json if o.get("is_correct")), None)
        reveal_data = {
            "question_id": current_snap.question_id,
            "correct_option_id": correct_opt["id"] if correct_opt else None,
            "explanation": current_snap.explanation,
        }
    else:
        q = db.get(Question, session.current_question_id)
        correct_opt = next((o for o in q.options if o.is_correct), None) if q else None
        reveal_data = {
            "question_id": session.current_question_id,
            "correct_option_id": correct_opt.id if correct_opt else None,
            "explanation": q.explanation if q else None,
        }

    events: list[dict] = []
    reveal_event = append_session_event(db, session, "answer.revealed", reveal_data)
    events.append(reveal_event)

    next_index = session.current_question_index + 1
    if next_index >= len(snapshots):
        session.status = "completed"
        session.completed_at = now
        session.current_question_id = None
        session.question_started_at = None
        session.question_deadline = None
        events.append(append_session_event(db, session, "competition.completed", {}))
        metrics.inc("sessions_completed")
        db.commit()
        return {"status": "completed", "reveal": reveal_event}, events

    next_snap = snapshots[next_index]
    session.current_question_index = next_index
    session.current_question_id = next_snap.question_id
    session.question_started_at = now
    session.question_deadline = now + timedelta(seconds=next_snap.time_limit_seconds)
    events.append(
        append_session_event(db, session, "question.released", question_released_payload(session, next_snap, now))
    )
    db.commit()
    return {
        "status": "live",
        "question_id": next_snap.question_id,
        "deadline": session.question_deadline,
        "reveal": reveal_event,
    }, events


async def auto_advance_due_sessions():
    """Find live auto_advance sessions whose deadline elapsed and advance them."""
    from app.realtime.manager import manager

    db = SessionLocal()
    to_broadcast: list[tuple[str, list[dict]]] = []
    try:
        set_tenant_context(db, None)
        now = datetime.now(timezone.utc)
        live_sessions = (
            db.query(CompetitionSession)
            .filter_by(status="live", auto_advance=True)
            .all()
        )
        for sess in live_sessions:
            deadline = ensure_utc(sess.question_deadline)
            if deadline and now >= deadline and sess.current_question_id:
                set_tenant_context(db, sess.organization_id)
                _, events = advance_session_state(db, sess, force=True)
                to_broadcast.append((sess.id, events))
    except Exception:
        db.rollback()
    finally:
        db.close()

    for session_id, events in to_broadcast:
        for ev in events:
            await manager.broadcast(session_id, ev)


async def auto_advance_loop():
    while True:
        await asyncio.sleep(settings.auto_advance_poll_interval_seconds)
        await auto_advance_due_sessions()
