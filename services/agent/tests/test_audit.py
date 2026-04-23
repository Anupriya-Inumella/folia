"""Audit-log behaviour: FK-safe and best-effort."""

from __future__ import annotations

import json
from contextlib import asynccontextmanager
from typing import Any
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest

from app.agent.context import current_chat_session_id, current_user_id
from app.db.audit import log_tool_invocation


class _FakeCursor:
    def __init__(self, select_rows: list[tuple]) -> None:
        self._select_rows = list(select_rows)
        self.executed: list[tuple[str, tuple]] = []

    async def execute(self, sql: str, params: tuple) -> None:
        self.executed.append((sql, params))

    async def fetchone(self) -> tuple | None:
        if not self._select_rows:
            return None
        return self._select_rows.pop(0)

    async def __aenter__(self) -> _FakeCursor:
        return self

    async def __aexit__(self, *exc: Any) -> None:
        return None


class _FakeConnection:
    def __init__(self, select_rows: list[tuple]) -> None:
        self._select_rows = list(select_rows)
        self.inserts: list[tuple] = []
        self.selects: list[tuple] = []

    def cursor(self) -> _FakeCursor:
        return _FakeCursor(self._select_rows[:1])  # one row per FK check

    async def execute(self, sql: str, params: tuple) -> None:
        if "insert into agent_tool_invocations" in sql.lower():
            self.inserts.append(params)
        else:
            self.selects.append(params)


class _FakePool:
    def __init__(self, select_rows: list[tuple]) -> None:
        self.conn = _FakeConnection(select_rows)

    @asynccontextmanager
    async def _cm(self):
        yield self.conn

    def connection(self):
        return self._cm()


@pytest.mark.asyncio
async def test_audit_nulls_out_unknown_user_fk_and_preserves_raw_id() -> None:
    """Run matches the smoke-script case: user_id isn't in beta_users."""
    raw_user = str(uuid4())
    token = current_user_id.set(raw_user)
    session_token = current_chat_session_id.set(None)

    pool = _FakePool(select_rows=[])  # no matching row in beta_users

    with patch("app.db.audit.get_pool", AsyncMock(return_value=pool)):
        try:
            await log_tool_invocation(
                tool="queryResearchPapers",
                input={"query": "q"},
                output={"abstain": False, "chunks": []},
                latency_ms=5,
            )
        finally:
            current_user_id.reset(token)
            current_chat_session_id.reset(session_token)

    assert len(pool.conn.inserts) == 1
    params = pool.conn.inserts[0]
    # (session_uuid, user_uuid, tool, input_json, output_json, error, latency_ms)
    assert params[0] is None  # session unresolved
    assert params[1] is None  # user NULL'd because FK lookup missed
    assert params[2] == "queryResearchPapers"
    payload = json.loads(params[3])
    assert payload["_unresolved_user_id"] == raw_user


@pytest.mark.asyncio
async def test_audit_preserves_known_user_fk() -> None:
    raw_user = str(uuid4())
    token = current_user_id.set(raw_user)
    session_token = current_chat_session_id.set(None)

    # Simulate "beta_users has a matching row"
    pool = _FakePool(select_rows=[(1,)])

    with patch("app.db.audit.get_pool", AsyncMock(return_value=pool)):
        try:
            await log_tool_invocation(
                tool="queryResearchPapers",
                input={"query": "q"},
                output={"ok": True},
            )
        finally:
            current_user_id.reset(token)
            current_chat_session_id.reset(session_token)

    assert len(pool.conn.inserts) == 1
    params = pool.conn.inserts[0]
    assert params[1] is not None
    assert str(params[1]) == raw_user
    payload = json.loads(params[3])
    assert "_unresolved_user_id" not in payload


@pytest.mark.asyncio
async def test_audit_swallows_db_errors() -> None:
    token = current_user_id.set(str(uuid4()))
    session_token = current_chat_session_id.set(None)

    with patch("app.db.audit.get_pool", AsyncMock(side_effect=RuntimeError("boom"))):
        try:
            # Must not raise — audit is best-effort by contract.
            await log_tool_invocation(tool="queryResearchPapers", input={"q": "x"})
        finally:
            current_user_id.reset(token)
            current_chat_session_id.reset(session_token)
