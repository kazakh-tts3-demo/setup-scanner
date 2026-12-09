"""Application settings loaded from environment variables."""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/trading"
    secret_key: str = "change-me-in-production"
    massive_api_key: str = ""
    alphavantage_api_key: str = ""
    telegram_bot_token: str = ""

    # JWT
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 7  # 1 week

    # CORS
    cors_origins: list[str] = ["http://localhost:5173"]

    # Scheduled scanning
    scan_schedule_enabled: bool = False
    scan_cron_hour: int = 17
    scan_cron_minute: int = 30
    scan_cron_timezone: str = "America/New_York"

    model_config = {"env_file": ".env", "extra": "ignore"}


settings = Settings()
