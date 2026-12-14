import secrets
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, Header, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from app.core.dependencies import get_db, current_user, current_platform_user, organization_membership
from app.core.security import hash_password, verify_password, create_access_token, new_participant_token, hash_token, decode_token
from app.models import *
from app.schemas import *
from app.realtime.manager import manager
from app.services.scoring import calculate_score

api = APIRouter()
platform = APIRouter(prefix="/platform", tags=["Platform"])
organizations = APIRouter(prefix="/organizations", tags=["Organizations"])
auth = APIRouter(prefix="/auth", tags=["Authentication"])
competitions = APIRouter(prefix="/organizations/{organization_id}/competitions", tags=["Competitions"])
questions = APIRouter(prefix="/organizations/{organization_id}/questions", tags=["Questions"])
participants = APIRouter(prefix="/public/competitions", tags=["Participants"])
sessions = APIRouter(prefix="/sessions", tags=["Live sessions"])

@auth.post("/login")
def login(data: Login, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == data.email.lower()).first()
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Invalid email or password")
    return {"access_token": create_access_token(user.id), "token_type": "bearer"}

@auth.post("/platform/login")
def platform_login(data: Login, db: Session = Depends(get_db)):
    user = db.query(PlatformUser).filter(func.lower(PlatformUser.email) == data.email.lower()).first()
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Invalid platform credentials")
    return {"access_token": create_access_token(user.id, "platform"), "token_type": "bearer"}

@organizations.post("/register", status_code=201)
def register_organization(data: OrganizationCreate, db: Session = Depends(get_db)):
    if db.query(Organization).filter((Organization.slug == data.slug) | (func.lower(Organization.contact_email) == data.contact_email.lower())).first():
        raise HTTPException(409, "Organization slug or contact email already exists")
    if db.query(User).filter(func.lower(User.email) == data.owner_email.lower()).first():
        raise HTTPException(409, "Owner email already registered; sign in and request an invitation instead")
    org = Organization(name=data.name, slug=data.slug, contact_email=data.contact_email, status="pending")
    user = User(email=data.owner_email.lower(), full_name=data.owner_name, password_hash=hash_password(data.password))
    db.add_all([org, user]); db.flush()
    db.add(Membership(organization_id=org.id, user_id=user.id, role="owner"))
    db.commit()
    return {"organization_id": org.id, "status": org.status, "message": "Organization registered; awaiting platform approval"}

@platform.get("/organizations")
def list_organizations(db: Session = Depends(get_db), admin=Depends(current_platform_user)):
    return db.query(Organization).order_by(Organization.created_at.desc()).all()

@platform.post("/organizations/{organization_id}/approve")
def approve_organization(organization_id: str, db: Session = Depends(get_db), admin=Depends(current_platform_user)):
    org = db.get(Organization, organization_id)
    if not org: raise HTTPException(404, "Organization not found")
    org.status = "active"; db.commit()
    return {"organization_id": org.id, "status": org.status}

@platform.post("/organizations/{organization_id}/suspend")
def suspend_organization(organization_id: str, db: Session = Depends(get_db), admin=Depends(current_platform_user)):
    org = db.get(Organization, organization_id)
    if not org: raise HTTPException(404, "Organization not found")
    org.status = "suspended"; db.commit()
    return {"organization_id": org.id, "status": org.status}

@organizations.get("/{organization_id}/me")
def organization_me(organization_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    membership = organization_membership(organization_id, user, db)
    org = db.get(Organization, organization_id)
    if not org or org.status != "active": raise HTTPException(403, "Organization is not active")
    return {"organization": org, "role": membership.role, "user": {"id": user.id, "email": user.email, "full_name": user.full_name}}

@competitions.post("", status_code=201)
def create_competition(organization_id: str, data: CompetitionCreate, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    org = db.get(Organization, organization_id)
    if not org or org.status != "active": raise HTTPException(403, "Organization is not active")
    code = secrets.token_hex(3).upper()
    comp = Competition(organization_id=organization_id, title=data.title, description=data.description,
                       competition_code=code, question_time_limit=data.question_time_limit, created_by=user.id)
    db.add(comp); db.commit(); db.refresh(comp)
    return comp

@competitions.get("")
def list_competitions(organization_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db)
    return db.query(Competition).filter_by(organization_id=organization_id).order_by(Competition.title).all()

@competitions.get("/{competition_id}")
def get_competition(organization_id: str, competition_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db)
    comp = db.query(Competition).filter_by(id=competition_id, organization_id=organization_id).first()
    if not comp: raise HTTPException(404, "Competition not found")
    return comp

@competitions.post("/{competition_id}/publish")
def publish_competition(organization_id: str, competition_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    comp = db.query(Competition).filter_by(id=competition_id, organization_id=organization_id).first()
    if not comp: raise HTTPException(404, "Competition not found")
    count = db.query(CompetitionQuestion).filter_by(competition_id=comp.id, organization_id=organization_id).count()
    if count < 1: raise HTTPException(400, "Add at least one question before publishing")
    comp.status = "published"; db.commit()
    return {"status": comp.status}

@questions.post("", status_code=201)
def create_question(organization_id: str, data: QuestionCreate, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    if sum(1 for o in data.options if o.is_correct) != 1:
        raise HTTPException(422, "Exactly one option must be correct")
    q = Question(organization_id=organization_id, text=data.text, category=data.category,
                 difficulty=data.difficulty, explanation=data.explanation)
    db.add(q); db.flush()
    for option in data.options:
        db.add(QuestionOption(organization_id=organization_id, question_id=q.id, text=option.text, is_correct=option.is_correct))
    db.commit(); db.refresh(q)
    return {"id": q.id, "text": q.text, "category": q.category, "difficulty": q.difficulty,
            "options": [{"id": o.id, "text": o.text} for o in q.options]}

@questions.get("")
def list_questions(organization_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db)
    return db.query(Question).filter_by(organization_id=organization_id).all()

@competitions.post("/{competition_id}/questions")
def attach_question(organization_id: str, competition_id: str, data: AttachQuestion, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    comp = db.query(Competition).filter_by(id=competition_id, organization_id=organization_id).first()
    q = db.query(Question).filter_by(id=data.question_id, organization_id=organization_id).first()
    if not comp or not q: raise HTTPException(404, "Competition or question not found in this organization")
    existing_sequences = [
        row.sequence for row in db.query(CompetitionQuestion.sequence).filter_by(
            competition_id=comp.id, organization_id=organization_id
        ).all()
    ]
    next_sequence = max(existing_sequences, default=0) + 1
    link = CompetitionQuestion(organization_id=organization_id, competition_id=comp.id, question_id=q.id,
                               sequence=next_sequence, time_limit_seconds=data.time_limit_seconds)
    db.add(link)
    try: db.commit()
    except Exception:
        db.rollback(); raise HTTPException(409, "Question sequence already exists")
    return {"message": "Question attached", "id": link.id}

@participants.get("/{competition_code}")
def public_competition(competition_code: str, db: Session = Depends(get_db)):
    comp = db.query(Competition).filter_by(competition_code=competition_code.upper(), status="published").first()
    if not comp: raise HTTPException(404, "Competition not found or unavailable")
    session = db.query(CompetitionSession).filter_by(competition_id=comp.id).order_by(
        CompetitionSession.started_at.desc().nullslast(),
        CompetitionSession.id.desc()
    ).first()
    return {
        "title": comp.title,
        "code": comp.competition_code,
        "status": comp.status,
        "session_id": session.id if session else None,
        "session_status": session.status if session else None,
    }

@participants.post("/{competition_code}/register", status_code=201)
def register_participant(competition_code: str, data: ParticipantRegister, db: Session = Depends(get_db)):
    comp = db.query(Competition).filter_by(competition_code=competition_code.upper(), status="published").first()
    if not comp: raise HTTPException(404, "Competition not found or unavailable")
    existing = db.query(Participant).filter(
        Participant.competition_id == comp.id,
        func.lower(Participant.display_name) == data.display_name.lower()
    ).first()
    if existing: raise HTTPException(409, "That display name is already registered")
    raw_token = new_participant_token()
    participant = Participant(organization_id=comp.organization_id, competition_id=comp.id,
                              display_name=data.display_name.strip(), token_hash=hash_token(raw_token))
    db.add(participant); db.flush()
    session = db.query(CompetitionSession).filter_by(competition_id=comp.id).order_by(
        CompetitionSession.started_at.desc().nullslast(),
        CompetitionSession.id.desc()
    ).first()
    db.commit(); db.refresh(participant)
    return {
        "participant_id": participant.id,
        "display_name": participant.display_name,
        "participant_token": raw_token,
        "session_id": session.id if session else None,
        "session_status": session.status if session else None,
    }

def participant_from_token(token: str, db: Session):
    hashed = hash_token(token)
    participant = db.query(Participant).filter_by(token_hash=hashed).first()
    if not participant: raise HTTPException(401, "Invalid participant token")
    return participant

def participant_token(
    participant_token: str | None = None,
    x_participant_token: str | None = Header(default=None, alias="X-Participant-Token"),
):
    token = x_participant_token or participant_token
    if not token:
        raise HTTPException(401, "Participant authentication required")
    return token

@sessions.post("/{session_id}/start")
def start_session(session_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    session = db.get(CompetitionSession, session_id)
    if not session: raise HTTPException(404, "Session not found")
    organization_membership(session.organization_id, user, db, {"owner", "admin", "editor"})
    if session.status not in {"waiting", "paused"}: raise HTTPException(409, "Session cannot be started")
    comp = db.query(Competition).filter_by(id=session.competition_id, organization_id=session.organization_id).first()
    links = db.query(CompetitionQuestion).filter_by(competition_id=comp.id).order_by(CompetitionQuestion.sequence).all()
    if not links: raise HTTPException(400, "Competition has no questions")
    now = datetime.now(timezone.utc)
    session.status = "live"; session.started_at = session.started_at or now
    session.current_question_index = 0
    session.current_question_id = links[0].question_id
    session.question_started_at = now
    session.question_deadline = now + timedelta(seconds=links[0].time_limit_seconds)
    db.commit()
    return {"session_id": session.id, "status": session.status, "question_id": session.current_question_id,
            "deadline": session.question_deadline}

@sessions.post("/competitions/{competition_id}/create")
def create_session(competition_id: str, organization_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    comp = db.query(Competition).filter_by(id=competition_id, organization_id=organization_id, status="published").first()
    if not comp: raise HTTPException(404, "Published competition not found")
    session = CompetitionSession(organization_id=organization_id, competition_id=comp.id)
    db.add(session); db.commit(); db.refresh(session)
    return session

@sessions.get("/{session_id}/question")
def current_question(session_id: str, db: Session = Depends(get_db)):
    session = db.get(CompetitionSession, session_id)
    if not session or session.status != "live" or not session.current_question_id:
        raise HTTPException(404, "No active question")
    q = db.get(Question, session.current_question_id)
    return {"session_id": session.id, "question_id": q.id, "text": q.text,
            "options": [{"id": o.id, "text": o.text} for o in q.options],
            "deadline": session.question_deadline}

@sessions.post("/{session_id}/answer")
async def submit_answer(session_id: str, data: AnswerSubmit,
                        participant_token: str = Depends(participant_token),
                        db: Session = Depends(get_db)):
    participant = participant_from_token(participant_token, db)
    session = db.get(CompetitionSession, session_id)
    if not session or session.organization_id != participant.organization_id or session.competition_id != participant.competition_id:
        raise HTTPException(404, "Session not found")
    if session.status != "live" or not session.current_question_id:
        raise HTTPException(409, "No active question")
    now = datetime.now(timezone.utc)
    deadline = session.question_deadline
    if deadline and now > deadline:
        raise HTTPException(409, "Question deadline has passed")
    option = db.query(QuestionOption).filter_by(id=data.selected_option_id, question_id=session.current_question_id,
                                                organization_id=participant.organization_id).first()
    if not option: raise HTTPException(422, "Invalid answer option")
    qlink = db.query(CompetitionQuestion).filter_by(competition_id=session.competition_id,
                                                    question_id=session.current_question_id).first()
    elapsed_ms = int((now - session.question_started_at).total_seconds() * 1000)
    prior = db.query(ParticipantScore).filter_by(session_id=session.id, participant_id=participant.id).first()
    if not prior:
        prior = ParticipantScore(organization_id=participant.organization_id, session_id=session.id, participant_id=participant.id)
        db.add(prior); db.flush()
    duplicate = db.query(ParticipantAnswer).filter_by(participant_id=participant.id, session_id=session.id,
                                                      question_id=session.current_question_id).first()
    if duplicate: raise HTTPException(409, "Answer already submitted")
    score = calculate_score(option.is_correct, elapsed_ms, prior.current_streak,
                            qlink.time_limit_seconds if qlink else 30)
    answer = ParticipantAnswer(organization_id=participant.organization_id, participant_id=participant.id,
                               session_id=session.id, question_id=session.current_question_id,
                               selected_option_id=option.id, is_correct=option.is_correct,
                               response_time_ms=elapsed_ms, points_awarded=score["total"])
    prior.total_points += score["total"]
    prior.correct_answers += int(option.is_correct)
    prior.current_streak = score["streak_after"]
    prior.longest_streak = max(prior.longest_streak, prior.current_streak)
    prior.total_response_time_ms += elapsed_ms if option.is_correct else 0
    db.add(answer)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Answer already submitted")
    return {"accepted": True, "message": "Answer received. Correctness and points are revealed when the question closes."}

@sessions.post("/{session_id}/advance")
async def advance_question(session_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    """Close the active question and reveal its answer, then release the next question."""
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    organization_membership(session.organization_id, user, db, {"owner", "admin", "editor"})
    if session.status != "live" or not session.current_question_id:
        raise HTTPException(409, "There is no active question")
    now = datetime.now(timezone.utc)
    deadline = session.question_deadline
    # SQLite may return naive datetimes; normalize only for comparison in development.
    if deadline and deadline.tzinfo is None:
        deadline = deadline.replace(tzinfo=timezone.utc)
    participant_count = db.query(Participant).filter_by(
        organization_id=session.organization_id, competition_id=session.competition_id
    ).count()
    answered_count = db.query(ParticipantAnswer).filter_by(
        session_id=session.id, question_id=session.current_question_id
    ).count()
    if deadline and now < deadline and answered_count < participant_count:
        raise HTTPException(409, "Question is still open; wait for the deadline or all participants to answer")

    current_question = db.get(Question, session.current_question_id)
    correct = next((o for o in current_question.options if o.is_correct), None)
    reveal = {
        "type": "answer.revealed",
        "session_id": session.id,
        "question_id": current_question.id,
        "correct_option_id": correct.id if correct else None,
        "explanation": current_question.explanation,
    }
    links = db.query(CompetitionQuestion).filter_by(
        organization_id=session.organization_id, competition_id=session.competition_id
    ).order_by(CompetitionQuestion.sequence).all()
    next_index = session.current_question_index + 1
    if next_index >= len(links):
        session.status = "completed"
        session.completed_at = now
        session.current_question_id = None
        session.question_started_at = None
        session.question_deadline = None
        db.commit()
        await manager.broadcast(session_id, reveal)
        await manager.broadcast(session_id, {"type": "competition.completed", "session_id": session_id})
        return {"status": "completed", "reveal": reveal}

    next_link = links[next_index]
    next_question = db.get(Question, next_link.question_id)
    session.current_question_index = next_index
    session.current_question_id = next_question.id
    session.question_started_at = now
    session.question_deadline = now + timedelta(seconds=next_link.time_limit_seconds)
    db.commit()
    await manager.broadcast(session_id, reveal)
    await manager.broadcast(session_id, {
        "type": "question.released",
        "session_id": session_id,
        "question_id": next_question.id,
        "text": next_question.text,
        "options": [{"id": o.id, "text": o.text} for o in next_question.options],
        "server_time": now.isoformat(),
        "deadline": session.question_deadline.isoformat(),
    })
    return {"status": "live", "question_id": next_question.id, "deadline": session.question_deadline, "reveal": reveal}

@sessions.get("/{session_id}/results")
def session_results(session_id: str, db: Session = Depends(get_db)):
    session = db.get(CompetitionSession, session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    if session.status != "completed":
        raise HTTPException(409, "Final results are available after the competition completes")
    rows = db.query(ParticipantScore, Participant.display_name).join(
        Participant, Participant.id == ParticipantScore.participant_id
    ).filter(ParticipantScore.session_id == session_id).order_by(
        ParticipantScore.total_points.desc(), ParticipantScore.correct_answers.desc(),
        ParticipantScore.longest_streak.desc(), ParticipantScore.total_response_time_ms.asc()
    ).all()
    return {"session_id": session_id, "status": session.status, "results": [
        {"rank": i+1, "display_name": name, "points": score.total_points,
         "correct_answers": score.correct_answers, "longest_streak": score.longest_streak}
        for i, (score, name) in enumerate(rows)
    ]}

@sessions.get("/{session_id}/leaderboard")
def leaderboard(session_id: str, db: Session = Depends(get_db)):
    session = db.get(CompetitionSession, session_id)
    if not session: raise HTTPException(404, "Session not found")
    rows = db.query(ParticipantScore, Participant.display_name).join(
        Participant, Participant.id == ParticipantScore.participant_id
    ).filter(ParticipantScore.session_id == session_id).order_by(
        ParticipantScore.total_points.desc(), ParticipantScore.correct_answers.desc(),
        ParticipantScore.longest_streak.desc(), ParticipantScore.total_response_time_ms.asc()
    ).all()
    return [{"rank": i+1, "display_name": name, "points": score.total_points,
             "correct_answers": score.correct_answers, "longest_streak": score.longest_streak}
            for i, (score, name) in enumerate(rows)]

@api.websocket("/ws/v1/sessions/{session_id}")
async def session_socket(websocket: WebSocket, session_id: str, participant_token: str | None = None):
    db = next(get_db())
    try:
        if not participant_token:
            await websocket.close(code=4401)
            return
        participant = participant_from_token(participant_token, db)
        session = db.get(CompetitionSession, session_id)
        if not session or participant.competition_id != session.competition_id:
            await websocket.close(code=4403)
            return
    finally:
        db.close()
    await manager.connect(session_id, websocket)
    try:
        await websocket.send_json({"type": "connected", "session_id": session_id})
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await manager.disconnect(session_id, websocket)

api.include_router(auth)
api.include_router(platform)
api.include_router(organizations)
api.include_router(competitions)
api.include_router(questions)
api.include_router(participants)
api.include_router(sessions)
