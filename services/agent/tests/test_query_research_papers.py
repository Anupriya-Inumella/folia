"""Unit tests for queryResearchPapers with mocked DB + embeddings."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any
from uuid import uuid4

import pytest

from app.tools.query_research_papers import (
    SIMILARITY_THRESHOLD,
    PaperSearchResult,
    _search,
)


class _FakeCursor:
    def __init__(self, rows: list[tuple]) -> None:
        self._rows = rows
        self.last_sql: str | None = None
        self.last_params: tuple | None = None

    async def execute(self, sql: str, params: tuple) -> None:
        self.last_sql = sql
        self.last_params = params

    async def fetchall(self) -> list[tuple]:
        return self._rows

    async def __aenter__(self) -> _FakeCursor:
        return self

    async def __aexit__(self, *exc: Any) -> None:
        return None


class _FakeConnection:
    def __init__(self, cursor: _FakeCursor) -> None:
        self._cursor = cursor

    def cursor(self) -> _FakeCursor:
        return self._cursor


class _FakePool:
    def __init__(self, rows: list[tuple]) -> None:
        self.cursor = _FakeCursor(rows)
        self._conn = _FakeConnection(self.cursor)

    @asynccontextmanager
    async def _conn_cm(self):
        yield self._conn

    def connection(self):
        return self._conn_cm()


def _factory(pool: _FakePool):
    async def _make():
        return pool

    return _make


async def _fake_embed(_: str) -> list[float]:
    return [0.0] * 1536


@pytest.mark.asyncio
async def test_search_empty_query_abstains() -> None:
    pool = _FakePool(rows=[])
    result = await _search("   ", k=5, embed=_fake_embed, pool_factory=_factory(pool))
    assert isinstance(result, PaperSearchResult)
    assert result.abstain is True
    assert result.chunks == []
    assert result.abstain_reason is not None


@pytest.mark.asyncio
async def test_search_no_rows_abstains() -> None:
    pool = _FakePool(rows=[])
    result = await _search(
        "insulin resistance", k=5, embed=_fake_embed, pool_factory=_factory(pool)
    )
    assert result.abstain is True
    assert "No approved papers" in (result.abstain_reason or "")


@pytest.mark.asyncio
async def test_search_returns_chunks_below_threshold() -> None:
    paper_id = uuid4()
    rows = [
        (
            "chunk-1",
            paper_id,
            "Exercise and Insulin Sensitivity in PCOS",
            "10.1234/x.y",
            "Results",
            4,
            "Combined resistance + aerobic training improved HOMA-IR.",
            0.21,
        ),
        (
            "chunk-2",
            paper_id,
            "Exercise and Insulin Sensitivity in PCOS",
            "10.1234/x.y",
            "Discussion",
            7,
            "Effects were most pronounced after 12 weeks.",
            0.33,
        ),
    ]
    pool = _FakePool(rows=rows)
    result = await _search(
        "does exercise help insulin resistance in PCOS?",
        k=5,
        embed=_fake_embed,
        pool_factory=_factory(pool),
    )
    assert result.abstain is False
    assert len(result.chunks) == 2
    assert result.chunks[0].paper_title == "Exercise and Insulin Sensitivity in PCOS"
    assert result.chunks[0].section == "Results"
    assert result.chunks[0].page == 4
    assert result.chunks[0].distance == pytest.approx(0.21)


@pytest.mark.asyncio
async def test_search_top_distance_over_threshold_abstains() -> None:
    paper_id = uuid4()
    rows = [
        (
            "chunk-1",
            paper_id,
            "Unrelated paper",
            None,
            None,
            None,
            "This is about something else entirely.",
            SIMILARITY_THRESHOLD + 0.1,
        )
    ]
    pool = _FakePool(rows=rows)
    result = await _search(
        "insulin resistance", k=5, embed=_fake_embed, pool_factory=_factory(pool)
    )
    assert result.abstain is True
    assert "too distant" in (result.abstain_reason or "")
    assert result.chunks == []


@pytest.mark.asyncio
async def test_search_clamps_k_and_only_queries_approved() -> None:
    pool = _FakePool(rows=[])
    await _search("query", k=1000, embed=_fake_embed, pool_factory=_factory(pool))
    assert pool.cursor.last_params is not None
    # last_params = (embedding, embedding, k)
    assert pool.cursor.last_params[2] == 10
    assert pool.cursor.last_sql is not None
    assert "review_status = 'approved'" in pool.cursor.last_sql
    assert "embedding is not null" in pool.cursor.last_sql
