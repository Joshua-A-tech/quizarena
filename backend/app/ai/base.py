from abc import ABC, abstractmethod
from app.ai.schemas import AIGenerationConfig, ProviderBatchResult


class AIProviderError(Exception):
    """Base error raised by AI providers."""


class AIProviderConfigError(AIProviderError):
    """Raised when provider credentials or configuration are missing or invalid."""


class AIProviderTimeoutError(AIProviderError):
    """Raised when a provider call exceeds the configured timeout."""


class AIProviderRateLimitError(AIProviderError):
    """Raised when an upstream provider returns a rate limit error."""


class AIResponseValidationError(AIProviderError):
    """Raised when an upstream provider returns malformed or invalid question data."""


class AIProvider(ABC):
    name: str
    is_mock: bool = False

    @abstractmethod
    def is_configured(self) -> bool:
        """Return True if credentials/config for this provider are ready."""

    @abstractmethod
    def model_name(self) -> str:
        """Return the configured model name for this provider."""

    def validate_config(self) -> None:
        if not self.is_configured():
            raise AIProviderConfigError(f"AI provider '{self.name}' is not configured")

    @abstractmethod
    async def generate_batch(
        self,
        chunk_text: str,
        count: int,
        config: AIGenerationConfig,
        source_name: str,
        existing_stems: list[str],
    ) -> ProviderBatchResult:
        """Generate `count` validated multiple-choice questions strictly from `chunk_text`."""
