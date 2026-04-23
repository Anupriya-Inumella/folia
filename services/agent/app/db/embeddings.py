"""OpenAI embeddings client used by retrieval tools.

Intentionally thin: one function, shared async client.
"""

from __future__ import annotations

from functools import lru_cache

from openai import AsyncOpenAI

from app.config import get_settings


@lru_cache(maxsize=1)
def _client() -> AsyncOpenAI:
    settings = get_settings()
    if not settings.openai_api_key:
        raise RuntimeError(
            "OPENAI_API_KEY is not set. Configure services/agent/.env before running the agent."
        )
    return AsyncOpenAI(api_key=settings.openai_api_key)


async def embed_one(text: str) -> list[float]:
    """Embed a single string with the configured model."""
    settings = get_settings()
    response = await _client().embeddings.create(
        model=settings.openai_embedding_model,
        input=[text],
    )
    return response.data[0].embedding


def format_pgvector(embedding: list[float]) -> str:
    """Render an embedding as the string literal pgvector expects."""
    return "[" + ",".join(f"{v:.6f}" for v in embedding) + "]"
