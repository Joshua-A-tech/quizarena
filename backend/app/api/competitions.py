import secrets
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.core.dependencies import current_user, get_db, organization_membership
from app.models import (
    Competition,
    CompetitionQuestion,
    CompetitionSession,
    Organization,
    Question,
    QuestionOption,
    SessionQuestionSnapshot,
)
from app.schemas import (
    AttachQuestion,
    CompetitionCreate,
    CompetitionUpdate,
    QuestionCreate,
    QuestionUpdate,
    ReorderQuestions,
)
from app.services.audit import record_audit

competitions = APIRouter(prefix="/organizations/{organization_id}/competitions", tags=["Competitions"])
questions = APIRouter(prefix="/organizations/{organization_id}/questions", tags=["Questions"])


def _serialize_question(q: Question) -> dict:
    # Omit correctness flags on Question API responses (see docs/SECURITY.md).
    return {
        "id": q.id,
        "organization_id": q.organization_id,
        "text": q.text,
        "category": q.category,
        "difficulty": q.difficulty,
        "explanation": q.explanation,
        "options": [{"id": o.id, "text": o.text} for o in q.options],
    }


def _serialize_competition(comp: Competition, question_count: int | None = None) -> dict:
    data = {
        "id": comp.id,
        "organization_id": comp.organization_id,
        "title": comp.title,
        "description": comp.description,
        "competition_code": comp.competition_code,
        "status": comp.status,
        "question_time_limit": comp.question_time_limit,
        "scoring_config": comp.scoring_config,
        "created_by": comp.created_by,
        "created_at": comp.created_at,
    }
    if question_count is not None:
        data["question_count"] = question_count
    return data


@competitions.post("", status_code=201)
def create_competition(
    organization_id: str,
    data: CompetitionCreate,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    org = db.get(Organization, organization_id)
    if not org or org.status != "active":
        raise HTTPException(403, "Organization is not active")
    code = secrets.token_hex(3).upper()
    scoring = data.scoring_config.model_dump() if data.scoring_config else {
        "base": 10, "speed_max": 5, "streak_step": 2, "streak_cap": 10
    }
    comp = Competition(
        organization_id=organization_id,
        title=data.title,
        description=data.description,
        competition_code=code,
        question_time_limit=data.question_time_limit,
        scoring_config=scoring,
        created_by=user.id,
    )
    db.add(comp)
    db.flush()
    record_audit(db, "user", user.id, "competition.created", "competition", comp.id, organization_id=organization_id)
    db.commit()
    db.refresh(comp)
    return _serialize_competition(comp, question_count=0)


@competitions.get("")
def list_competitions(organization_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db)
    comps = (
        db.query(Competition)
        .filter_by(organization_id=organization_id, is_archived=False)
        .order_by(Competition.title)
        .all()
    )
    counts = dict(
        db.query(CompetitionQuestion.competition_id, func.count(CompetitionQuestion.id))
        .filter_by(organization_id=organization_id)
        .group_by(CompetitionQuestion.competition_id)
        .all()
    )
    return [_serialize_competition(c, question_count=counts.get(c.id, 0)) for c in comps]


@competitions.get("/{competition_id}")
def get_competition(organization_id: str, competition_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db)
    comp = db.query(Competition).filter_by(id=competition_id, organization_id=organization_id, is_archived=False).first()
    if not comp:
        raise HTTPException(404, "Competition not found")
    links = (
        db.query(CompetitionQuestion, Question)
        .join(Question, Question.id == CompetitionQuestion.question_id)
        .filter(
            CompetitionQuestion.competition_id == comp.id,
            CompetitionQuestion.organization_id == organization_id,
        )
        .order_by(CompetitionQuestion.sequence)
        .all()
    )
    data = _serialize_competition(comp, question_count=len(links))
    data["questions"] = [
        {
            "competition_question_id": link.id,
            "question_id": q.id,
            "sequence": link.sequence,
            "time_limit_seconds": link.time_limit_seconds,
            "text": q.text,
            "category": q.category,
            "difficulty": q.difficulty,
        }
        for link, q in links
    ]
    return data


@competitions.patch("/{competition_id}")
def update_competition(
    organization_id: str,
    competition_id: str,
    data: CompetitionUpdate,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    comp = db.query(Competition).filter_by(id=competition_id, organization_id=organization_id, is_archived=False).first()
    if not comp:
        raise HTTPException(404, "Competition not found")
    if data.scoring_config is not None:
        has_active_or_done = (
            db.query(CompetitionSession)
            .filter(
                CompetitionSession.competition_id == comp.id,
                CompetitionSession.status.in_(["live", "paused", "completed"]),
            )
            .first()
        )
        if has_active_or_done:
            raise HTTPException(409, "Cannot change scoring configuration after a session has started")
        comp.scoring_config = data.scoring_config.model_dump()
    if data.title is not None:
        comp.title = data.title
    if data.description is not None:
        comp.description = data.description
    if data.question_time_limit is not None:
        comp.question_time_limit = data.question_time_limit
    record_audit(db, "user", user.id, "competition.updated", "competition", comp.id, organization_id=organization_id)
    db.commit()
    db.refresh(comp)
    return _serialize_competition(comp)


@competitions.delete("/{competition_id}")
def delete_competition(
    organization_id: str,
    competition_id: str,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    comp = db.query(Competition).filter_by(id=competition_id, organization_id=organization_id, is_archived=False).first()
    if not comp:
        raise HTTPException(404, "Competition not found")
    has_sessions = db.query(CompetitionSession).filter_by(competition_id=comp.id).first()
    if has_sessions:
        comp.is_archived = True
    else:
        db.delete(comp)
    record_audit(db, "user", user.id, "competition.deleted", "competition", comp.id, organization_id=organization_id)
    db.commit()
    return {"deleted": True, "archived": bool(has_sessions)}


@competitions.post("/{competition_id}/publish")
def publish_competition(
    organization_id: str,
    competition_id: str,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    comp = db.query(Competition).filter_by(id=competition_id, organization_id=organization_id, is_archived=False).first()
    if not comp:
        raise HTTPException(404, "Competition not found")
    count = db.query(CompetitionQuestion).filter_by(competition_id=comp.id, organization_id=organization_id).count()
    if count < 1:
        raise HTTPException(400, "Add at least one question before publishing")
    comp.status = "published"
    record_audit(db, "user", user.id, "competition.published", "competition", comp.id, organization_id=organization_id)
    db.commit()
    return {"status": comp.status}


@questions.post("", status_code=201)
def create_question(organization_id: str, data: QuestionCreate, db: Session = Depends(get_db), user=Depends(current_user)):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    if sum(1 for o in data.options if o.is_correct) != 1:
        raise HTTPException(422, "Exactly one option must be correct")
    q = Question(
        organization_id=organization_id,
        text=data.text,
        category=data.category,
        difficulty=data.difficulty,
        explanation=data.explanation,
    )
    db.add(q)
    db.flush()
    for option in data.options:
        db.add(QuestionOption(organization_id=organization_id, question_id=q.id, text=option.text, is_correct=option.is_correct))
    db.commit()
    db.refresh(q)
    return _serialize_question(q)


@questions.get("")
def list_questions(
    organization_id: str,
    category: str | None = None,
    difficulty: str | None = None,
    search: str | None = None,
    limit: int = 100,
    offset: int = 0,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db)
    query = db.query(Question).filter_by(organization_id=organization_id, is_archived=False)
    if category:
        query = query.filter(func.lower(Question.category) == category.lower())
    if difficulty:
        query = query.filter(Question.difficulty == difficulty)
    if search:
        query = query.filter(func.lower(Question.text).contains(search.lower()))
    rows = query.offset(max(offset, 0)).limit(min(limit, 200)).all()
    return [_serialize_question(q) for q in rows]


@questions.patch("/{question_id}")
def update_question(
    organization_id: str,
    question_id: str,
    data: QuestionUpdate,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    q = db.query(Question).filter_by(id=question_id, organization_id=organization_id, is_archived=False).first()
    if not q:
        raise HTTPException(404, "Question not found")
    if data.options is not None:
        if sum(1 for o in data.options if o.is_correct) != 1:
            raise HTTPException(422, "Exactly one option must be correct")
        q.options.clear()
        db.flush()
        for option in data.options:
            q.options.append(
                QuestionOption(organization_id=organization_id, question_id=q.id, text=option.text, is_correct=option.is_correct)
            )
    if data.text is not None:
        q.text = data.text
    if data.category is not None:
        q.category = data.category
    if data.difficulty is not None:
        q.difficulty = data.difficulty
    if data.explanation is not None:
        q.explanation = data.explanation
    db.commit()
    db.refresh(q)
    return _serialize_question(q)


@questions.delete("/{question_id}")
def delete_question(
    organization_id: str,
    question_id: str,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    q = db.query(Question).filter_by(id=question_id, organization_id=organization_id, is_archived=False).first()
    if not q:
        raise HTTPException(404, "Question not found")
    in_use = (
        db.query(CompetitionQuestion).filter_by(question_id=q.id).first() is not None
        or db.query(SessionQuestionSnapshot).filter_by(question_id=q.id).first() is not None
    )
    if in_use:
        q.is_archived = True
    else:
        db.delete(q)
    db.commit()
    return {"deleted": True, "archived": in_use}


@competitions.post("/{competition_id}/questions")
def attach_question(
    organization_id: str,
    competition_id: str,
    data: AttachQuestion,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    comp = db.query(Competition).filter_by(id=competition_id, organization_id=organization_id, is_archived=False).first()
    q = db.query(Question).filter_by(id=data.question_id, organization_id=organization_id, is_archived=False).first()
    if not comp or not q:
        raise HTTPException(404, "Competition or question not found in this organization")
    existing_sequences = [
        row.sequence
        for row in db.query(CompetitionQuestion.sequence)
        .filter_by(competition_id=comp.id, organization_id=organization_id)
        .all()
    ]
    seq = data.sequence if data.sequence is not None else max(existing_sequences, default=0) + 1
    if seq in existing_sequences:
        raise HTTPException(409, "Question sequence already exists")
    link = CompetitionQuestion(
        organization_id=organization_id,
        competition_id=comp.id,
        question_id=q.id,
        sequence=seq,
        time_limit_seconds=data.time_limit_seconds,
    )
    db.add(link)
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(409, "Question sequence already exists")
    return {"message": "Question attached", "id": link.id, "sequence": link.sequence}


@competitions.patch("/{competition_id}/questions/reorder")
def reorder_questions(
    organization_id: str,
    competition_id: str,
    data: ReorderQuestions,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    links = (
        db.query(CompetitionQuestion)
        .filter_by(competition_id=competition_id, organization_id=organization_id)
        .all()
    )
    by_id = {link.id: link for link in links}
    if set(data.competition_question_ids) != set(by_id.keys()) or len(data.competition_question_ids) != len(links):
        raise HTTPException(422, "Must provide the exact set of competition_question_ids")
    # Two-pass update avoids transient unique constraint collision on (competition_id, sequence).
    for idx, cq_id in enumerate(data.competition_question_ids, start=1):
        by_id[cq_id].sequence = 100000 + idx
    db.flush()
    for idx, cq_id in enumerate(data.competition_question_ids, start=1):
        by_id[cq_id].sequence = idx
    db.commit()
    return {"reordered": True}


@competitions.delete("/{competition_id}/questions/{competition_question_id}")
def detach_question(
    organization_id: str,
    competition_id: str,
    competition_question_id: str,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db, {"owner", "admin", "editor"})
    link = (
        db.query(CompetitionQuestion)
        .filter_by(id=competition_question_id, competition_id=competition_id, organization_id=organization_id)
        .first()
    )
    if not link:
        raise HTTPException(404, "Competition question link not found")
    db.delete(link)
    db.flush()
    remaining = (
        db.query(CompetitionQuestion)
        .filter_by(competition_id=competition_id, organization_id=organization_id)
        .order_by(CompetitionQuestion.sequence)
        .all()
    )
    for idx, item in enumerate(remaining, start=1):
        item.sequence = idx
    db.commit()
    return {"detached": True}


@competitions.get("/{competition_id}/sessions")
def list_competition_sessions(
    organization_id: str,
    competition_id: str,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    organization_membership(organization_id, user, db)
    rows = (
        db.query(CompetitionSession)
        .filter_by(organization_id=organization_id, competition_id=competition_id)
        .order_by(CompetitionSession.started_at.desc().nullslast(), CompetitionSession.id.desc())
        .all()
    )
    return rows
