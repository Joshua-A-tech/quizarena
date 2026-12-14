from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    app_name: str = "QuizArena"
    environment: str = "development"
    database_url: str = "sqlite:///./quizarena.db"
    redis_url: str = "redis://localhost:6379/0"
    secret_key: str = "development-only-change-this-secret"
    access_token_expire_minutes: int = 30
    participant_token_expire_hours: int = 24
    bootstrap_admin_email: str = "admin@example.com"
    bootstrap_admin_password: str = "CHANGE_ME_NOW"
    frontend_url: str = "http://localhost:5173"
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
