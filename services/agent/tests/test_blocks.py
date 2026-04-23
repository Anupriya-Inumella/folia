"""Schema-level tests for the typed block union.

These are the contract between the agent, the web client, and any future mobile
clients. Changes to the block shapes must not break serialization round-trips
and the discriminator must remain `type`.
"""

from __future__ import annotations

import pytest
from pydantic import TypeAdapter, ValidationError

from app.agent.blocks import (
    AgentResponse,
    Block,
    BreathPhase,
    BreathworkBlock,
    ChartBlock,
    ChartSeries,
    ChartSeriesPoint,
    Citation,
    CitationsBlock,
    MeditationBlock,
    SafetyBlock,
    SafetyResource,
    TableBlock,
    TableColumn,
    TextBlock,
)

_BlockAdapter: TypeAdapter[Block] = TypeAdapter(Block)


def test_text_block_roundtrip() -> None:
    original = TextBlock(body="hello", tone="warm")
    parsed = _BlockAdapter.validate_python(original.model_dump())
    assert isinstance(parsed, TextBlock)
    assert parsed.body == "hello"
    assert parsed.tone == "warm"
    assert parsed.type == "text"


def test_citations_block_roundtrip() -> None:
    block = CitationsBlock(
        citations=[
            Citation(paper_id="p1", excerpt="e1", page=3, section="Results"),
        ]
    )
    parsed = _BlockAdapter.validate_python(block.model_dump())
    assert isinstance(parsed, CitationsBlock)
    assert parsed.citations[0].page == 3


def test_table_block_roundtrip() -> None:
    block = TableBlock(
        title="Lab panel",
        columns=[
            TableColumn(key="marker", label="Marker"),
            TableColumn(key="value", label="Value", align="right"),
        ],
        rows=[
            {"marker": "Fasting insulin", "value": "18 uIU/mL"},
            {"marker": "Triglycerides", "value": "196 mg/dL"},
        ],
    )
    parsed = _BlockAdapter.validate_python(block.model_dump())
    assert isinstance(parsed, TableBlock)
    assert len(parsed.rows) == 2
    assert parsed.columns[1].align == "right"


def test_chart_block_roundtrip() -> None:
    block = ChartBlock(
        kind="line",
        title="Fasting insulin trend",
        x_label="Date",
        y_label="uIU/mL",
        series=[
            ChartSeries(
                name="fasting insulin",
                data=[ChartSeriesPoint(x="2025-01", y=22.0), ChartSeriesPoint(x="2025-06", y=18.0)],
            )
        ],
    )
    parsed = _BlockAdapter.validate_python(block.model_dump())
    assert isinstance(parsed, ChartBlock)
    assert parsed.kind == "line"
    assert parsed.series[0].data[-1].y == 18.0


def test_breathwork_block_roundtrip() -> None:
    block = BreathworkBlock(
        routine_id="vagus-reset",
        title="Vagus nerve reset",
        duration="4 minutes",
        best_for="overwhelm",
        intro="Gentle downshift.",
        cycle_count=8,
        phases=[
            BreathPhase(label="Inhale", seconds=4, instruction="Breathe in."),
            BreathPhase(label="Exhale", seconds=6, instruction="Breathe out slowly."),
        ],
    )
    parsed = _BlockAdapter.validate_python(block.model_dump())
    assert isinstance(parsed, BreathworkBlock)
    assert parsed.cycle_count == 8
    assert parsed.phases[1].seconds == 6


def test_meditation_block_roundtrip() -> None:
    block = MeditationBlock(
        title="Self-love pause",
        duration="3 minutes",
        theme="self-compassion",
        script=["Place hand on chest.", "Speak kindly."],
    )
    parsed = _BlockAdapter.validate_python(block.model_dump())
    assert isinstance(parsed, MeditationBlock)
    assert parsed.script[0].startswith("Place")


def test_safety_block_roundtrip() -> None:
    block = SafetyBlock(
        severity="urgent",
        headline="Please reach out to a trained person now.",
        body="I'm a research tool — these folks are trained and available 24/7.",
        resources=[
            SafetyResource(label="988 Lifeline", detail="988", kind="phone"),
            SafetyResource(label="Crisis Text Line", detail="Text HOME to 741741", kind="text"),
        ],
    )
    parsed = _BlockAdapter.validate_python(block.model_dump())
    assert isinstance(parsed, SafetyBlock)
    assert parsed.severity == "urgent"
    assert parsed.resources[0].kind == "phone"
    assert parsed.resources[1].detail.startswith("Text HOME")


def test_safety_block_defaults_to_elevated() -> None:
    block = SafetyBlock(
        headline="Reaching out is brave.",
        body="Here are some folks who can help.",
        resources=[],
    )
    assert block.severity == "elevated"
    assert block.type == "safety"


def test_safety_block_rejects_bad_severity() -> None:
    with pytest.raises(ValidationError):
        SafetyBlock.model_validate(
            {
                "type": "safety",
                "severity": "code_red",
                "headline": "x",
                "body": "y",
                "resources": [],
            }
        )


def test_discriminator_rejects_unknown_type() -> None:
    with pytest.raises(ValidationError):
        _BlockAdapter.validate_python({"type": "mystery", "body": "x"})


def test_agent_response_roundtrip_heterogeneous() -> None:
    response = AgentResponse(
        blocks=[
            TextBlock(body="Answer.", tone="warm"),
            CitationsBlock(citations=[Citation(paper_id="p1", excerpt="e1")]),
        ],
        abstained=False,
        confidence="high",
        next_step=None,
    )
    raw = response.model_dump_json()
    reparsed = AgentResponse.model_validate_json(raw)
    assert len(reparsed.blocks) == 2
    assert isinstance(reparsed.blocks[0], TextBlock)
    assert isinstance(reparsed.blocks[1], CitationsBlock)
    assert reparsed.confidence == "high"


def test_agent_response_abstention_shape() -> None:
    response = AgentResponse(
        blocks=[TextBlock(body="I can't verify this from the approved corpus.", tone="cautious")],
        abstained=True,
        confidence="low",
        next_step="Approve more papers about this topic.",
    )
    assert response.abstained is True
    assert response.blocks[0].tone == "cautious"
