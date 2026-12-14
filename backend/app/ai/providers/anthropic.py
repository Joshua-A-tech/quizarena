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


class AnthropicProvider(AIProvider):
    name = "anthropic"
    is_mock = False

    def model_name(self) -> str:
        return settings.anthropic_model.strip() or "claude-3-5-haiku-latest"

    def is_configured(self) -> bool:
        return bool(settings.anthropic_api_key.strip() and self.model_name())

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
        url = "https://api.anthropic.com/v1/messages"
        headers = {
            "x-api-key": settings.anthropic_api_key.strip(),
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        }
        payload = {
            "model": model,
            "max_tokens": 4096,
            "temperature": 0.3,
            "system": build_system_prompt(config),
            "messages": [
                {"role": "user", "content": build_user_prompt(chunk_text, count, config, source_name, existing_stems)}
            ],
        }

        try:
            async with httpx.AsyncClient(timeout=settings.ai_timeout_seconds) as client:
                response = await client.post(url, json=payload, headers=headers)
        except httpx.TimeoutException as exc:
            raise AIProviderTimeoutError("Anthropic request timed out") from exc
        except httpx.HTTPError as exc:
            raise AIProviderError("Failed to connect to Anthropic API") from exc

        if response.status_code == 429:
            raise AIProviderRateLimitError("Anthropic rate limit exceeded")
        if response.status_code >= 400:
            raise AIProviderError(f"Anthropic API returned HTTP {response.status_code}")

        body = response.json()
        try:
            text_blocks = [b["text"] for b in body["content"] if b.get("type") == "text"]
            raw_text = "\n".join(text_blocks)
        except (KeyError, TypeError) as exc:
            raise AIResponseValidationError("Anthropic returned an unexpected response structure") from exc

        questions = parse_provider_questions(raw_text)
        usage = body.get("usage") or {}
        return ProviderBatchResult(
            questions=questions[:count],
            model=model,
            input_tokens=usage.get("input_tokens"),
            output_tokens=usage.get("output_tokens"),
            estimated_cost_usd=None,
            is_mock=False,
        )
