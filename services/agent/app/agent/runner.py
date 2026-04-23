"""Drive one agent turn and yield typed blocks for the SSE endpoint.

The runner wires LangGraph's prebuilt ReAct agent with our persona + tools,
invokes it once per turn, then translates the resulting message trace into
the `Block` union the client understands.

Block-emission order per turn:
    1. TextBlock       — the final AI prose.
    2. Special blocks  — breathwork / meditation / table / chart in the order
                         the LLM called them. Capped at 1 by persona, but we
                         keep the order-preserving logic in code for safety.
    3. CitationsBlock  — aggregated, deduped citations from all
                         queryResearchPapers calls in the turn.

Why not stream tokens? For Chunk 3 we stream whole blocks once the agent
finishes. Token-level streaming adds complexity (and cost) without changing
the patient experience meaningfully. Revisit if chunk latencies grow.
"""

from __future__ import annotations

import json
import logging
from collections.abc import AsyncIterator
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage, ToolMessage
from langchain_openai import ChatOpenAI
from langgraph.prebuilt import create_react_agent
from pydantic import TypeAdapter, ValidationError

from app.agent.blocks import (
    AgentResponse,
    Block,
    BreathworkBlock,
    ChartBlock,
    Citation,
    CitationsBlock,
    MeditationBlock,
    TableBlock,
    TextBlock,
)
from app.agent.context import current_chat_session_id, current_user_id
from app.agent.persona import PERSONA_SYSTEM_PROMPT
from app.config import get_settings
from app.memory import load_memory_snapshot, render_memory_markdown
from app.tools import ALL_TOOLS

_log = logging.getLogger(__name__)

_MAX_CITATIONS = 3

# Map tool name → expected block "type" discriminator.
# Only tools that emit special blocks live here; queryResearchPapers is handled
# separately because its output is a list of citation chunks, not a block.
_SPECIAL_BLOCK_TOOLS: dict[str, str] = {
    "suggestBreathworkExercise": "breathwork",
    "suggestMeditation": "meditation",
    "renderTable": "table",
    "renderChart": "chart",
}

_SPECIAL_BLOCK_ADAPTER: TypeAdapter[
    BreathworkBlock | MeditationBlock | TableBlock | ChartBlock
] = TypeAdapter(BreathworkBlock | MeditationBlock | TableBlock | ChartBlock)

_agent_cache: Any | None = None


def _build_agent() -> Any:
    settings = get_settings()
    if not settings.openai_api_key:
        raise RuntimeError(
            "OPENAI_API_KEY is not set. Configure services/agent/.env before running."
        )
    model = ChatOpenAI(
        model=settings.openai_chat_model,
        api_key=settings.openai_api_key,
        temperature=0.2,
        timeout=30,
    )
    return create_react_agent(
        model=model,
        tools=ALL_TOOLS,
        prompt=PERSONA_SYSTEM_PROMPT,
    )


def _get_agent() -> Any:
    global _agent_cache
    if _agent_cache is None:
        _agent_cache = _build_agent()
    return _agent_cache


def reset_agent_cache() -> None:
    """Tests reach for this after patching config or tools."""
    global _agent_cache
    _agent_cache = None


def _parse_tool_payload(msg: ToolMessage) -> dict | None:
    try:
        payload = json.loads(msg.content) if isinstance(msg.content, str) else msg.content
    except (json.JSONDecodeError, TypeError):
        _log.warning("tool %s had non-JSON content", msg.name)
        return None
    if not isinstance(payload, dict):
        return None
    return payload


def _extract_from_trace(
    messages: list[Any],
) -> tuple[list[Block], list[Citation], bool]:
    """Walk the ReAct trace once; return (special_blocks, citations, tool_abstained).

    special_blocks preserves the order the LLM called the tools. citations are
    deduped across all queryResearchPapers calls and capped at `_MAX_CITATIONS`.
    """
    special_blocks: list[Block] = []
    citations: list[Citation] = []
    seen_papers: set[str] = set()
    tool_abstained = False

    for msg in messages:
        if not isinstance(msg, ToolMessage):
            continue
        payload = _parse_tool_payload(msg)
        if payload is None:
            continue

        if msg.name == "queryResearchPapers":
            if payload.get("abstain") and not payload.get("chunks"):
                tool_abstained = True
                continue
            for chunk in payload.get("chunks", []):
                paper_id = str(chunk.get("paper_id", ""))
                if not paper_id or paper_id in seen_papers:
                    continue
                seen_papers.add(paper_id)
                citations.append(
                    Citation(
                        paper_id=paper_id,
                        paper_title=chunk.get("paper_title"),
                        doi=chunk.get("doi"),
                        section=chunk.get("section"),
                        page=chunk.get("page"),
                        excerpt=chunk.get("excerpt", ""),
                    )
                )
                if len(citations) >= _MAX_CITATIONS:
                    break
            continue

        expected_type = _SPECIAL_BLOCK_TOOLS.get(msg.name or "")
        if expected_type is None:
            continue
        if payload.get("type") != expected_type:
            _log.warning(
                "tool %s returned payload with type=%r, expected %r; skipping",
                msg.name,
                payload.get("type"),
                expected_type,
            )
            continue
        try:
            block = _SPECIAL_BLOCK_ADAPTER.validate_python(payload)
        except ValidationError as exc:
            _log.warning("tool %s returned invalid block: %s", msg.name, exc)
            continue
        special_blocks.append(block)

    return special_blocks, citations, tool_abstained


def _final_text(messages: list[Any]) -> str:
    for msg in reversed(messages):
        content = getattr(msg, "content", None)
        if isinstance(content, str) and content.strip():
            return content.strip()
    return "I could not produce a response. Please try again."


async def run_agent_turn(
    *,
    user_id: str,
    message: str,
    chat_session_id: str | None = None,
) -> AsyncIterator[Block | AgentResponse]:
    """Execute one chat turn and yield blocks, then a final AgentResponse."""
    user_token = current_user_id.set(str(user_id))
    session_token = current_chat_session_id.set(
        str(chat_session_id) if chat_session_id else None
    )
    try:
        agent = _get_agent()

        # Load per-patient memory and inject as a second SystemMessage. The
        # persona (passed at agent construction) is prepended by LangGraph, so
        # the LLM sees: [persona, memory, user_message].
        memory_snapshot = await load_memory_snapshot(str(user_id))
        memory_markdown = render_memory_markdown(memory_snapshot)
        turn_messages: list[Any] = []
        if memory_markdown:
            turn_messages.append(SystemMessage(content=memory_markdown))
        turn_messages.append(HumanMessage(content=message))

        result = await agent.ainvoke({"messages": turn_messages})
        messages = result.get("messages", [])

        final_text = _final_text(messages)
        special_blocks, citations, tool_abstained = _extract_from_trace(messages)

        # "Abstained" = retrieval abstained AND we couldn't produce any
        # evidence-backed answer (no citations, no structured practice block).
        abstained = tool_abstained and not citations and not special_blocks

        blocks: list[Block] = []

        text_block = TextBlock(
            body=final_text,
            tone="cautious" if abstained else "warm",
        )
        blocks.append(text_block)
        yield text_block

        for block in special_blocks:
            blocks.append(block)
            yield block

        if citations:
            citations_block = CitationsBlock(citations=citations)
            blocks.append(citations_block)
            yield citations_block

        if abstained:
            confidence = "low"
        elif citations:
            confidence = "medium"
        elif special_blocks:
            confidence = "medium"
        else:
            confidence = "low"

        yield AgentResponse(
            blocks=blocks,
            abstained=abstained,
            confidence=confidence,
            next_step=None,
        )
    finally:
        current_user_id.reset(user_token)
        current_chat_session_id.reset(session_token)
