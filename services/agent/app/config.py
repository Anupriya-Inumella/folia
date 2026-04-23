"""Runtime configuration loaded from env."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

_CONFIG_FILE = Path(__file__).resolve()
_AGENT_ROOT = _CONFIG_FILE.parents[1]
_REPO_ROOT = _CONFIG_FILE.parents[3]


def _env_file_paths() -> tuple[str, ...]:
    """Load repo-root env first, then services/agent (later files override)."""
    paths: list[Path] = []
    for base in (_REPO_ROOT, _AGENT_ROOT):
        for name in (".env", ".env.local"):
            candidate = base / name
            if candidate.is_file():
                paths.append(candidate)
    return tuple(str(p) for p in paths)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_env_file_paths(),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    agent_host: str = Field(default="127.0.0.1")
    agent_port: int = Field(default=8001)
    agent_shared_secret: str = Field(default="dev-secret-change-me")

    database_url: str | None = Field(default=None)
    openai_api_key: str | None = Field(default=None)
    openai_embedding_model: str = Field(default="text-embedding-3-small")
    openai_chat_model: str = Field(default="gpt-4.1-mini")

    log_level: str = Field(default="info")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
