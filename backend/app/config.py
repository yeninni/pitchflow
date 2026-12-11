"""애플리케이션 설정."""

from functools import lru_cache

from sqlalchemy import URL

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_db: str = "pitchflow"
    postgres_user: str = "pitchflow"
    postgres_password: str = "change-me"

    cors_origins: list[str] = []
    public_ui_only: bool = False
    replay_public_approval: str = ""
    replay_public_schema: str = ""

    raw_data_dir: str = "data/raw/statcast"

    @property
    def database_url(self) -> URL:
        return URL.create(
            "postgresql+psycopg",
            username=self.postgres_user,
            password=self.postgres_password,
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
