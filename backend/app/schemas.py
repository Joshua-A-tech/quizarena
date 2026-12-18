import re
from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Literal, Optional


class OrganizationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    slug: str = Field(min_length=2, max_length=100, pattern=r"^[a-z0-9-]+$")
    contact_email: EmailStr
    owner_name: str = Field(min_length=2, max_length=160)
    owner_email: EmailStr
    password: str = Field(min_length=12, max_length=128)

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        classes = sum((bool(re.search(r"[a-z]", value)), bool(re.search(r"[A-Z]", value)),
                       bool(re.search(r"[0-9]", value)), bool(re.search(r"[^A-Za-z0-9]", value))))
        if classes < 3:
            raise ValueError("Password must contain at least 3 of: lowercase, uppercase, number, symbol")
        return value


class Login(BaseModel):
    email: EmailStr
    password: str


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(min_length=16)


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirm(BaseModel):
    token: str = Field(min_length=16)
    new_password: str = Field(min_length=12, max_length=128)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        classes = sum((bool(re.search(r"[a-z]", value)), bool(re.search(r"[A-Z]", value)),
                       bool(re.search(r"[0-9]", value)), bool(re.search(r"[^A-Za-z0-9]", value))))
        if classes < 3:
            raise ValueError("Password must contain at least 3 of: lowercase, uppercase, number, symbol")
        return value


class MemberInvite(BaseModel):
    email: EmailStr
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    password: Optional[str] = Field(default=None, min_length=12, max_length=128)
    role: Literal["owner", "admin", "editor", "viewer"] = "editor"


class MemberUpdate(BaseModel):
    role: Optional[Literal["owner", "admin", "editor", "viewer"]] = None
    is_active: Optional[bool] = None


class ScoringConfig(BaseModel):
    base: int = Field(default=10, ge=0, le=1000)
    speed_max: int = Field(default=5, ge=0, le=1000)
    streak_step: int = Field(default=2, ge=0, le=500)
    streak_cap: int = Field(default=10, ge=0, le=2000)


class CompetitionCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    description: Optional[str] = None
    question_time_limit: int = Field(default=20, ge=5, le=180)
    scoring_config: Optional[ScoringConfig] = None


class CompetitionUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=200)
    description: Optional[str] = None
    question_time_limit: Optional[int] = Field(default=None, ge=5, le=180)
    scoring_config: Optional[ScoringConfig] = None


class QuestionOptionIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    is_correct: bool = False


class QuestionCreate(BaseModel):
    text: str = Field(min_length=5, max_length=1000)
    category: str = "General"
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    explanation: Optional[str] = None
    options: list[QuestionOptionIn] = Field(min_length=4, max_length=4)


class QuestionUpdate(BaseModel):
    text: Optional[str] = Field(default=None, min_length=5, max_length=1000)
    category: Optional[str] = None
    difficulty: Optional[Literal["easy", "medium", "hard"]] = None
    explanation: Optional[str] = None
    options: Optional[list[QuestionOptionIn]] = Field(default=None, min_length=4, max_length=4)


class AttachQuestion(BaseModel):
    question_id: str
    sequence: Optional[int] = Field(default=None, ge=1)
    time_limit_seconds: int = Field(default=20, ge=5, le=180)


class ReorderQuestions(BaseModel):
    competition_question_ids: list[str] = Field(min_length=1)


class SessionCreate(BaseModel):
    auto_advance: bool = False


class ParticipantRegister(BaseModel):
    display_name: str = Field(min_length=2, max_length=80)
    participant_token: str | None = Field(default=None, max_length=256)


class AnswerSubmit(BaseModel):
    selected_option_id: str


class WSTicketRequest(BaseModel):
    role: Literal["participant", "host", "spectator"] = "participant"


class AIOptionEdit(BaseModel):
    id: Literal["A", "B", "C", "D"]
    text: str = Field(min_length=1, max_length=500)


class AIDraftUpdate(BaseModel):
    question_text: Optional[str] = Field(default=None, min_length=5, max_length=1000)
    options: Optional[list[AIOptionEdit]] = Field(default=None, min_length=4, max_length=4)
    correct_option: Optional[Literal["A", "B", "C", "D"]] = None
    explanation: Optional[str] = Field(default=None, max_length=1000)
    difficulty: Optional[Literal["easy", "medium", "hard"]] = None
    topic: Optional[str] = Field(default=None, min_length=1, max_length=120)
    cognitive_level: Optional[Literal["remembering", "understanding", "applying", "analyzing"]] = None
    source_reference: Optional[str] = Field(default=None, min_length=1, max_length=300)


class AIDraftApproveRequest(BaseModel):
    competition_id: Optional[str] = None
    time_limit_seconds: Optional[int] = Field(default=None, ge=5, le=180)


class AIGenerationApproveAllRequest(BaseModel):
    draft_ids: Optional[list[str]] = None
    competition_id: Optional[str] = None
    time_limit_seconds: Optional[int] = Field(default=None, ge=5, le=180)

