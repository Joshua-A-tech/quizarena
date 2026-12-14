import json
import re
from pydantic import ValidationError
from app.ai.base import AIResponseValidationError
from app.ai.schemas import AIGeneratedQuestion


def parse_provider_questions(raw_text: str) -> list[AIGeneratedQuestion]:
    """Parse JSON text from an AI provider and validate every question independently."""
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.IGNORECASE | re.DOTALL).strip()

    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise AIResponseValidationError(f"AI provider returned malformed JSON: {exc.msg}") from exc

    items = data.get("questions") if isinstance(data, dict) else data
    if not isinstance(items, list) or not items:
        raise AIResponseValidationError("AI provider response must contain a non-empty 'questions' list")

    validated: list[AIGeneratedQuestion] = []
    for idx, item in enumerate(items):
        try:
            validated.append(AIGeneratedQuestion.model_validate(item))
        except ValidationError as exc:
            raise AIResponseValidationError(f"Invalid AI-generated question at index {idx}: {exc.errors()[0]['msg']}") from exc
    return validated
