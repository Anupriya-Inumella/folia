"""Shared pytest fixtures."""

from __future__ import annotations

import importlib
import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient


@pytest.fixture(scope="session", autouse=True)
def _test_env() -> None:
    # Force test-only config; override anything the user has in services/agent/.env
    # so local dev secrets don't leak into (or break) the test suite.
    os.environ["AGENT_SHARED_SECRET"] = "test-secret"
    os.environ.setdefault("OPENAI_API_KEY", "test-openai-key")
    os.environ.setdefault("DATABASE_URL", "postgres://test:test@127.0.0.1:5432/test")

    from app.config import get_settings

    get_settings.cache_clear()


# Modules that import `get_pool` at module top-level. Auto-patch them so tests
# never hit a real DB unless they explicitly opt in. Without this, psycopg_pool
# waits ~30s for its default open timeout, making the suite crawl.
_POOL_IMPORT_SITES = (
    "app.db.pool",
    "app.db.audit",
    "app.db.embeddings",
    "app.memory.loader",
    "app.tools.query_research_papers",
    "app.tools.update_working_memory",
    "app.tools.save_profile_fact",
    "app.tools.log_exercise_feedback",
)


@pytest.fixture(autouse=True)
def _block_real_db(monkeypatch: pytest.MonkeyPatch) -> None:
    """Make `get_pool()` fail immediately in tests.

    Tests that need a fake pool (e.g. memory-write tools verifying SQL) patch
    `get_pool` at their own import site inside the test body — that patch wins
    over this fixture.
    """

    async def _raise() -> None:
        raise RuntimeError("DB disabled in tests; patch get_pool at your import site.")

    # Use `import_module` + `monkeypatch.setattr(module, attr, ...)` because
    # some modules re-export a `@tool`-decorated name that shadows the
    # submodule on attribute access (e.g. `app.tools.update_working_memory`).
    # Working directly on the module object avoids that ambiguity.
    for mod_path in _POOL_IMPORT_SITES:
        try:
            mod = importlib.import_module(mod_path)
        except ImportError:
            continue
        if hasattr(mod, "get_pool"):
            monkeypatch.setattr(mod, "get_pool", _raise)


@pytest.fixture()
def client() -> Iterator[TestClient]:
    """FastAPI test client with the agent runner swapped for the deterministic stub.

    The real runner (`run_agent_turn`) hits OpenAI + Supabase. Unit tests should
    never do that, so we override the DI dependency to use `stub_agent_turn`.
    """
    from app.agent.stub import stub_agent_turn
    from app.main import app, get_agent_runner

    app.dependency_overrides[get_agent_runner] = lambda: stub_agent_turn
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_agent_runner, None)


@pytest.fixture()
def auth_headers() -> dict[str, str]:
    return {"Authorization": "Bearer test-secret"}
