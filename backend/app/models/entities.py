import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    String, Boolean, DateTime, ForeignKey, ForeignKeyConstraint,
    Integer, Float, Text, UniqueConstraint, JSON
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base import Base


def now_utc():
    return datetime.now(timezone.utc)


class PlatformUser(Base):
    __tablename__ = "platform_users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(160))
    role: Mapped[str] = mapped_column(String(30), default="superadmin")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class Organization(Base):
    __tablename__ = "organizations"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(180))
    slug: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    contact_email: Mapped[str] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(30), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(160))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class Membership(Base):
    __tablename__ = "organization_memberships"
    __table_args__ = (UniqueConstraint("organization_id", "user_id", name="uq_membership_org_user"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    role: Mapped[str] = mapped_column(String(30), default="owner")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    subject_id: Mapped[str] = mapped_column(String(36), index=True)
    subject_type: Mapped[str] = mapped_column(String(20), default="admin")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    family_id: Mapped[str] = mapped_column(String(36), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    replaced_by_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class Competition(Base):
    __tablename__ = "competitions"
    __table_args__ = (
        UniqueConstraint("organization_id", "competition_code", name="uq_org_comp_code"),
        UniqueConstraint("organization_id", "id", name="uq_comp_org_id"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    competition_code: Mapped[str] = mapped_column(String(12), index=True)
    status: Mapped[str] = mapped_column(String(30), default="draft")
    question_time_limit: Mapped[int] = mapped_column(Integer, default=20)
    scoring_config: Mapped[dict] = mapped_column(
        JSON,
        default=lambda: {"base": 10, "speed_max": 5, "streak_step": 2, "streak_cap": 10},
    )
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False)
    questions: Mapped[list["CompetitionQuestion"]] = relationship(
        back_populates="competition",
        cascade="all, delete-orphan",
        foreign_keys="[CompetitionQuestion.competition_id]",
    )


class Question(Base):
    __tablename__ = "questions"
    __table_args__ = (UniqueConstraint("organization_id", "id", name="uq_question_org_id"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    text: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(100), default="General")
    difficulty: Mapped[str] = mapped_column(String(20), default="medium")
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False)
    options: Mapped[list["QuestionOption"]] = relationship(
        back_populates="question",
        cascade="all, delete-orphan",
        foreign_keys="[QuestionOption.question_id]",
    )


class QuestionOption(Base):
    __tablename__ = "question_options"
    __table_args__ = (
        UniqueConstraint("organization_id", "id", name="uq_qoption_org_id"),
        ForeignKeyConstraint(
            ["organization_id", "question_id"],
            ["questions.organization_id", "questions.id"],
            name="fk_qoption_org_question",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    question_id: Mapped[str] = mapped_column(ForeignKey("questions.id"), index=True)
    text: Mapped[str] = mapped_column(String(500))
    is_correct: Mapped[bool] = mapped_column(Boolean, default=False)
    question: Mapped[Question] = relationship(
        back_populates="options",
        foreign_keys="[QuestionOption.question_id]",
    )


class CompetitionQuestion(Base):
    __tablename__ = "competition_questions"
    __table_args__ = (
        UniqueConstraint("competition_id", "sequence", name="uq_comp_question_sequence"),
        ForeignKeyConstraint(
            ["organization_id", "competition_id"],
            ["competitions.organization_id", "competitions.id"],
            name="fk_cq_org_comp",
        ),
        ForeignKeyConstraint(
            ["organization_id", "question_id"],
            ["questions.organization_id", "questions.id"],
            name="fk_cq_org_question",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    competition_id: Mapped[str] = mapped_column(ForeignKey("competitions.id"), index=True)
    question_id: Mapped[str] = mapped_column(ForeignKey("questions.id"))
    sequence: Mapped[int] = mapped_column(Integer)
    time_limit_seconds: Mapped[int] = mapped_column(Integer, default=20)
    competition: Mapped[Competition] = relationship(
        back_populates="questions",
        foreign_keys="[CompetitionQuestion.competition_id]",
    )


class CompetitionSession(Base):
    __tablename__ = "competition_sessions"
    __table_args__ = (
        UniqueConstraint("organization_id", "id", name="uq_session_org_id"),
        ForeignKeyConstraint(
            ["organization_id", "competition_id"],
            ["competitions.organization_id", "competitions.id"],
            name="fk_session_org_comp",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    competition_id: Mapped[str] = mapped_column(ForeignKey("competitions.id"), index=True)
    status: Mapped[str] = mapped_column(String(30), default="waiting")
    current_question_index: Mapped[int] = mapped_column(Integer, default=0)
    current_question_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    question_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    question_deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paused_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    event_seq: Mapped[int] = mapped_column(Integer, default=0)
    auto_advance: Mapped[bool] = mapped_column(Boolean, default=False)


class SessionQuestionSnapshot(Base):
    __tablename__ = "session_questions"
    __table_args__ = (
        UniqueConstraint("session_id", "sequence", name="uq_sq_session_sequence"),
        UniqueConstraint("session_id", "question_id", name="uq_sq_session_question"),
        ForeignKeyConstraint(
            ["organization_id", "session_id"],
            ["competition_sessions.organization_id", "competition_sessions.id"],
            name="fk_sq_org_session",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("competition_sessions.id"), index=True)
    question_id: Mapped[str] = mapped_column(String(36), index=True)
    sequence: Mapped[int] = mapped_column(Integer)
    time_limit_seconds: Mapped[int] = mapped_column(Integer, default=20)
    question_text: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(100), default="General")
    difficulty: Mapped[str] = mapped_column(String(20), default="medium")
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    options_json: Mapped[list] = mapped_column(JSON)


class Participant(Base):
    __tablename__ = "participants"
    __table_args__ = (
        UniqueConstraint("competition_id", "display_name", name="uq_comp_participant_name"),
        UniqueConstraint("organization_id", "id", name="uq_participant_org_id"),
        ForeignKeyConstraint(
            ["organization_id", "competition_id"],
            ["competitions.organization_id", "competitions.id"],
            name="fk_participant_org_comp",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    competition_id: Mapped[str] = mapped_column(ForeignKey("competitions.id"), index=True)
    display_name: Mapped[str] = mapped_column(String(80))
    token_hash: Mapped[str] = mapped_column(String(64), index=True)
    registered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
    token_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    token_revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ParticipantAnswer(Base):
    __tablename__ = "participant_answers"
    __table_args__ = (
        UniqueConstraint("participant_id", "session_id", "question_id", name="uq_participant_session_question"),
        UniqueConstraint("organization_id", "id", name="uq_answer_org_id"),
        ForeignKeyConstraint(
            ["organization_id", "participant_id"],
            ["participants.organization_id", "participants.id"],
            name="fk_answer_org_participant",
        ),
        ForeignKeyConstraint(
            ["organization_id", "session_id"],
            ["competition_sessions.organization_id", "competition_sessions.id"],
            name="fk_answer_org_session",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    participant_id: Mapped[str] = mapped_column(ForeignKey("participants.id"), index=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("competition_sessions.id"), index=True)
    question_id: Mapped[str] = mapped_column(String(36), index=True)
    selected_option_id: Mapped[str] = mapped_column(String(36))
    is_correct: Mapped[bool] = mapped_column(Boolean)
    response_time_ms: Mapped[int] = mapped_column(Integer)
    points_awarded: Mapped[int] = mapped_column(Integer, default=0)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class ParticipantScore(Base):
    __tablename__ = "participant_scores"
    __table_args__ = (
        UniqueConstraint("session_id", "participant_id", name="uq_score_session_participant"),
        ForeignKeyConstraint(
            ["organization_id", "session_id"],
            ["competition_sessions.organization_id", "competition_sessions.id"],
            name="fk_score_org_session",
        ),
        ForeignKeyConstraint(
            ["organization_id", "participant_id"],
            ["participants.organization_id", "participants.id"],
            name="fk_score_org_participant",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("competition_sessions.id"), index=True)
    participant_id: Mapped[str] = mapped_column(ForeignKey("participants.id"), index=True)
    total_points: Mapped[int] = mapped_column(Integer, default=0)
    correct_answers: Mapped[int] = mapped_column(Integer, default=0)
    current_streak: Mapped[int] = mapped_column(Integer, default=0)
    longest_streak: Mapped[int] = mapped_column(Integer, default=0)
    total_response_time_ms: Mapped[int] = mapped_column(Integer, default=0)


class ScoreEvent(Base):
    __tablename__ = "score_events"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "session_id"],
            ["competition_sessions.organization_id", "competition_sessions.id"],
            name="fk_score_event_org_session",
        ),
        ForeignKeyConstraint(
            ["organization_id", "participant_id"],
            ["participants.organization_id", "participants.id"],
            name="fk_score_event_org_participant",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("competition_sessions.id"), index=True)
    participant_id: Mapped[str] = mapped_column(ForeignKey("participants.id"), index=True)
    question_id: Mapped[str] = mapped_column(String(36))
    answer_id: Mapped[str] = mapped_column(ForeignKey("participant_answers.id"), index=True)
    base_points: Mapped[int] = mapped_column(Integer, default=0)
    speed_points: Mapped[int] = mapped_column(Integer, default=0)
    streak_points: Mapped[int] = mapped_column(Integer, default=0)
    total_points: Mapped[int] = mapped_column(Integer, default=0)
    streak_after: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class SessionEvent(Base):
    __tablename__ = "session_events"
    __table_args__ = (
        UniqueConstraint("session_id", "seq", name="uq_session_event_seq"),
        ForeignKeyConstraint(
            ["organization_id", "session_id"],
            ["competition_sessions.organization_id", "competition_sessions.id"],
            name="fk_event_org_session",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("competition_sessions.id"), index=True)
    seq: Mapped[int] = mapped_column(Integer)
    event_type: Mapped[str] = mapped_column(String(60))
    payload_json: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str | None] = mapped_column(ForeignKey("organizations.id"), nullable=True, index=True)
    actor_type: Mapped[str] = mapped_column(String(30))
    actor_id: Mapped[str] = mapped_column(String(64))
    action: Mapped[str] = mapped_column(String(100), index=True)
    resource_type: Mapped[str] = mapped_column(String(60))
    resource_id: Mapped[str] = mapped_column(String(64))
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class AIGenerationJob(Base):
    __tablename__ = "ai_generation_jobs"
    __table_args__ = (UniqueConstraint("organization_id", "id", name="uq_ai_job_org_id"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    provider: Mapped[str] = mapped_column(String(40))
    model: Mapped[str] = mapped_column(String(120))
    is_mock: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(30), default="pending", index=True)
    config_json: Mapped[dict] = mapped_column(JSON, default=dict)
    source_metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)
    requested_count: Mapped[int] = mapped_column(Integer)
    generated_count: Mapped[int] = mapped_column(Integer, default=0)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    estimated_cost_usd: Mapped[float | None] = mapped_column(Float, nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    drafts: Mapped[list["AIGenerationDraft"]] = relationship(
        back_populates="job",
        cascade="all, delete-orphan",
        foreign_keys="[AIGenerationDraft.job_id]",
        order_by="[AIGenerationDraft.created_at, AIGenerationDraft.id]",
    )


class AIGenerationDraft(Base):
    __tablename__ = "ai_generation_drafts"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "job_id"],
            ["ai_generation_jobs.organization_id", "ai_generation_jobs.id"],
            name="fk_ai_draft_org_job",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    job_id: Mapped[str] = mapped_column(ForeignKey("ai_generation_jobs.id"), index=True)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    question_text: Mapped[str] = mapped_column(Text)
    options_json: Mapped[list] = mapped_column(JSON)
    correct_option: Mapped[str] = mapped_column(String(1))
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    difficulty: Mapped[str] = mapped_column(String(20), default="medium")
    topic: Mapped[str] = mapped_column(String(120), default="General")
    cognitive_level: Mapped[str] = mapped_column(String(30), default="understanding")
    source_reference: Mapped[str] = mapped_column(String(300), default="Provided content")
    review_status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    admin_edits_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    saved_question_id: Mapped[str | None] = mapped_column(ForeignKey("questions.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewed_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    job: Mapped[AIGenerationJob] = relationship(
        back_populates="drafts",
        foreign_keys="[AIGenerationDraft.job_id]",
    )


class AIUsageLog(Base):
    __tablename__ = "ai_usage_logs"
    __table_args__ = (
        ForeignKeyConstraint(
            ["organization_id", "job_id"],
            ["ai_generation_jobs.organization_id", "ai_generation_jobs.id"],
            name="fk_ai_usage_org_job",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    job_id: Mapped[str] = mapped_column(ForeignKey("ai_generation_jobs.id"), index=True)
    provider: Mapped[str] = mapped_column(String(40))
    model: Mapped[str] = mapped_column(String(120))
    is_mock: Mapped[bool] = mapped_column(Boolean, default=False)
    requested_questions: Mapped[int] = mapped_column(Integer)
    generated_questions: Mapped[int] = mapped_column(Integer, default=0)
    input_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    estimated_cost_usd: Mapped[float | None] = mapped_column(Float, nullable=True)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(30))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
