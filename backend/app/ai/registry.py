from app.ai.base import AIProvider, AIProviderConfigError
from app.ai.providers.anthropic import AnthropicProvider
from app.ai.providers.gemini import GeminiProvider
from app.ai.providers.mock import MockProvider
from app.ai.providers.openai_compatible import OpenAICompatibleProvider
from app.core.config import settings

_PROVIDERS: dict[str, AIProvider] = {
    "gemini": GeminiProvider(),
    "openai_compatible": OpenAICompatibleProvider(),
    "anthropic": AnthropicProvider(),
    "mock": MockProvider(),
}


def get_provider(name: str | None = None) -> AIProvider:
    chosen = (name or settings.ai_default_provider or "mock").strip().lower()
    if chosen not in _PROVIDERS:
        raise AIProviderConfigError(f"Unsupported AI provider '{chosen}'")
    if settings.environment.lower() == "production" and _PROVIDERS[chosen].is_mock:
        raise AIProviderConfigError("Mock AI generation is disabled in production")
    provider = _PROVIDERS[chosen]
    provider.validate_config()
    return provider


def list_provider_statuses() -> dict:
    default_name = (settings.ai_default_provider or "mock").strip().lower()
    providers = [
        {
            "name": p.name,
            "configured": p.is_configured(),
            "model": p.model_name(),
            "is_mock": p.is_mock,
        }
        for p in _PROVIDERS.values()
    ]
    any_live_configured = any(not p["is_mock"] and p["configured"] for p in providers)
    default_provider = _PROVIDERS.get(default_name)
    is_mock_active = bool(default_provider.is_mock) if default_provider else True
    return {
        "default_provider": default_name,
        "allow_provider_override": settings.ai_allow_provider_override,
        "is_mock_active": is_mock_active,
        "any_live_configured": any_live_configured,
        "providers": providers,
        "limits": {
            "max_questions_per_generation": settings.ai_max_questions_per_generation,
            "max_file_size_bytes": settings.ai_max_file_size_bytes,
            "max_extracted_text_chars": settings.ai_max_extracted_text_chars,
            "max_concurrent_jobs_per_org": settings.ai_max_concurrent_jobs_per_org,
        },
    }
