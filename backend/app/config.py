from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env", "../../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "HackRadar API"
    environment: str = "development"
    api_v1_prefix: str = "/api/v1"

    database_url: str = "sqlite:///./hackradar.db"
    redis_url: str = "redis://localhost:6379/0"

    jwt_secret: str = "dev-secret-change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 30

    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # In development the schema is created on startup. In production use Alembic.
    auto_create_schema: bool = True

    # Live discovery from real public sources (Devpost, Devfolio, MLH, Codeforces).
    discovery_auto_refresh: bool = True
    discovery_interval_minutes: int = 60
    discovery_link_checks: bool = True
    discovery_max_link_checks: int = 200
    discovery_timeout_seconds: float = 15.0

    # Web push reminders. When keys are empty, a local key pair is generated once
    # and stored in backend/.vapid.json (git-ignored).
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:hello@hackradar.dev"
    reminder_check_seconds: int = 60

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
