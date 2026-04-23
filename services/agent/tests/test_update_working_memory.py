"""updateWorkingMemory: merge modes, size limits, FK gating."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest

from app.agent.context import current_user_id
from app.tools.update_working_memory import (
    MAX_MEMORY_CHARS,
    MAX_PATCH_CHARS,
    _merge,
    update_working_memory,
)


def test_merge_append_happy_path() -> None:
    merged = _merge("old notes", "new thing", "append")
    assert merged == "old notes\n\nnew thing"


def test_merge_prepend_happy_path() -> None:
    merged = _merge("old", "new", "prepend")
    assert merged == "new\n\nold"


def test_merge_replace_discards_existing() -> None:
    merged = _merge("old", "new", "replace")
    assert merged == "new"


def test_merge_truncates_on_overflow_append() -> None:
    existing = "x" * MAX_MEMORY_CHARS
    merged = _merge(existing, "NEW", "append")
    assert len(merged) <= MAX_MEMORY_CHARS
    # Append drops from the front → newest content preserved.
    assert merged.endswith("NEW")


def test_merge_truncates_on_overflow_prepend() -> None:
    existing = "o" * MAX_MEMORY_CHARS
    merged = _merge(existing, "NEW", "prepend")
    assert len(merged) <= MAX_MEMORY_CHARS
    assert merged.startswith("NEW")


class _Cursor:
    def __init__(self, fetch_rows: list[Any] | None = None) -> None:
        self._fetch = fetch_rows
        self.sql_log: list[str] = []

    async def execute(self, sql: str, params: tuple) -> None:
        self.sql_log.append(sql)

    async def fetchone(self):
        if not self._fetch:
            return None
        return self._fetch[0]

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return None


class _Conn:
    def __init__(self, cursors: list[_Cursor]) -> None:
        self._cursors = list(cursors)
        self.executed: list[str] = []

    def cursor(self):
        return self._cursors.pop(0)

    async def execute(self, sql: str, params: tuple) -> None:
        self.executed.append(sql)


class _Pool:
    def __init__(self, cursors: list[_Cursor]) -> None:
        self.conn = _Conn(cursors)

    @asynccontextmanager
    async def _cm(self):
        yield self.conn

    def connection(self):
        return self._cm()


@pytest.mark.asyncio
async def test_update_rejects_unknown_user() -> None:
    user_id = str(uuid4())
    token = current_user_id.set(user_id)
    pool = _Pool([_Cursor(fetch_rows=[])])  # beta_users check returns nothing

    try:
        with (
            patch(
                "app.tools.update_working_memory.get_pool", AsyncMock(return_value=pool)
            ),
            patch(
                "app.tools._audit_helper.log_tool_invocation", AsyncMock()
            ),
        ):
            with pytest.raises(ValueError, match="not in beta_users"):
                await update_working_memory.ainvoke({"patch": "hello", "mode": "append"})
    finally:
        current_user_id.reset(token)


@pytest.mark.asyncio
async def test_update_merges_and_upserts_known_user() -> None:
    user_id = str(uuid4())
    token = current_user_id.set(user_id)
    pool = _Pool(
        [
            _Cursor(fetch_rows=[(1,)]),  # beta_users lookup
            _Cursor(fetch_rows=[("existing notes",)]),  # current working memory
        ]
    )

    try:
        with (
            patch(
                "app.tools.update_working_memory.get_pool", AsyncMock(return_value=pool)
            ),
            patch(
                "app.tools._audit_helper.log_tool_invocation", AsyncMock()
            ),
        ):
            result = await update_working_memory.ainvoke(
                {"patch": "new thing", "mode": "append"}
            )
    finally:
        current_user_id.reset(token)

    assert result["status"] == "ok"
    assert result["mode"] == "append"
    # The upsert insert_into statement ran.
    assert any(
        "insert into agent_working_memory" in sql for sql in pool.conn.executed
    )


@pytest.mark.asyncio
async def test_update_rejects_oversized_patch() -> None:
    user_id = str(uuid4())
    token = current_user_id.set(user_id)
    try:
        with patch(
            "app.tools._audit_helper.log_tool_invocation", AsyncMock()
        ):
            with pytest.raises(ValueError, match="max"):
                await update_working_memory.ainvoke(
                    {"patch": "x" * (MAX_PATCH_CHARS + 1), "mode": "append"}
                )
    finally:
        current_user_id.reset(token)


@pytest.mark.asyncio
async def test_update_rejects_empty_patch() -> None:
    user_id = str(uuid4())
    token = current_user_id.set(user_id)
    try:
        with patch(
            "app.tools._audit_helper.log_tool_invocation", AsyncMock()
        ):
            with pytest.raises(ValueError, match="patch cannot be empty"):
                await update_working_memory.ainvoke({"patch": "   ", "mode": "append"})
    finally:
        current_user_id.reset(token)
