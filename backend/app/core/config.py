from urllib.parse import urlsplit
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "QuizArena"
    environment: str = "development"
    database_url: str = "sqlite:///./quizarena.db"
    database_url_unpooled: str = ""
    redis_url: str = "redis://localhost:6379/0"
    secret_key: str = "development-only-change-this-secret"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 14
    participant_token_expire_hours: int = 24
    question_transition_seconds: int = 3
    ws_ticket_expire_seconds: int = 60
    password_reset_expire_minutes: int = 30
    rate_limit_enabled: bool = True
    rate_limit_auth_per_minute: int = 20
    rate_limit_register_per_minute: int = 10
    rate_limit_answer_per_minute: int = 60
    rate_limit_ai_generate_per_minute: int = 10
    auto_advance_enabled: bool = True
    auto_advance_poll_interval_seconds: float = 1.0
    bootstrap_admin_email: str = "admin@example.com"
    bootstrap_admin_password: str = "CHANGE_ME_NOW"
    frontend_url: str = "http://localhost:5173"
    cors_origins: str = ""

    # AI Question Generation settings
    ai_default_provider: str = "mock"
    ai_allow_provider_override: bool = True
    ai_mock_fallback_enabled: bool = True
    ai_timeout_seconds: int = 30
    ai_max_questions_per_generation: int = 20
    ai_max_file_size_bytes: int = 5 * 1024 * 1024
    ai_max_extracted_text_chars: int = 60000
    ai_chunk_size_chars: int = 12000
    ai_chunk_overlap_chars: int = 500
    ai_max_concurrent_jobs_per_org: int = 3
    ai_daily_question_limit_per_org: int = 1000

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"

    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"

    anthropic_api_key: str = ""
    anthropic_model: str = "claude-3-5-haiku-latest"

    model_config = SettingsConfigDict(env_file=(".env", ".env.local", "../.env.local"), extra="ignore")

    @model_validator(mode="after")
    def validate_production_secrets(self):
        if self.environment.lower() == "production":
            insecure = {
                "development-only-change-this-secret": "SECRET_KEY",
                "CHANGE_ME_NOW": "BOOTSTRAP_ADMIN_PASSWORD",
                "REPLACE_WITH_A_LONG_RANDOM_SECRET": "SECRET_KEY",
            }
            for value, name in insecure.items():
                if getattr(self, "secret_key" if name == "SECRET_KEY" else "bootstrap_admin_password") == value:
                    raise ValueError(f"Set a strong {name} before starting in production")
            if len(self.secret_key) < 32:
                raise ValueError("SECRET_KEY must be at least 32 characters in production")
            if len(self.bootstrap_admin_password) < 16:
                raise ValueError("BOOTSTRAP_ADMIN_PASSWORD must be at least 16 characters in production")
            if self.bootstrap_admin_email.strip().lower() == "admin@example.com":
                raise ValueError("Set a non-default BOOTSTRAP_ADMIN_EMAIL in production")
            if not self.database_url.lower().startswith(("postgres://", "postgresql://", "postgresql+psycopg://")):
                raise ValueError("DATABASE_URL must use PostgreSQL in production")
            if not self.redis_url.lower().startswith(("redis://", "rediss://")) or any(
                host in self.redis_url.lower() for host in ("localhost", "127.0.0.1", "[::1]")
            ):
                raise ValueError("Set REDIS_URL to the production Redis service")
            if not self.frontend_url.lower().startswith("https://"):
                raise ValueError("FRONTEND_URL must use HTTPS in production")
            origins = [
                origin.strip()
                for origin in self.cors_origins.split(",")
                if origin.strip()
            ] or [self.frontend_url]
            if any(not origin.lower().startswith("https://") or origin == "*" for origin in origins):
                raise ValueError("CORS_ORIGINS must contain only HTTPS origins in production")
            if self.ai_default_provider.strip().lower() != "gemini":
                raise ValueError("AI_DEFAULT_PROVIDER must be gemini in production")
            if not self.gemini_api_key.strip():
                raise ValueError("GEMINI_API_KEY is required in production")
            if self.ai_allow_provider_override:
                raise ValueError("AI_ALLOW_PROVIDER_OVERRIDE must be false in production")
            if self.ai_mock_fallback_enabled:
                raise ValueError("AI_MOCK_FALLBACK_ENABLED must be false in production")
        return self


settings = Settings()


def allowed_cors_origins() -> list[str]:
    configured = [origin.strip().rstrip("/") for origin in settings.cors_origins.split(",") if origin.strip()]
    if configured:
        return configured
    return [settings.frontend_url.rstrip("/")]


def sqlalchemy_database_url(for_migrations: bool = False) -> str:
    """Normalize PostgreSQL URLs for psycopg 3; Neon migrations use a direct endpoint."""
    url = settings.database_url.strip()
    unpooled_url = settings.database_url_unpooled.strip()
    if for_migrations and unpooled_url:
        url = unpooled_url
    elif for_migrations and "-pooler" in (urlsplit(url).hostname or ""):
        raise ValueError("DATABASE_URL_UNPOOLED is required for Neon migrations")
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    if settings.environment.lower() == "production" and url.startswith("postgresql+psycopg://"):
        separator = "&" if "?" in url else "?"
        if "sslmode=" not in url.lower():
            url += f"{separator}sslmode=require"
    return url
