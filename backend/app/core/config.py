from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "QuizArena"
    environment: str = "development"
    database_url: str = "sqlite:///./quizarena.db"
    redis_url: str = "redis://localhost:6379/0"
    secret_key: str = "development-only-change-this-secret"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 14
    participant_token_expire_hours: int = 24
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

    # AI Question Generation settings
    ai_default_provider: str = "mock"
    ai_allow_provider_override: bool = True
    ai_timeout_seconds: int = 30
    ai_max_questions_per_generation: int = 20
    ai_max_file_size_bytes: int = 5 * 1024 * 1024
    ai_max_extracted_text_chars: int = 60000
    ai_chunk_size_chars: int = 12000
    ai_chunk_overlap_chars: int = 500
    ai_max_concurrent_jobs_per_org: int = 3

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"

    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"

    anthropic_api_key: str = ""
    anthropic_model: str = "claude-3-5-haiku-latest"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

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
        return self


settings = Settings()
