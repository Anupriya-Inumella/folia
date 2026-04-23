"""Agent state carried through the LangGraph graph.

Populated in Chunk 2. Kept here now so block/state contracts are imported from
one place and tests can evolve without churn.
"""

from __future__ import annotations

from pydantic import BaseModel, Field

from app.agent.blocks import Block, Citation


class AgentState(BaseModel):
    """Working state for a single chat turn."""

    user_id: str
    chat_session_id: str | None = None
    message: str

    semantic_recall: list[str] = Field(default_factory=list)
    working_memory_markdown: str = ""
    recent_messages: list[dict] = Field(default_factory=list)

    blocks: list[Block] = Field(default_factory=list)
    citations: list[Citation] = Field(default_factory=list)
    abstained: bool = False
    confidence: str = "medium"
    next_step: str | None = None
