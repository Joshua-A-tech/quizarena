from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator, model_validator


OptionID = Literal["A", "B", "C", "D"]
DifficultyLevel = Literal["easy", "medium", "hard"]
CognitiveLevel = Literal["remembering", "understanding", "applying", "analyzing"]


class AIOptionSchema(BaseModel):
    id: OptionID
    text: str = Field(min_length=1, max_length=500)

    @field_validator("text")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Option text cannot be blank")
        return cleaned


class AIGeneratedQuestion(BaseModel):
    question: str = Field(min_length=5, max_length=1000)
    options: list[AIOptionSchema] = Field(min_length=4, max_length=4)
    correct_option: OptionID
    explanation: Optional[str] = Field(default=None, max_length=1000)
    difficulty: DifficultyLevel = "medium"
    topic: str = Field(default="General", min_length=1, max_length=120)
    cognitive_level: CognitiveLevel = "understanding"
    source_reference: str = Field(default="Provided content", min_length=1, max_length=300)

    @field_validator("question", "topic", "source_reference")
    @classmethod
    def strip_required_strings(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned

    @model_validator(mode="after")
    def validate_options_integrity(self):
        ids = [o.id for o in self.options]
        if set(ids) != {"A", "B", "C", "D"}:
            raise ValueError("Options must have unique IDs A, B, C, and D")
        texts = [o.text.lower() for o in self.options]
        if len(set(texts)) != 4:
            raise ValueError("All four options must be distinct")
        if self.correct_option not in ids:
            raise ValueError("correct_option must match one of the options")
        return self


class AIGenerationConfig(BaseModel):
    question_count: int = Field(default=10, ge=1, le=20)
    topic: str = Field(default="General", min_length=1, max_length=120)
    difficulty: Literal["easy", "medium", "hard", "mixed"] = "mixed"
    language: str = Field(default="English", min_length=2, max_length=50)
    question_format: Literal["multiple_choice"] = "multiple_choice"
    option_count: Literal[4] = 4
    include_explanations: bool = True
    cognitive_level: Literal["remembering", "understanding", "applying", "analyzing", "mixed"] = "mixed"
    provider: Optional[str] = None


class ProviderBatchResult(BaseModel):
    questions: list[AIGeneratedQuestion]
    model: str
    input_tokens: Optional[int] = None
    output_tokens: Optional[int] = None
    estimated_cost_usd: Optional[float] = None
    is_mock: bool = False
