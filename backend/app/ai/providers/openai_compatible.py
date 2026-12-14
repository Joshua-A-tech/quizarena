from urllib.parse import urlparse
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


class OpenAICompatibleProvider(AIProvider):
    name = "openai_compatible"
    is_mock = False

    def _is_local_endpoint(self) -> bool:
        host = (urlparse(self._base_url()).hostname or "").lower()
        return host in {"localhost", "127.0.0.1", "ollama", "host.docker.internal"}

    def _base_url(self) -> str:
        return (settings.openai_base_url or "https://api.openai.com/v1").rstrip("/")

    def model_name(self) -> str:
        return settings.openai_model.strip() or "gpt-4o-mini"

    def is_configured(self) -> bool:
        if not self.model_name():
            return False
        if self._is_local_endpoint() and settings.openai_base_url.strip():
            return True
        return bool(settings.openai_api_key.strip())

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
        url = f"{self._base_url()}/chat/completions"
        headers = {"Content-Type": "application/json"}
        if settings.openai_api_key.strip():
            headers["Authorization"] = f"Bearer {settings.openai_api_key.strip()}"

        payload = {
            "model": model,
            "temperature": 0.3,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": build_system_prompt(config)},
                {"role": "user", "content": build_user_prompt(chunk_text, count, config, source_name, existing_stems)},
            ],
        }

        try:
            async with httpx.AsyncClient(timeout=settings.ai_timeout_seconds) as client:
                response = await client.post(url, json=payload, headers=headers)
        except httpx.TimeoutException as exc:
            raise AIProviderTimeoutError("OpenAI-compatible request timed out") from exc
        except httpx.HTTPError as exc:
            raise AIProviderError("Failed to connect to OpenAI-compatible API") from exc

        if response.status_code == 429:
            raise AIProviderRateLimitError("OpenAI-compatible provider rate limit exceeded")
        if response.status_code >= 400:
            raise AIProviderError(f"OpenAI-compatible API returned HTTP {response.status_code}")

        body = response.json()
        try:
            raw_text = body["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise AIResponseValidationError("OpenAI-compatible API returned an unexpected response structure") from exc

        questions = parse_provider_questions(raw_text)
        usage = body.get("usage") or {}
        return ProviderBatchResult(
            questions=questions[:count],
            model=model,
            input_tokens=usage.get("prompt_tokens"),
            output_tokens=usage.get("completion_tokens"),
            estimated_cost_usd=None,
            is_mock=False,
        )
