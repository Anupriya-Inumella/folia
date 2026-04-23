"""Lazy async connection pool against Supabase Postgres.

Kept minimal: one shared pool across the process. Uses psycopg3's
AsyncConnectionPool. Safe to call `get_pool()` multiple times.
"""

from __future__ import annotations

import logging

from psycopg_pool import AsyncConnectionPool

from app.config import get_settings

_pool: AsyncConnectionPool | None = None
_log = logging.getLogger(__name__)


async def get_pool() -> AsyncConnectionPool:
    global _pool
    if _pool is not None:
        return _pool

    settings = get_settings()
    if not settings.database_url:
        raise RuntimeError(
            "DATABASE_URL is not set. Configure services/agent/.env before running the agent."
        )

    _pool = AsyncConnectionPool(
        conninfo=settings.database_url,
        min_size=1,
        max_size=5,
        kwargs={"autocommit": True},
        open=False,
    )
    await _pool.open()
    _log.info("Agent DB pool opened.")
    return _pool


async def close_pool() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None
