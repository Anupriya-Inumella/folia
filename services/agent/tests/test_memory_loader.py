"""Memory loader: reads three tables, renders a compact markdown snippet."""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest

from app.memory.loader import (
    ExerciseEntry,
    MemorySnapshot,
    ProfileFact,
    load_memory_snapshot,
    render_memory_markdown,
)


class _FakeCursor:
    def __init__(self, rows: list[Any]) -> None:
        self._rows = list(rows)

    async def execute(self, sql: str, params: tuple) -> None:
        return None

    async def fetchone(self):
        return self._rows[0] if self._rows else None

    async def fetchall(self):
        return list(self._rows)

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return None


class _FakeConnection:
    """Serves pre-canned cursor rows in the order execute() is called."""

    def __init__(self, cursor_rows: list[list[Any]]) -> None:
        self._cursor_rows = list(cursor_rows)

    def cursor(self):
        if not self._cursor_rows:
            return _FakeCursor([])
        return _FakeCursor(self._cursor_rows.pop(0))


class _FakePool:
    def __init__(self, cursor_rows: list[list[Any]]) -> None:
        self._conn = _FakeConnection(cursor_rows)

    @asynccontextmanager
    async def _cm(self):
        yield self._conn

    def connection(self):
        return self._cm()


@pytest.mark.asyncio
async def test_load_snapshot_skips_non_uuid_user() -> None:
    snapshot = await load_memory_snapshot("not-a-uuid")
    assert snapshot.is_empty
    assert snapshot.user_id is None


@pytest.mark.asyncio
async def test_load_snapshot_returns_empty_on_pool_failure() -> None:
    user_id = str(uuid4())
    with patch("app.memory.loader.get_pool", AsyncMock(side_effect=RuntimeError("db"))):
        snapshot = await load_memory_snapshot(user_id)
    assert snapshot.is_empty
    assert str(snapshot.user_id) == user_id


@pytest.mark.asyncio
async def test_load_snapshot_combines_three_layers() -> None:
    user_id = str(uuid4())
    now = datetime(2026, 4, 15, 10, 0, 0)
    pool = _FakePool(
        [
            [("User prefers gentle morning routines.",)],  # working memory
            [
                ("clinical", "fasting_insulin", 18, "µIU/mL", "medium", now),
                ("cycle", "cycle_length_days", 34, "days", "high", now),
            ],  # facts
            [
                ("breathwork", "box_breathing", True, "calmed my chest", now),
                ("meditation", "body_scan_3min", None, None, now),
            ],  # exercises
        ]
    )
    with patch("app.memory.loader.get_pool", AsyncMock(return_value=pool)):
        snapshot = await load_memory_snapshot(user_id)

    assert snapshot.working_memory == "User prefers gentle morning routines."
    assert len(snapshot.facts) == 2
    assert snapshot.facts[0].category == "clinical"
    assert snapshot.facts[0].unit == "µIU/mL"
    assert len(snapshot.recent_exercises) == 2
    assert snapshot.recent_exercises[0].helpful is True
    assert snapshot.recent_exercises[1].helpful is None


def test_render_empty_snapshot_returns_empty_string() -> None:
    snapshot = MemorySnapshot(user_id=None)
    assert render_memory_markdown(snapshot) == ""


def test_render_includes_sections_and_not_re_ask_hint() -> None:
    snap = MemorySnapshot(
        user_id=None,
        working_memory="Prefers mornings.",
        facts=[
            ProfileFact("clinical", "amh", 5.2, "ng/mL", "high", "2026-04-01"),
            ProfileFact("preference", "tone", "gentle", None, "medium", "2026-04-02"),
        ],
        recent_exercises=[
            ExerciseEntry(
                kind="breathwork",
                exercise_id="box_breathing",
                helpful=True,
                note="nice",
                created_at="2026-04-10",
            ),
            ExerciseEntry(
                kind="meditation",
                exercise_id="body_scan_3min",
                helpful=False,
                note=None,
                created_at="2026-04-09",
            ),
        ],
    )
    md = render_memory_markdown(snap)
    assert "WHAT YOU REMEMBER ABOUT THIS PATIENT" in md
    assert "Prefers mornings." in md
    assert "amh" in md and "5.2 ng/mL" in md
    assert "box_breathing" in md
    assert "body_scan_3min" in md
    assert "helpful" in md
    assert "not helpful" in md
    assert "Do NOT list it back" in md


def test_render_empty_working_memory_shows_placeholder() -> None:
    snap = MemorySnapshot(
        user_id=None,
        facts=[ProfileFact("cycle", "length_days", 30, "days", "medium", "2026-04-01")],
    )
    md = render_memory_markdown(snap)
    assert "no notes yet" in md
    assert "length_days" in md
