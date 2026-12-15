import json
import time
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.ai.base import (
    AIProviderConfigError,
    AIProviderError,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
)
from app.ai.extractor import ExtractedDocument
from app.ai.prompts import PROMPT_VERSION
from app.ai.registry import get_provider
from app.ai.schemas import AIGeneratedQuestion, AIGenerationConfig
from app.core.config import settings
from app.core.observability import logger, metrics
from app.models import (
    AIGenerationDraft,
    AIGenerationJob,
    AIUsageLog,
    Competition,
    CompetitionQuestion,
    Question,
    QuestionOption,
)
from app.services.audit import record_audit


def _normalize_stem(text: str) -> str:
    return " ".join(text.lower().split())


def _allocate_counts(total: int, num_chunks: int) -> list[int]:
    if num_chunks <= 1:
        return [total]
    used_chunks = min(total, num_chunks)
    base, rem = divmod(total, used_chunks)
    return [base + (1 if i < rem else 0) for i in range(used_chunks)]


async def run_generation_job(
    db: Session,
    organization_id: str,
    user_id: str,
    extracted: ExtractedDocument,
    config: AIGenerationConfig,
) -> AIGenerationJob:
    if config.question_count > settings.ai_max_questions_per_generation:
        raise HTTPException(
            422,
            f"Requested question_count exceeds maximum allowed ({settings.ai_max_questions_per_generation})",
        )

    if config.provider and not settings.ai_allow_provider_override:
        if config.provider.lower() != settings.ai_default_provider.lower():
            raise HTTPException(403, "Provider override is disabled by platform configuration")

    active_jobs = (
        db.query(AIGenerationJob)
        .filter_by(organization_id=organization_id, status="processing")
        .count()
    )
    if active_jobs >= settings.ai_max_concurrent_jobs_per_org:
        raise HTTPException(429, "Too many concurrent AI generation jobs for this organization")

    since = datetime.now(timezone.utc) - timedelta(hours=24)
    requested_last_day = (
        db.query(func.coalesce(func.sum(AIUsageLog.requested_questions), 0))
        .filter(
            AIUsageLog.organization_id == organization_id,
            AIUsageLog.created_at >= since,
        )
        .scalar()
    )
    if int(requested_last_day or 0) + config.question_count > settings.ai_daily_question_limit_per_org:
        raise HTTPException(429, "Daily AI question-generation quota exceeded for this organization")

    try:
        provider = get_provider(config.provider)
    except AIProviderConfigError as exc:
        raise HTTPException(400, str(exc)) from exc

    source_meta = {
        "source_name": extracted.source_name,
        "mime_type": extracted.mime_type,
        "size_bytes": extracted.size_bytes,
        "page_count": extracted.page_count,
        "char_count": extracted.char_count,
        "chunk_count": len(extracted.chunks),
        "truncated": extracted.truncated,
        "prompt_version": PROMPT_VERSION,
        "extracted_preview": extracted.text[:1500],
    }

    job = AIGenerationJob(
        organization_id=organization_id,
        created_by=user_id,
        provider=provider.name,
        model=provider.model_name(),
        is_mock=provider.is_mock,
        status="processing",
        config_json=config.model_dump(),
        source_metadata_json=source_meta,
        requested_count=config.question_count,
        generated_count=0,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    started = time.perf_counter()
    counts = _allocate_counts(config.question_count, len(extracted.chunks))
    collected: list[AIGeneratedQuestion] = []
    seen_stems: set[str] = set()
    existing_stems: list[str] = []

    total_in_tokens: int | None = None
    total_out_tokens: int | None = None
    total_cost: float | None = None
    last_error: str | None = None

    for chunk, target_count in zip(extracted.chunks[: len(counts)], counts):
        if target_count <= 0:
            continue
        try:
            batch = await provider.generate_batch(
                chunk_text=chunk,
                count=target_count,
                config=config,
                source_name=extracted.source_name,
                existing_stems=existing_stems,
            )
            if batch.input_tokens is not None:
                total_in_tokens = (total_in_tokens or 0) + batch.input_tokens
            if batch.output_tokens is not None:
                total_out_tokens = (total_out_tokens or 0) + batch.output_tokens
            if batch.estimated_cost_usd is not None:
                total_cost = (total_cost or 0.0) + batch.estimated_cost_usd

            for q in batch.questions:
                norm = _normalize_stem(q.question)
                if norm in seen_stems:
                    continue
                seen_stems.add(norm)
                existing_stems.append(q.question)
                collected.append(q)
                if len(collected) >= config.question_count:
                    break
        except (AIProviderTimeoutError, AIProviderRateLimitError, AIProviderError) as exc:
            last_error = str(exc)
            break

        if len(collected) >= config.question_count:
            break

    duration_ms = int((time.perf_counter() - started) * 1000)

    for q in collected:
        db.add(
            AIGenerationDraft(
                job_id=job.id,
                organization_id=organization_id,
                question_text=q.question,
                options_json=[o.model_dump() for o in q.options],
                correct_option=q.correct_option,
                explanation=q.explanation,
                difficulty=q.difficulty,
                topic=q.topic,
                cognitive_level=q.cognitive_level,
                source_reference=q.source_reference,
                review_status="pending",
            )
        )

    if last_error and len(collected) == 0:
        job.status = "failed"
    elif last_error or len(collected) < config.question_count:
        job.status = "partially_completed" if len(collected) > 0 else "failed"
    else:
        job.status = "completed"

    job.generated_count = len(collected)
    job.error_message = last_error
    job.input_tokens = total_in_tokens
    job.output_tokens = total_out_tokens
    job.estimated_cost_usd = total_cost
    job.duration_ms = duration_ms
    job.completed_at = datetime.now(timezone.utc)

    db.add(
        AIUsageLog(
            organization_id=organization_id,
            job_id=job.id,
            provider=job.provider,
            model=job.model,
            is_mock=job.is_mock,
            requested_questions=job.requested_count,
            generated_questions=job.generated_count,
            input_tokens=total_in_tokens,
            output_tokens=total_out_tokens,
            estimated_cost_usd=total_cost,
            duration_ms=duration_ms,
            status=job.status,
        )
    )
    record_audit(
        db,
        "user",
        user_id,
        "ai.generation_finished",
        "ai_generation_job",
        job.id,
        organization_id=organization_id,
        metadata={"provider": job.provider, "model": job.model, "status": job.status, "generated_count": job.generated_count},
    )
    db.commit()
    db.refresh(job)

    metrics.inc(f"ai_generation_{job.status}")
    logger.info(
        json.dumps(
            {
                "event": "ai.generation",
                "organization_id": organization_id,
                "job_id": job.id,
                "provider": job.provider,
                "model": job.model,
                "is_mock": job.is_mock,
                "status": job.status,
                "requested": job.requested_count,
                "generated": job.generated_count,
                "duration_ms": duration_ms,
            }
        )
    )
    return job


def validate_draft_integrity(draft: AIGenerationDraft) -> None:
    if not draft.question_text or len(draft.question_text.strip()) < 5:
        raise HTTPException(422, "Draft question text must be at least 5 characters")
    options = draft.options_json or []
    if len(options) != 4:
        raise HTTPException(422, "Draft must have exactly 4 options")
    ids = [o.get("id") for o in options]
    texts = [(o.get("text") or "").strip().lower() for o in options]
    if set(ids) != {"A", "B", "C", "D"} or any(not t for t in texts) or len(set(texts)) != 4:
        raise HTTPException(422, "Draft must have 4 distinct non-empty options labeled A, B, C, D")
    if draft.correct_option not in {"A", "B", "C", "D"}:
        raise HTTPException(422, "Draft correct_option must be A, B, C, or D")


def approve_draft_into_question_bank(
    db: Session,
    draft: AIGenerationDraft,
    reviewer_id: str,
    competition: Competition | None = None,
    time_limit_seconds: int | None = None,
) -> Question:
    """Validate and save an AI draft into the organization's Question bank (and optionally attach to a competition)."""
    if draft.review_status == "approved" and draft.saved_question_id:
        existing_q = db.get(Question, draft.saved_question_id)
        if existing_q:
            return existing_q

    validate_draft_integrity(draft)

    duplicate_q = (
        db.query(Question)
        .filter(
            Question.organization_id == draft.organization_id,
            Question.is_archived.is_(False),
            func.lower(Question.text) == draft.question_text.strip().lower(),
        )
        .first()
    )
    if duplicate_q:
        raise HTTPException(409, "An identical question already exists in this organization's question bank")

    question = Question(
        organization_id=draft.organization_id,
        text=draft.question_text.strip(),
        category=(draft.topic or "General").strip()[:100],
        difficulty=draft.difficulty if draft.difficulty in {"easy", "medium", "hard"} else "medium",
        explanation=draft.explanation,
    )
    db.add(question)
    db.flush()

    for opt in draft.options_json:
        db.add(
            QuestionOption(
                organization_id=draft.organization_id,
                question_id=question.id,
                text=opt["text"].strip(),
                is_correct=(opt["id"] == draft.correct_option),
            )
        )

    draft.review_status = "approved"
    draft.saved_question_id = question.id
    draft.reviewed_at = datetime.now(timezone.utc)
    draft.reviewed_by = reviewer_id

    if competition is not None:
        existing_sequences = [
            row.sequence
            for row in db.query(CompetitionQuestion.sequence)
            .filter_by(competition_id=competition.id, organization_id=draft.organization_id)
            .all()
        ]
        next_seq = max(existing_sequences, default=0) + 1
        db.add(
            CompetitionQuestion(
                organization_id=draft.organization_id,
                competition_id=competition.id,
                question_id=question.id,
                sequence=next_seq,
                time_limit_seconds=time_limit_seconds or competition.question_time_limit or 30,
            )
        )

    record_audit(
        db,
        "user",
        reviewer_id,
        "ai.draft_approved",
        "question",
        question.id,
        organization_id=draft.organization_id,
        metadata={"draft_id": draft.id, "competition_id": competition.id if competition else None},
    )
    return question
