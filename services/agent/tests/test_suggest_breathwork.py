"""Breathwork tool: catalog coverage, validation, audit side-effect."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.agent.blocks import BreathworkBlock
from app.tools.suggest_breathwork import BREATHWORK_CATALOG, _build, suggest_breathwork_exercise


def test_catalog_is_nonempty_and_has_expected_ids() -> None:
    assert set(BREATHWORK_CATALOG.keys()) == {
        "box_breathing",
        "478_breathing",
        "physiological_sigh",
        "coherent_breathing",
    }


@pytest.mark.parametrize("routine_id", sorted(BREATHWORK_CATALOG.keys()))
def test_every_catalog_entry_validates_as_breathwork_block(routine_id: str) -> None:
    block_dict = _build(routine_id)
    block = BreathworkBlock.model_validate(block_dict)
    assert block.routine_id == routine_id
    assert block.title
    assert block.duration
    assert block.best_for
    assert block.intro
    assert block.cycle_count >= 1
    assert len(block.phases) >= 2
    for phase in block.phases:
        assert phase.label
        assert phase.seconds >= 1
        assert phase.instruction


def test_unknown_routine_id_raises() -> None:
    with pytest.raises(ValueError, match="Unknown routine_id"):
        _build("pranayama_made_up")


@pytest.mark.asyncio
async def test_tool_returns_valid_block_and_audits() -> None:
    with patch(
        "app.tools._audit_helper.log_tool_invocation", AsyncMock()
    ) as audit_mock:
        result = await suggest_breathwork_exercise.ainvoke({"routine_id": "box_breathing"})
    assert result["type"] == "breathwork"
    assert result["routine_id"] == "box_breathing"
    assert audit_mock.await_count == 1
    kwargs = audit_mock.await_args.kwargs
    assert kwargs["tool"] == "suggestBreathworkExercise"
    assert kwargs["input"] == {"routine_id": "box_breathing"}
    assert kwargs["error"] is None


@pytest.mark.asyncio
async def test_tool_audit_captures_error_on_bad_routine_id() -> None:
    with patch(
        "app.tools._audit_helper.log_tool_invocation", AsyncMock()
    ) as audit_mock:
        with pytest.raises(ValueError, match="Unknown routine_id"):
            await suggest_breathwork_exercise.ainvoke({"routine_id": "nope"})
    assert audit_mock.await_count == 1
    kwargs = audit_mock.await_args.kwargs
    assert kwargs["tool"] == "suggestBreathworkExercise"
    assert kwargs["error"] is not None
    assert "Unknown routine_id" in kwargs["error"]
