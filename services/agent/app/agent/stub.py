"""Stub agent used in Chunk 1.

This does NOT call any LLM or DB. It returns a deterministic block sequence so
the SSE wire protocol, block schemas, and downstream client renderers can be
tested before the real agent is wired in (Chunk 2).
"""

from __future__ import annotations

from collections.abc import AsyncIterator

from app.agent.blocks import (
    AgentResponse,
    Block,
    Citation,
    CitationsBlock,
    TextBlock,
)


def _demo_blocks(message: str) -> list[Block]:
    body = (
        "Hi, this is the Folia agent stub. The real health-psychologist agent is being "
        f"wired up in Chunk 2.\n\nYou said: {message!r}"
    )
    text = TextBlock(body=body, tone="warm")
    citations = CitationsBlock(
        citations=[
            Citation(
                paper_id="demo-paper",
                paper_title="Demo citation (replace in Chunk 2)",
                doi="10.1000/demo",
                section="Results",
                page=1,
                excerpt=(
                    "This excerpt is a placeholder. In Chunk 2 the "
                    "queryResearchPapers tool returns real approved chunks."
                ),
            )
        ]
    )
    return [text, citations]


async def stub_agent_turn(
    *,
    user_id: str,
    message: str,
    chat_session_id: str | None = None,
) -> AsyncIterator[Block | AgentResponse]:
    """Yield blocks one-by-one then a final AgentResponse envelope."""
    _ = (user_id, chat_session_id)  # real agent uses these in runner.py
    blocks = _demo_blocks(message)
    for block in blocks:
        yield block
    yield AgentResponse(
        blocks=blocks,
        abstained=False,
        confidence="low",
        next_step="Wire up the real health-psychologist agent in Chunk 2.",
    )
