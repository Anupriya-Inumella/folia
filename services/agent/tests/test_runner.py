"""Runner tests with the LLM agent swapped for a scripted fake.

The fake agent replays a hand-authored message trace so we can verify:
- the runner turns ToolMessages into CitationsBlocks,
- final text becomes a TextBlock,
- abstention flags flow through,
- the audit log is best-effort (missing DB does not crash the turn).
"""

from __future__ import annotations

import json
from typing import Any
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.agent import runner as runner_module
from app.agent.blocks import (
    AgentResponse,
    BreathworkBlock,
    ChartBlock,
    CitationsBlock,
    MeditationBlock,
    TableBlock,
    TextBlock,
)
from app.tools.suggest_breathwork import _build as _build_breathwork
from app.tools.suggest_meditation import _build as _build_meditation


class _FakeAgent:
    def __init__(self, messages: list[Any]) -> None:
        self._messages = messages

    async def ainvoke(self, payload: dict) -> dict:
        _ = payload
        return {"messages": self._messages}


def _install_fake(monkeypatch: pytest.MonkeyPatch, messages: list[Any]) -> None:
    runner_module.reset_agent_cache()
    monkeypatch.setattr(runner_module, "_agent_cache", _FakeAgent(messages))


def _tool_payload(chunks: list[dict], abstain: bool = False) -> str:
    return json.dumps({"chunks": chunks, "abstain": abstain})


@pytest.mark.asyncio
async def test_runner_grounded_answer_emits_text_and_citations(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    paper_id = str(uuid4())
    trace = [
        HumanMessage(content="Does exercise help insulin resistance in PCOS?"),
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "queryResearchPapers",
                    "args": {"query": "exercise insulin resistance PCOS"},
                    "id": "t1",
                    "type": "tool_call",
                }
            ],
        ),
        ToolMessage(
            content=_tool_payload(
                [
                    {
                        "paper_id": paper_id,
                        "paper_title": "Exercise and Insulin Sensitivity in PCOS",
                        "doi": "10.1234/x.y",
                        "section": "Results",
                        "page": 4,
                        "excerpt": "Combined training improved HOMA-IR.",
                        "distance": 0.22,
                    }
                ]
            ),
            name="queryResearchPapers",
            tool_call_id="t1",
        ),
        AIMessage(
            content=(
                "Research suggests combined resistance and aerobic training "
                "can improve insulin sensitivity in PCOS. A gentle next step: "
                "try tracking energy on active vs rest days for one cycle."
            )
        ),
    ]
    _install_fake(monkeypatch, trace)

    with patch("app.db.audit.get_pool", AsyncMock(side_effect=RuntimeError("no db"))):
        events = []
        async for ev in runner_module.run_agent_turn(
            user_id=str(uuid4()),
            message="Does exercise help insulin resistance in PCOS?",
        ):
            events.append(ev)

    assert len(events) == 3
    assert isinstance(events[0], TextBlock)
    assert "insulin sensitivity" in events[0].body.lower()
    assert events[0].tone == "warm"

    assert isinstance(events[1], CitationsBlock)
    assert len(events[1].citations) == 1
    assert events[1].citations[0].paper_id == paper_id
    assert events[1].citations[0].section == "Results"

    final = events[2]
    assert isinstance(final, AgentResponse)
    assert final.abstained is False
    assert final.confidence == "medium"
    assert len(final.blocks) == 2


@pytest.mark.asyncio
async def test_runner_abstains_when_tool_abstains(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    trace = [
        HumanMessage(content="Tell me about chakras and PCOS."),
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "queryResearchPapers",
                    "args": {"query": "chakras PCOS"},
                    "id": "t1",
                    "type": "tool_call",
                }
            ],
        ),
        ToolMessage(
            content=_tool_payload([], abstain=True),
            name="queryResearchPapers",
            tool_call_id="t1",
        ),
        AIMessage(
            content=(
                "I could not verify this from the approved research corpus. "
                "Would you like to narrow the question or add papers on this topic?"
            )
        ),
    ]
    _install_fake(monkeypatch, trace)

    with patch("app.db.audit.get_pool", AsyncMock(side_effect=RuntimeError("no db"))):
        events = []
        async for ev in runner_module.run_agent_turn(
            user_id=str(uuid4()),
            message="Tell me about chakras and PCOS.",
        ):
            events.append(ev)

    # text + done only (no citations)
    assert len(events) == 2
    assert isinstance(events[0], TextBlock)
    assert events[0].tone == "cautious"
    assert "could not verify" in events[0].body.lower()

    final = events[1]
    assert isinstance(final, AgentResponse)
    assert final.abstained is True
    assert final.confidence == "low"


@pytest.mark.asyncio
async def test_runner_dedupes_citations_across_multiple_tool_calls(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    paper_a = str(uuid4())
    paper_b = str(uuid4())
    chunk_a = {
        "paper_id": paper_a,
        "paper_title": "A",
        "doi": None,
        "section": "Intro",
        "page": 1,
        "excerpt": "A1",
        "distance": 0.1,
    }
    chunk_b = {
        "paper_id": paper_b,
        "paper_title": "B",
        "doi": None,
        "section": "Intro",
        "page": 1,
        "excerpt": "B1",
        "distance": 0.2,
    }
    trace = [
        HumanMessage(content="q"),
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "queryResearchPapers",
                    "args": {"query": "x"},
                    "id": "t1",
                    "type": "tool_call",
                }
            ],
        ),
        ToolMessage(
            content=_tool_payload([chunk_a, chunk_b]),
            name="queryResearchPapers",
            tool_call_id="t1",
        ),
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "queryResearchPapers",
                    "args": {"query": "y"},
                    "id": "t2",
                    "type": "tool_call",
                }
            ],
        ),
        ToolMessage(
            # paper_a is repeated; should be deduped
            content=_tool_payload([chunk_a]),
            name="queryResearchPapers",
            tool_call_id="t2",
        ),
        AIMessage(content="Based on the evidence, here is a warm answer."),
    ]
    _install_fake(monkeypatch, trace)

    with patch("app.db.audit.get_pool", AsyncMock(side_effect=RuntimeError("no db"))):
        events = []
        async for ev in runner_module.run_agent_turn(
            user_id=str(uuid4()),
            message="q",
        ):
            events.append(ev)

    citations_block = next(e for e in events if isinstance(e, CitationsBlock))
    paper_ids = [c.paper_id for c in citations_block.citations]
    assert paper_ids == [paper_a, paper_b]


@pytest.mark.asyncio
async def test_runner_emits_breathwork_block_in_order(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    breathwork_payload = _build_breathwork("box_breathing")
    trace = [
        HumanMessage(content="I'm feeling overwhelmed, can you help me breathe?"),
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "suggestBreathworkExercise",
                    "args": {"routine_id": "box_breathing"},
                    "id": "t1",
                    "type": "tool_call",
                }
            ],
        ),
        ToolMessage(
            content=json.dumps(breathwork_payload),
            name="suggestBreathworkExercise",
            tool_call_id="t1",
        ),
        AIMessage(
            content=(
                "I hear you — let's take a moment. Try this short box-breathing cycle with me."
            )
        ),
    ]
    _install_fake(monkeypatch, trace)

    with patch("app.db.audit.get_pool", AsyncMock(side_effect=RuntimeError("no db"))):
        events = []
        async for ev in runner_module.run_agent_turn(
            user_id=str(uuid4()),
            message="I'm feeling overwhelmed.",
        ):
            events.append(ev)

    # text + breathwork + done, no citations
    assert [type(e).__name__ for e in events] == [
        "TextBlock",
        "BreathworkBlock",
        "AgentResponse",
    ]
    breathwork = events[1]
    assert isinstance(breathwork, BreathworkBlock)
    assert breathwork.routine_id == "box_breathing"

    final = events[2]
    assert isinstance(final, AgentResponse)
    assert final.abstained is False
    assert final.confidence == "medium"


@pytest.mark.asyncio
async def test_runner_emits_meditation_block(monkeypatch: pytest.MonkeyPatch) -> None:
    meditation_payload = _build_meditation("body_scan_3min")
    trace = [
        HumanMessage(content="Can you give me a short meditation?"),
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "suggestMeditation",
                    "args": {"meditation_id": "body_scan_3min"},
                    "id": "t1",
                    "type": "tool_call",
                }
            ],
        ),
        ToolMessage(
            content=json.dumps(meditation_payload),
            name="suggestMeditation",
            tool_call_id="t1",
        ),
        AIMessage(content="Here's a gentle body scan you can try right now."),
    ]
    _install_fake(monkeypatch, trace)

    with patch("app.db.audit.get_pool", AsyncMock(side_effect=RuntimeError("no db"))):
        events = []
        async for ev in runner_module.run_agent_turn(
            user_id=str(uuid4()), message="short meditation pls"
        ):
            events.append(ev)

    types = [type(e).__name__ for e in events]
    assert types == ["TextBlock", "MeditationBlock", "AgentResponse"]
    meditation = events[1]
    assert isinstance(meditation, MeditationBlock)
    assert meditation.title == "3-Minute Body Scan"


@pytest.mark.asyncio
async def test_runner_emits_table_block_then_citations(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    paper_id = str(uuid4())
    citations_payload = {
        "chunks": [
            {
                "paper_id": paper_id,
                "paper_title": "A",
                "doi": None,
                "section": "Intro",
                "page": 1,
                "excerpt": "...",
                "distance": 0.2,
            }
        ],
        "abstain": False,
    }
    table_payload = {
        "type": "table",
        "title": "Metformin vs Spironolactone",
        "columns": [
            {"key": "drug", "label": "Drug", "align": "left"},
            {"key": "effect", "label": "Effect", "align": "left"},
        ],
        "rows": [
            {"drug": "Metformin", "effect": "Insulin sensitizer"},
            {"drug": "Spironolactone", "effect": "Anti-androgen"},
        ],
        "footnote": None,
    }
    trace = [
        HumanMessage(content="Compare metformin and spironolactone"),
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "queryResearchPapers",
                    "args": {"query": "metformin spironolactone PCOS"},
                    "id": "t1",
                    "type": "tool_call",
                }
            ],
        ),
        ToolMessage(
            content=json.dumps(citations_payload),
            name="queryResearchPapers",
            tool_call_id="t1",
        ),
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "renderTable",
                    "args": {"columns": table_payload["columns"], "rows": table_payload["rows"]},
                    "id": "t2",
                    "type": "tool_call",
                }
            ],
        ),
        ToolMessage(
            content=json.dumps(table_payload),
            name="renderTable",
            tool_call_id="t2",
        ),
        AIMessage(content="Both are used in PCOS; here's a quick side-by-side."),
    ]
    _install_fake(monkeypatch, trace)

    with patch("app.db.audit.get_pool", AsyncMock(side_effect=RuntimeError("no db"))):
        events = []
        async for ev in runner_module.run_agent_turn(
            user_id=str(uuid4()), message="compare"
        ):
            events.append(ev)

    types = [type(e).__name__ for e in events]
    # expected order: TextBlock, TableBlock, CitationsBlock, AgentResponse
    assert types == ["TextBlock", "TableBlock", "CitationsBlock", "AgentResponse"]
    table = events[1]
    assert isinstance(table, TableBlock)
    assert len(table.rows) == 2
    citations = events[2]
    assert isinstance(citations, CitationsBlock)
    assert citations.citations[0].paper_id == paper_id

    final = events[3]
    assert isinstance(final, AgentResponse)
    assert final.confidence == "medium"


@pytest.mark.asyncio
async def test_runner_emits_chart_block(monkeypatch: pytest.MonkeyPatch) -> None:
    chart_payload = {
        "type": "chart",
        "kind": "line",
        "title": "Cycle length",
        "x_label": "Month",
        "y_label": "Days",
        "series": [
            {
                "name": "Cycle",
                "data": [{"x": "Jan", "y": 34}, {"x": "Feb", "y": 31}],
            }
        ],
    }
    trace = [
        HumanMessage(content="Plot my cycles"),
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "renderChart",
                    "args": {"kind": "line", "series": chart_payload["series"]},
                    "id": "t1",
                    "type": "tool_call",
                }
            ],
        ),
        ToolMessage(
            content=json.dumps(chart_payload),
            name="renderChart",
            tool_call_id="t1",
        ),
        AIMessage(content="Here's the shape of the last two months."),
    ]
    _install_fake(monkeypatch, trace)

    with patch("app.db.audit.get_pool", AsyncMock(side_effect=RuntimeError("no db"))):
        events = []
        async for ev in runner_module.run_agent_turn(
            user_id=str(uuid4()), message="plot"
        ):
            events.append(ev)

    types = [type(e).__name__ for e in events]
    assert types == ["TextBlock", "ChartBlock", "AgentResponse"]
    chart = events[1]
    assert isinstance(chart, ChartBlock)
    assert chart.kind == "line"


@pytest.mark.asyncio
async def test_runner_ignores_malformed_special_block(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Agent misfires → runner drops the bad block, keeps the turn alive."""
    trace = [
        HumanMessage(content="table pls"),
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "renderTable",
                    "args": {"columns": [], "rows": []},
                    "id": "t1",
                    "type": "tool_call",
                }
            ],
        ),
        ToolMessage(
            # deliberately malformed — missing required `rows` and `columns`
            content=json.dumps({"type": "table", "title": "oops"}),
            name="renderTable",
            tool_call_id="t1",
        ),
        AIMessage(content="I couldn't build that table cleanly — try rephrasing."),
    ]
    _install_fake(monkeypatch, trace)

    with patch("app.db.audit.get_pool", AsyncMock(side_effect=RuntimeError("no db"))):
        events = []
        async for ev in runner_module.run_agent_turn(
            user_id=str(uuid4()), message="x"
        ):
            events.append(ev)

    # Bad table dropped; turn still ends cleanly with just text + done.
    types = [type(e).__name__ for e in events]
    assert types == ["TextBlock", "AgentResponse"]


@pytest.mark.asyncio
async def test_runner_injects_memory_into_turn_messages(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """When the loader returns a non-empty snapshot, the runner prepends a
    SystemMessage with the memory markdown BEFORE the HumanMessage."""
    from app.memory.loader import MemorySnapshot, ProfileFact

    captured: dict[str, Any] = {}

    class _CapturingAgent:
        async def ainvoke(self, payload: dict) -> dict:
            captured["messages"] = payload["messages"]
            return {
                "messages": [AIMessage(content="Here's a thought based on what I remember.")]
            }

    runner_module.reset_agent_cache()
    monkeypatch.setattr(runner_module, "_agent_cache", _CapturingAgent())

    snapshot = MemorySnapshot(
        user_id=None,
        working_memory="Prefers gentle mornings.",
        facts=[ProfileFact("cycle", "cycle_length_days", 34, "days", "high", "2026-04-01")],
    )

    with (
        patch(
            "app.agent.runner.load_memory_snapshot", AsyncMock(return_value=snapshot)
        ),
        patch("app.db.audit.get_pool", AsyncMock(side_effect=RuntimeError("no db"))),
    ):
        events = []
        async for ev in runner_module.run_agent_turn(
            user_id=str(uuid4()), message="what should I try today?"
        ):
            events.append(ev)

    msgs = captured["messages"]
    # First message should be the memory SystemMessage, second the user's turn.
    assert len(msgs) == 2
    assert msgs[0].__class__.__name__ == "SystemMessage"
    assert "WHAT YOU REMEMBER" in msgs[0].content
    assert "Prefers gentle mornings." in msgs[0].content
    assert "cycle_length_days" in msgs[0].content
    assert msgs[1].__class__.__name__ == "HumanMessage"
    assert msgs[1].content == "what should I try today?"


@pytest.mark.asyncio
async def test_runner_skips_memory_injection_when_snapshot_empty(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """No memory = no extra SystemMessage. Just the human turn goes in."""
    from app.memory.loader import MemorySnapshot

    captured: dict[str, Any] = {}

    class _CapturingAgent:
        async def ainvoke(self, payload: dict) -> dict:
            captured["messages"] = payload["messages"]
            return {"messages": [AIMessage(content="hi")]}

    runner_module.reset_agent_cache()
    monkeypatch.setattr(runner_module, "_agent_cache", _CapturingAgent())

    with (
        patch(
            "app.agent.runner.load_memory_snapshot",
            AsyncMock(return_value=MemorySnapshot(user_id=None)),
        ),
        patch("app.db.audit.get_pool", AsyncMock(side_effect=RuntimeError("no db"))),
    ):
        async for _ in runner_module.run_agent_turn(
            user_id=str(uuid4()), message="hello"
        ):
            pass

    msgs = captured["messages"]
    assert len(msgs) == 1
    assert msgs[0].__class__.__name__ == "HumanMessage"
