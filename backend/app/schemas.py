from pydantic import BaseModel, EmailStr, Field
from typing import Optional

class OrganizationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    slug: str = Field(min_length=2, max_length=100, pattern=r"^[a-z0-9-]+$")
    contact_email: EmailStr
    owner_name: str = Field(min_length=2, max_length=160)
    owner_email: EmailStr
    password: str = Field(min_length=10, max_length=128)

class Login(BaseModel):
    email: EmailStr
    password: str

class CompetitionCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    description: Optional[str] = None
    question_time_limit: int = Field(default=30, ge=5, le=180)

class QuestionOptionIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    is_correct: bool = False

class QuestionCreate(BaseModel):
    text: str = Field(min_length=5)
    category: str = "General"
    difficulty: str = "medium"
    explanation: Optional[str] = None
    options: list[QuestionOptionIn] = Field(min_length=4, max_length=4)

class AttachQuestion(BaseModel):
    question_id: str
    sequence: int = Field(ge=1)
    time_limit_seconds: int = Field(default=30, ge=5, le=180)

class ParticipantRegister(BaseModel):
    display_name: str = Field(min_length=2, max_length=80)

class AnswerSubmit(BaseModel):
    selected_option_id: str
