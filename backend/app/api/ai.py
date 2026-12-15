from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Body, Depends, Header, HTTPException, Request, UploadFile
from pydantic import ValidationError
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.ai.extractor import DocumentExtractionError, extract_from_text, extract_from_upload
from app.ai.registry import list_provider_statuses
from app.ai.schemas import AIGenerationConfig
from app.ai.service import (
    approve_draft_into_question_bank,
    run_generation_job,
    validate_draft_integrity,
)
from app.core.config import settings
from app.core.dependencies import current_user, get_db, organization_membership
from app.core.rate_limit import rate_limit
from app.models import (
    AIGenerationDraft,
    AIGenerationJob,
    AIUsageLog,
    Competition,
    Membership,
    Organization,
)
from app.schemas import AIDraftApproveRequest, AIDraftUpdate, AIGenerationApproveAllRequest
from app.services.audit import record_audit

ai_router = APIRouter(prefix="/ai", tags=["AI Question Generation"])

EDITOR_ROLES = {"owner", "admin", "editor"}


def _resolve_organization_id(
    db: Session,
    user,
    organization_id: Optional[str] = None,
    header_org_id: Optional[str] = None,
    roles: set[str] | None = None,
) -> str:
    if organization_id and header_org_id and organization_id != header_org_id:
        raise HTTPException(400, "Conflicting organization_id in request and X-Organization-ID header")

    target_org_id = organization_id or header_org_id
    if not target_org_id:
        memberships = db.query(Membership).filter_by(user_id=user.id, is_active=True).all()
        if not memberships:
            raise HTTPException(403, "You do not belong to any organization")
        if len(memberships) > 1:
            raise HTTPException(400, "organization_id is required when belonging to multiple organizations")
        target_org_id = memberships[0].organization_id

    organization_membership(target_org_id, user, db, roles=roles)
    org = db.get(Organization, target_org_id)
    if not org or org.status != "active":
        raise HTTPException(403, "Organization is not active")
    return target_org_id


def _assert_job_access(
    db: Session,
    job_id: str,
    user,
    roles: set[str] | None = None,
    organization_id: Optional[str] = None,
    header_org_id: Optional[str] = None,
) -> AIGenerationJob:
    if organization_id and header_org_id and organization_id != header_org_id:
        raise HTTPException(400, "Conflicting organization_id in request and X-Organization-ID header")
    explicit_org_id = organization_id or header_org_id
    job = db.get(AIGenerationJob, job_id)
    if not job:
        raise HTTPException(404, "AI generation job not found")
    if explicit_org_id and explicit_org_id != job.organization_id:
        raise HTTPException(403, "You do not have access to this organization")
    organization_membership(job.organization_id, user, db, roles=roles)
    org = db.get(Organization, job.organization_id)
    if not org or org.status != "active":
        raise HTTPException(403, "Organization is not active")
    return job


def _assert_draft_access(
    db: Session,
    draft_id: str,
    user,
    roles: set[str] | None = None,
    organization_id: Optional[str] = None,
    header_org_id: Optional[str] = None,
) -> AIGenerationDraft:
    if organization_id and header_org_id and organization_id != header_org_id:
        raise HTTPException(400, "Conflicting organization_id in request and X-Organization-ID header")
    explicit_org_id = organization_id or header_org_id
    draft = db.get(AIGenerationDraft, draft_id)
    if not draft:
        raise HTTPException(404, "AI generation draft not found")
    if explicit_org_id and explicit_org_id != draft.organization_id:
        raise HTTPException(403, "You do not have access to this organization")
    organization_membership(draft.organization_id, user, db, roles=roles)
    org = db.get(Organization, draft.organization_id)
    if not org or org.status != "active":
        raise HTTPException(403, "Organization is not active")
    return draft


def _serialize_draft(d: AIGenerationDraft) -> dict:
    return {
        "id": d.id,
        "job_id": d.job_id,
        "organization_id": d.organization_id,
        "question_text": d.question_text,
        "options": d.options_json,
        "correct_option": d.correct_option,
        "explanation": d.explanation,
        "difficulty": d.difficulty,
        "topic": d.topic,
        "cognitive_level": d.cognitive_level,
        "source_reference": d.source_reference,
        "review_status": d.review_status,
        "admin_edits": d.admin_edits_json,
        "saved_question_id": d.saved_question_id,
        "created_at": d.created_at,
        "reviewed_at": d.reviewed_at,
    }


def _serialize_job(job: AIGenerationJob, include_drafts: bool = False) -> dict:
    data = {
        "id": job.id,
        "organization_id": job.organization_id,
        "created_by": job.created_by,
        "provider": job.provider,
        "model": job.model,
        "is_mock": job.is_mock,
        "status": job.status,
        "config": job.config_json,
        "source_metadata": job.source_metadata_json,
        "requested_count": job.requested_count,
        "generated_count": job.generated_count,
        "error_message": job.error_message,
        "input_tokens": job.input_tokens,
        "output_tokens": job.output_tokens,
        "estimated_cost_usd": job.estimated_cost_usd,
        "duration_ms": job.duration_ms,
        "created_at": job.created_at,
        "completed_at": job.completed_at,
    }
    if include_drafts:
        data["drafts"] = [_serialize_draft(d) for d in job.drafts]
    return data


def _parse_bool(val, default: bool = True) -> bool:
    if val is None:
        return default
    if isinstance(val, bool):
        return val
    return str(val).strip().lower() in {"1", "true", "yes", "on"}


@ai_router.get("/providers")
def get_ai_providers(user=Depends(current_user)):
    return list_provider_statuses()


@ai_router.get("/usage")
def get_ai_usage(
    organization_id: Optional[str] = None,
    x_organization_id: Optional[str] = Header(default=None, alias="X-Organization-ID"),
    limit: int = 50,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    org_id = _resolve_organization_id(db, user, organization_id, x_organization_id)
    logs = (
        db.query(AIUsageLog)
        .filter_by(organization_id=org_id)
        .order_by(AIUsageLog.created_at.desc())
        .limit(min(limit, 200))
        .all()
    )
    totals = db.query(
        func.count(AIUsageLog.id),
        func.coalesce(func.sum(AIUsageLog.requested_questions), 0),
        func.coalesce(func.sum(AIUsageLog.generated_questions), 0),
        func.sum(AIUsageLog.input_tokens),
        func.sum(AIUsageLog.output_tokens),
        func.sum(AIUsageLog.estimated_cost_usd),
    ).filter_by(organization_id=org_id).one()

    return {
        "organization_id": org_id,
        "summary": {
            "total_jobs": totals[0],
            "total_requested_questions": int(totals[1] or 0),
            "total_generated_questions": int(totals[2] or 0),
            "total_input_tokens": int(totals[3]) if totals[3] is not None else None,
            "total_output_tokens": int(totals[4]) if totals[4] is not None else None,
            "total_estimated_cost_usd": float(totals[5]) if totals[5] is not None else None,
        },
        "logs": [
            {
                "id": log.id,
                "job_id": log.job_id,
                "provider": log.provider,
                "model": log.model,
                "is_mock": log.is_mock,
                "requested_questions": log.requested_questions,
                "generated_questions": log.generated_questions,
                "input_tokens": log.input_tokens,
                "output_tokens": log.output_tokens,
                "estimated_cost_usd": log.estimated_cost_usd,
                "duration_ms": log.duration_ms,
                "status": log.status,
                "created_at": log.created_at,
            }
            for log in logs
        ],
    }


@ai_router.post(
    "/generations",
    status_code=201,
    dependencies=[Depends(rate_limit("ai_generate", settings.rate_limit_ai_generate_per_minute))],
)
async def create_generation_job(
    request: Request,
    organization_id: Optional[str] = None,
    x_organization_id: Optional[str] = Header(default=None, alias="X-Organization-ID"),
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    content_type = (request.headers.get("content-type") or "").lower()
    uploaded_file: UploadFile | None = None
    raw_source_text: str | None = None
    source_name: str = "Pasted text"

    if "multipart/form-data" in content_type or "application/x-www-form-urlencoded" in content_type:
        form = await request.form()
        form_org_id = form.get("organization_id")
        resolved_param_org = str(form_org_id) if form_org_id else organization_id
        org_id = _resolve_organization_id(db, user, resolved_param_org, x_organization_id, roles=EDITOR_ROLES)

        maybe_file = form.get("file")
        if maybe_file is not None and hasattr(maybe_file, "read"):
            uploaded_file = maybe_file
        raw_source_text = str(form.get("source_text") or form.get("content") or "").strip() or None
        source_name = str(form.get("source_name") or "Pasted text")[:300]
        raw_config = {
            "question_count": form.get("question_count") or 10,
            "topic": str(form.get("topic") or "General"),
            "difficulty": str(form.get("difficulty") or "mixed"),
            "language": str(form.get("language") or "English"),
            "include_explanations": _parse_bool(form.get("include_explanations"), True),
            "cognitive_level": str(form.get("cognitive_level") or "mixed"),
            "provider": str(form.get("provider")).strip() if form.get("provider") else None,
        }
    else:
        try:
            body = await request.json()
        except Exception:
            raise HTTPException(400, "Invalid JSON request body")
        if not isinstance(body, dict):
            raise HTTPException(400, "Request body must be a JSON object")

        body_org_id = body.get("organization_id")
        org_id = _resolve_organization_id(db, user, body_org_id or organization_id, x_organization_id, roles=EDITOR_ROLES)
        raw_source_text = body.get("source_text") or body.get("content")
        source_name = str(body.get("source_name") or "Pasted text")[:300]
        raw_config = {
            "question_count": body.get("question_count", 10),
            "topic": body.get("topic", "General"),
            "difficulty": body.get("difficulty", "mixed"),
            "language": body.get("language", "English"),
            "include_explanations": body.get("include_explanations", True),
            "cognitive_level": body.get("cognitive_level", "mixed"),
            "provider": body.get("provider"),
        }

    try:
        config = AIGenerationConfig.model_validate(raw_config)
    except ValidationError as exc:
        raise HTTPException(422, exc.errors())

    try:
        if uploaded_file is not None:
            file_bytes = await uploaded_file.read(settings.ai_max_file_size_bytes + 1)
            if len(file_bytes) > settings.ai_max_file_size_bytes:
                max_mb = round(settings.ai_max_file_size_bytes / (1024 * 1024), 2)
                raise DocumentExtractionError(f"Uploaded file exceeds maximum allowed size of {max_mb} MB")
            extracted = extract_from_upload(uploaded_file.filename, uploaded_file.content_type, file_bytes)
        elif raw_source_text:
            extracted = extract_from_text(raw_source_text, source_name=source_name)
        else:
            raise HTTPException(422, "Provide either source_text/content or an uploaded .pdf, .txt, or .md file")
    except DocumentExtractionError as exc:
        raise HTTPException(422, str(exc)) from exc

    job = await run_generation_job(db, org_id, user.id, extracted, config)
    return _serialize_job(job, include_drafts=True)


@ai_router.get("/generations")
def list_generation_jobs(
    organization_id: Optional[str] = None,
    x_organization_id: Optional[str] = Header(default=None, alias="X-Organization-ID"),
    limit: int = 30,
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    org_id = _resolve_organization_id(db, user, organization_id, x_organization_id)
    jobs = (
        db.query(AIGenerationJob)
        .filter_by(organization_id=org_id)
        .order_by(AIGenerationJob.created_at.desc())
        .limit(min(limit, 100))
        .all()
    )
    return [_serialize_job(j, include_drafts=False) for j in jobs]


@ai_router.get("/generations/{generation_id}")
def get_generation_job(
    generation_id: str,
    organization_id: Optional[str] = None,
    x_organization_id: Optional[str] = Header(default=None, alias="X-Organization-ID"),
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    job = _assert_job_access(db, generation_id, user, organization_id=organization_id, header_org_id=x_organization_id)
    return _serialize_job(job, include_drafts=True)


@ai_router.get("/generations/{generation_id}/drafts")
def get_generation_drafts(
    generation_id: str,
    review_status: Optional[str] = None,
    organization_id: Optional[str] = None,
    x_organization_id: Optional[str] = Header(default=None, alias="X-Organization-ID"),
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    job = _assert_job_access(db, generation_id, user, organization_id=organization_id, header_org_id=x_organization_id)
    query = db.query(AIGenerationDraft).filter_by(job_id=job.id, organization_id=job.organization_id)
    if review_status:
        query = query.filter_by(review_status=review_status)
    rows = query.order_by(AIGenerationDraft.created_at.asc(), AIGenerationDraft.id.asc()).all()
    return [_serialize_draft(d) for d in rows]


@ai_router.patch("/drafts/{draft_id}")
def update_draft(
    draft_id: str,
    data: AIDraftUpdate,
    organization_id: Optional[str] = None,
    x_organization_id: Optional[str] = Header(default=None, alias="X-Organization-ID"),
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    draft = _assert_draft_access(
        db, draft_id, user, roles=EDITOR_ROLES, organization_id=organization_id, header_org_id=x_organization_id
    )
    if draft.review_status == "approved":
        raise HTTPException(409, "Approved drafts are already saved to the question bank and cannot be edited here")

    edits: dict = dict(draft.admin_edits_json or {})
    if data.question_text is not None:
        draft.question_text = data.question_text.strip()
        edits["question_text"] = True
    if data.options is not None:
        draft.options_json = [o.model_dump() for o in data.options]
        edits["options"] = True
    if data.correct_option is not None:
        draft.correct_option = data.correct_option
        edits["correct_option"] = True
    if data.explanation is not None:
        draft.explanation = data.explanation
        edits["explanation"] = True
    if data.difficulty is not None:
        draft.difficulty = data.difficulty
        edits["difficulty"] = True
    if data.topic is not None:
        draft.topic = data.topic.strip()
        edits["topic"] = True
    if data.cognitive_level is not None:
        draft.cognitive_level = data.cognitive_level
        edits["cognitive_level"] = True
    if data.source_reference is not None:
        draft.source_reference = data.source_reference.strip()
        edits["source_reference"] = True

    validate_draft_integrity(draft)
    edits["last_edited_by"] = user.id
    edits["last_edited_at"] = datetime.now(timezone.utc).isoformat()
    draft.admin_edits_json = edits
    if draft.review_status == "rejected":
        draft.review_status = "pending"
    db.commit()
    db.refresh(draft)
    return _serialize_draft(draft)


@ai_router.post("/drafts/{draft_id}/approve")
def approve_draft(
    draft_id: str,
    data: AIDraftApproveRequest | None = Body(default=None),
    organization_id: Optional[str] = None,
    x_organization_id: Optional[str] = Header(default=None, alias="X-Organization-ID"),
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    draft = _assert_draft_access(
        db, draft_id, user, roles=EDITOR_ROLES, organization_id=organization_id, header_org_id=x_organization_id
    )
    if draft.review_status == "approved":
        raise HTTPException(409, "Draft is already approved and saved to the question bank")
    if draft.review_status == "rejected":
        raise HTTPException(409, "Rejected drafts must be edited or restored before approval")

    competition = None
    if data and data.competition_id:
        competition = (
            db.query(Competition)
            .filter_by(id=data.competition_id, organization_id=draft.organization_id, is_archived=False)
            .first()
        )
        if not competition:
            raise HTTPException(404, "Competition not found in this organization")

    question = approve_draft_into_question_bank(
        db,
        draft,
        reviewer_id=user.id,
        competition=competition,
        time_limit_seconds=data.time_limit_seconds if data else None,
    )
    db.commit()
    db.refresh(draft)
    return {
        "draft": _serialize_draft(draft),
        "question_id": question.id,
        "attached_competition_id": competition.id if competition else None,
    }


@ai_router.post("/drafts/{draft_id}/reject")
def reject_draft(
    draft_id: str,
    organization_id: Optional[str] = None,
    x_organization_id: Optional[str] = Header(default=None, alias="X-Organization-ID"),
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    draft = _assert_draft_access(
        db, draft_id, user, roles=EDITOR_ROLES, organization_id=organization_id, header_org_id=x_organization_id
    )
    if draft.review_status == "approved":
        raise HTTPException(409, "Approved drafts cannot be rejected")
    draft.review_status = "rejected"
    draft.reviewed_at = datetime.now(timezone.utc)
    draft.reviewed_by = user.id
    record_audit(
        db,
        "user",
        user.id,
        "ai.draft_rejected",
        "ai_generation_draft",
        draft.id,
        organization_id=draft.organization_id,
    )
    db.commit()
    db.refresh(draft)
    return _serialize_draft(draft)


@ai_router.post("/generations/{generation_id}/approve-all")
def approve_all_drafts(
    generation_id: str,
    data: AIGenerationApproveAllRequest | None = Body(default=None),
    organization_id: Optional[str] = None,
    x_organization_id: Optional[str] = Header(default=None, alias="X-Organization-ID"),
    db: Session = Depends(get_db),
    user=Depends(current_user),
):
    job = _assert_job_access(
        db, generation_id, user, roles=EDITOR_ROLES, organization_id=organization_id, header_org_id=x_organization_id
    )
    competition = None
    if data and data.competition_id:
        competition = (
            db.query(Competition)
            .filter_by(id=data.competition_id, organization_id=job.organization_id, is_archived=False)
            .first()
        )
        if not competition:
            raise HTTPException(404, "Competition not found in this organization")

    query = db.query(AIGenerationDraft).filter_by(job_id=job.id, organization_id=job.organization_id)
    if data and data.draft_ids:
        query = query.filter(AIGenerationDraft.id.in_(data.draft_ids))
    else:
        query = query.filter_by(review_status="pending")

    drafts = query.order_by(AIGenerationDraft.created_at.asc()).all()
    if not drafts:
        raise HTTPException(400, "No eligible drafts found to approve")

    question_ids: list[str] = []
    skipped: list[dict] = []
    for d in drafts:
        if d.review_status != "pending":
            skipped.append({"draft_id": d.id, "reason": f"status is {d.review_status}"})
            continue
        try:
            with db.begin_nested():
                q = approve_draft_into_question_bank(
                    db,
                    d,
                    reviewer_id=user.id,
                    competition=competition,
                    time_limit_seconds=data.time_limit_seconds if data else None,
                )
                question_ids.append(q.id)
        except HTTPException as exc:
            skipped.append({"draft_id": d.id, "reason": exc.detail})

    db.commit()
    return {
        "generation_id": job.id,
        "approved_count": len(question_ids),
        "skipped_count": len(skipped),
        "question_ids": question_ids,
        "skipped": skipped,
        "attached_competition_id": competition.id if competition else None,
    }
