"""`queryResearchPapers` tool: vector-search the approved PCOS corpus.

Contract:
- Input: natural-language query + optional k.
- Output: dict matching `PaperSearchResult` — list of chunks with paper metadata
  + a `abstain` flag when the best match is too distant or corpus is empty.
- Side-effect: writes one row to `agent_tool_invocations` per call (best-effort).

Design notes:
- Similarity is cosine distance via pgvector (`<=>`): smaller = more similar.
  Distance above SIMILARITY_THRESHOLD means we should abstain rather than guess.
- We only search papers where `review_status = 'approved'`. Admin must approve
  papers before the agent will cite them.
- Embeddings are produced with the same OpenAI model as ingestion
  (`text-embedding-3-small`, 1536 dims) so the vectors align.
"""

from __future__ import annotations

import json
import logging
import time
from typing import Protocol

from langchain_core.tools import tool
from pydantic import BaseModel, Field

from app.db.audit import log_tool_invocation
from app.db.embeddings import embed_one, format_pgvector
from app.db.pool import get_pool

SIMILARITY_THRESHOLD = 0.8  # pgvector cosine distance; lower = more similar.

_log = logging.getLogger(__name__)


class RetrievedChunk(BaseModel):
    paper_id: str
    paper_title: str | None = None
    doi: str | None = None
    section: str = "Body"
    page: int = 1
    excerpt: str
    distance: float


class PaperSearchResult(BaseModel):
    chunks: list[RetrievedChunk] = Field(default_factory=list)
    abstain: bool = False
    abstain_reason: str | None = None


class _Embedder(Protocol):
    async def __call__(self, text: str) -> list[float]: ...


class _Pool(Protocol):
    def connection(self): ...  # returns an async context manager


async def _search(
    query: str,
    k: int,
    *,
    embed: _Embedder | None = None,
    pool_factory=None,
) -> PaperSearchResult:
    """Core retrieval, injectable for tests."""
    query = query.strip()
    if not query:
        return PaperSearchResult(abstain=True, abstain_reason="Empty query.")

    k = max(1, min(k, 10))

    embed_fn = embed or embed_one
    embedding = await embed_fn(query)
    emb_literal = format_pgvector(embedding)

    pool = await (pool_factory() if pool_factory else get_pool())
    sql = """
        select
            c.id,
            c.paper_id,
            p.title,
            p.doi,
            c.section,
            c.page_number,
            c.content,
            c.embedding <=> %s::vector as distance
        from paper_chunks c
        join papers p on p.id = c.paper_id
        where p.review_status = 'approved'
          and c.embedding is not null
        order by c.embedding <=> %s::vector
        limit %s
    """
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(sql, (emb_literal, emb_literal, k))
            rows = await cur.fetchall()

    if not rows:
        return PaperSearchResult(
            abstain=True,
            abstain_reason="No approved papers in the corpus yet.",
        )

    top_distance = float(rows[0][7])
    if top_distance > SIMILARITY_THRESHOLD:
        return PaperSearchResult(
            abstain=True,
            abstain_reason=(
                f"Closest match is too distant (cosine distance {top_distance:.3f} "
                f"> threshold {SIMILARITY_THRESHOLD})."
            ),
        )

    chunks = [
        RetrievedChunk(
            paper_id=str(row[1]),
            paper_title=row[2],
            doi=row[3],
            section=row[4] or "Body",
            page=row[5] or 1,
            excerpt=row[6],
            distance=float(row[7]),
        )
        for row in rows
    ]
    return PaperSearchResult(chunks=chunks, abstain=False)


@tool("queryResearchPapers")
async def query_research_papers(query: str, k: int = 6) -> dict:
    """Search the approved PCOS research corpus for chunks relevant to `query`.

    Call this BEFORE making any clinical or research claim. Returns a set of
    passages with paper metadata. If `abstain=true` you MUST abstain: do not
    fabricate an answer; tell the user the research does not cover this yet.

    Args:
        query: The research question or topic to search for. Plain natural
            language is best ("insulin resistance exercise PCOS").
        k: Number of top chunks to return. Keep small (3-6).
    """
    started = time.monotonic()
    error: str | None = None
    result: PaperSearchResult = PaperSearchResult()
    try:
        result = await _search(query, k)
        return result.model_dump()
    except Exception as exc:
        error = f"{type(exc).__name__}: {exc}"
        _log.exception("queryResearchPapers failed")
        raise
    finally:
        latency_ms = int((time.monotonic() - started) * 1000)
        await log_tool_invocation(
            tool="queryResearchPapers",
            input={"query": query, "k": k},
            output=json.loads(result.model_dump_json()),
            error=error,
            latency_ms=latency_ms,
        )
