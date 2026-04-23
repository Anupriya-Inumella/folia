"""saveProfileFact: category/key validation + supersession SQL."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest

from app.agent.context import current_user_id
from app.tools.save_profile_fact import _validate, save_profile_fact


def test_validate_rejects_unknown_category() -> None:
    with pytest.raises(ValueError, match="not one of"):
        _validate("foo", "key", 1, None, "medium")


def test_validate_rejects_null_value() -> None:
    with pytest.raises(ValueError, match="value must not be null"):
        _validate("clinical", "amh", None, None, "medium")


def test_validate_rejects_bad_confidence() -> None:
    with pytest.raises(ValueError, match="confidence must be"):
        _validate("clinical", "amh", 1, None, "very-high")


def test_validate_rejects_long_key() -> None:
    with pytest.raises(ValueError, match="≤ 80 chars"):
        _validate("clinical", "a" * 81, 1, None, "medium")


def test_validate_happy_path() -> None:
    _validate("clinical", "fasting_insulin", 18, "µIU/mL", "medium")


class _Cursor:
    def __init__(self, fetch_rows: list[Any] | None = None) -> None:
        self._fetch = fetch_rows
        self.sql_log: list[tuple[str, tuple]] = []

    async def execute(self, sql: str, params: tuple) -> None:
        self.sql_log.append((sql, params))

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
        self.executed: list[tuple[str, tuple]] = []

    def cursor(self):
        return self._cursors.pop(0)

    async def execute(self, sql: str, params: tuple) -> None:
        self.executed.append((sql, params))


class _Pool:
    def __init__(self, cursors: list[_Cursor]) -> None:
        self.conn = _Conn(cursors)

    @asynccontextmanager
    async def _cm(self):
        yield self.conn

    def connection(self):
        return self._cm()


@pytest.mark.asyncio
async def test_save_supersedes_prior_and_inserts_new() -> None:
    user_id = str(uuid4())
    token = current_user_id.set(user_id)
    new_id = uuid4()
    pool = _Pool(
        [
            _Cursor(fetch_rows=[(1,)]),  # beta_users lookup
            _Cursor(fetch_rows=[(new_id,)]),  # insert returning id
        ]
    )

    try:
        with (
            patch("app.tools.save_profile_fact.get_pool", AsyncMock(return_value=pool)),
            patch("app.tools._audit_helper.log_tool_invocation", AsyncMock()),
        ):
            result = await save_profile_fact.ainvoke(
                {
                    "category": "cycle",
                    "key": "cycle_length_days",
                    "value": 34,
                    "unit": "days",
                    "confidence": "high",
                }
            )
    finally:
        current_user_id.reset(token)

    assert result["status"] == "ok"
    assert result["category"] == "cycle"
    assert result["key"] == "cycle_length_days"
    # conn.execute was called once for UPDATE (supersede), once for INSERT returning via cursor
    assert any("update patient_profile_facts" in sql for sql, _ in pool.conn.executed)


@pytest.mark.asyncio
async def test_save_rejects_unknown_user() -> None:
    user_id = str(uuid4())
    token = current_user_id.set(user_id)
    pool = _Pool([_Cursor(fetch_rows=[])])  # beta_users absent
    try:
        with (
            patch("app.tools.save_profile_fact.get_pool", AsyncMock(return_value=pool)),
            patch("app.tools._audit_helper.log_tool_invocation", AsyncMock()),
        ):
            with pytest.raises(ValueError, match="not in beta_users"):
                await save_profile_fact.ainvoke(
                    {"category": "cycle", "key": "x", "value": 1}
                )
    finally:
        current_user_id.reset(token)
