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

settings = Settings()
