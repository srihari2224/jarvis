"""Application configuration. Reads RAG PIPELINE/.env directly (one env
file, no second copy of the same credentials to drift out of sync) when
present; falls back to plain process env vars otherwise (e.g. on Render,
where RAG PIPELINE/.env isn't shipped and env vars are set in the
dashboard instead).
"""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_RAG_PIPELINE_ENV = Path(__file__).resolve().parent.parent / "RAG PIPELINE" / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(_RAG_PIPELINE_ENV) if _RAG_PIPELINE_ENV.exists() else None,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    neon_database_url: str = ""
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    embedding_api_url: str = ""
    embedding_model: str = ""

    max_upload_mb: int = 20

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
