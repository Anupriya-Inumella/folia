"""logExerciseFeedback: kind validation + session FK-safe fallback."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest

from app.agent.context import current_chat_session_id, current_user_id
from app.tools.log_exercise_feedback import log_exercise_feedback


class _Cursor:
    def __init__(self, fetch_rows: list[Any] | None = None) -> None:
        self._fetch = list(fetch_rows) if fetch_rows else []
        self.sql_log: list[tuple[str, tuple]] = []

    async def execute(self, sql: str, params: tuple) -> None:
        self.sql_log.append((sql, params))

    async def fetchone(self):
        if not self._fetch:
            return None
        return self._fetch.pop(0)

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return None


class _Conn:
    def __init__(self, cursors: list[_Cursor]) -> None:
        self._cursors = list(cursors)

    def cursor(self):
        return self._cursors.pop(0)


class _Pool:
    def __init__(self, cursors: list[_Cursor]) -> None:
        self.conn = _Conn(cursors)

    @asynccontextmanager
    async def _cm(self):
        yield self.conn

    def connection(self):
        return self._cm()


@pytest.mark.asyncio
async def test_log_happy_path_with_known_session() -> None:
    user_id = str(uuid4())
    session_id = str(uuid4())
    new_id = uuid4()
    pool = _Pool(
        [
            _Cursor(fetch_rows=[(1,)]),  # beta_users
            _Cursor(fetch_rows=[(1,)]),  # chat_sessions
            _Cursor(fetch_rows=[(new_id,)]),  # insert returning id
        ]
    )
    u_tok = current_user_id.set(user_id)
    s_tok = current_chat_session_id.set(session_id)
    try:
        with (
            patch(
                "app.tools.log_exercise_feedback.get_pool",
                AsyncMock(return_value=pool),
            ),
            patch("app.tools._audit_helper.log_tool_invocation", AsyncMock()),
        ):
            result = await log_exercise_feedback.ainvoke(
                {
                    "kind": "breathwork",
                    "exercise_id": "box_breathing",
                    "helpful": True,
                    "note": "calmed chest",
                }
            )
    finally:
        current_user_id.reset(u_tok)
        current_chat_session_id.reset(s_tok)

    assert result["status"] == "ok"
    assert result["kind"] == "breathwork"
    assert result["helpful"] is True


@pytest.mark.asyncio
async def test_log_nulls_out_unknown_session() -> None:
    user_id = str(uuid4())
    session_id = str(uuid4())
    new_id = uuid4()
    pool = _Pool(
        [
            _Cursor(fetch_rows=[(1,)]),  # beta_users ok
            _Cursor(fetch_rows=[]),  # chat_sessions missing
            _Cursor(fetch_rows=[(new_id,)]),  # insert
        ]
    )
    u_tok = current_user_id.set(user_id)
    s_tok = current_chat_session_id.set(session_id)
    try:
        with (
            patch(
                "app.tools.log_exercise_feedback.get_pool",
                AsyncMock(return_value=pool),
            ),
            patch("app.tools._audit_helper.log_tool_invocation", AsyncMock()),
        ):
            result = await log_exercise_feedback.ainvoke(
                {"kind": "meditation", "exercise_id": "body_scan_3min"}
            )
    finally:
        current_user_id.reset(u_tok)
        current_chat_session_id.reset(s_tok)

    assert result["status"] == "ok"
    assert result["kind"] == "meditation"


@pytest.mark.asyncio
async def test_log_rejects_bad_kind() -> None:
    # LangChain's @tool enforces Literal at schema-validation time, so an
    # invalid kind raises a pydantic ValidationError (subclass of ValueError)
    # before our impl runs.
    user_id = str(uuid4())
    u_tok = current_user_id.set(user_id)
    try:
        with patch("app.tools._audit_helper.log_tool_invocation", AsyncMock()):
            with pytest.raises(ValueError, match="breathwork"):
                await log_exercise_feedback.ainvoke(
                    {"kind": "yoga", "exercise_id": "sun_salutation"}
                )
    finally:
        current_user_id.reset(u_tok)


@pytest.mark.asyncio
async def test_log_impl_rejects_bad_kind_directly() -> None:
    # Defense-in-depth: if something ever calls _write directly (e.g. via a
    # different invocation path), the validation still fires.
    from app.tools.log_exercise_feedback import _write

    with pytest.raises(ValueError, match="kind must be"):
        await _write(
            user_id=str(uuid4()),
            kind="yoga",
            exercise_id="sun_salutation",
            helpful=None,
            note=None,
        )


@pytest.mark.asyncio
async def test_log_rejects_long_note() -> None:
    user_id = str(uuid4())
    u_tok = current_user_id.set(user_id)
    try:
        with patch("app.tools._audit_helper.log_tool_invocation", AsyncMock()):
            with pytest.raises(ValueError, match="≤ 500 chars"):
                await log_exercise_feedback.ainvoke(
                    {
                        "kind": "breathwork",
                        "exercise_id": "box_breathing",
                        "note": "x" * 501,
                    }
                )
    finally:
        current_user_id.reset(u_tok)
