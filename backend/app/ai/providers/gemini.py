import httpx
from app.ai.base import (
    AIProvider,
    AIProviderError,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
    AIResponseValidationError,
)
from app.ai.prompts import build_system_prompt, build_user_prompt
from app.ai.providers.parser import parse_provider_questions
from app.ai.schemas import AIGenerationConfig, ProviderBatchResult
from app.core.config import settings

GEMINI_RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "questions": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "question": {"type": "STRING"},
                    "options": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "id": {"type": "STRING", "enum": ["A", "B", "C", "D"]},
                                "text": {"type": "STRING"},
                            },
                            "required": ["id", "text"],
                        },
                    },
                    "correct_option": {"type": "STRING", "enum": ["A", "B", "C", "D"]},
                    "explanation": {"type": "STRING", "nullable": True},
                    "difficulty": {"type": "STRING", "enum": ["easy", "medium", "hard"]},
                    "topic": {"type": "STRING"},
                    "cognitive_level": {
                        "type": "STRING",
                        "enum": ["remembering", "understanding", "applying", "analyzing"],
                    },
                    "source_reference": {"type": "STRING"},
                },
                "required": [
                    "question",
                    "options",
                    "correct_option",
                    "difficulty",
                    "topic",
                    "cognitive_level",
                    "source_reference",
                ],
            },
        }
    },
    "required": ["questions"],
}


class GeminiProvider(AIProvider):
    name = "gemini"
    is_mock = False

    def is_configured(self) -> bool:
        return bool(settings.gemini_api_key.strip() and self.model_name())

    def model_name(self) -> str:
        return settings.gemini_model.strip() or "gemini-2.5-flash"

    async def generate_batch(
        self,
        chunk_text: str,
        count: int,
        config: AIGenerationConfig,
        source_name: str,
        existing_stems: list[str],
    ) -> ProviderBatchResult:
        self.validate_config()
        model = self.model_name()
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        payload = {
            "system_instruction": {"parts": [{"text": build_system_prompt(config)}]},
            "contents": [
                {"role": "user", "parts": [{"text": build_user_prompt(chunk_text, count, config, source_name, existing_stems)}]}
            ],
            "generationConfig": {
                "temperature": 0.3,
                "responseMimeType": "application/json",
                "responseSchema": GEMINI_RESPONSE_SCHEMA,
            },
        }
        headers = {"x-goog-api-key": settings.gemini_api_key.strip(), "Content-Type": "application/json"}

        try:
            async with httpx.AsyncClient(timeout=settings.ai_timeout_seconds) as client:
                response = await client.post(url, json=payload, headers=headers)
        except httpx.TimeoutException as exc:
            raise AIProviderTimeoutError("Gemini request timed out") from exc
        except httpx.HTTPError as exc:
            raise AIProviderError("Failed to connect to Gemini API") from exc

        if response.status_code == 429:
            raise AIProviderRateLimitError("Gemini rate limit exceeded")
        if response.status_code >= 400:
            raise AIProviderError(f"Gemini API returned HTTP {response.status_code}")

        body = response.json()
        try:
            raw_text = body["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError, TypeError) as exc:
            raise AIResponseValidationError("Gemini returned an unexpected response structure") from exc

        questions = parse_provider_questions(raw_text)
        usage = body.get("usageMetadata") or {}
        return ProviderBatchResult(
            questions=questions[:count],
            model=model,
            input_tokens=usage.get("promptTokenCount"),
            output_tokens=usage.get("candidatesTokenCount"),
            estimated_cost_usd=None,
            is_mock=False,
        )
