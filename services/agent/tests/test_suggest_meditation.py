"""Meditation tool: catalog coverage + validation."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.agent.blocks import MeditationBlock
from app.tools.suggest_meditation import MEDITATION_CATALOG, _build, suggest_meditation


def test_catalog_has_expected_ids() -> None:
    assert set(MEDITATION_CATALOG.keys()) == {
        "body_scan_3min",
        "loving_kindness_2min",
        "breath_focus_5min",
        "open_awareness_3min",
    }


@pytest.mark.parametrize("meditation_id", sorted(MEDITATION_CATALOG.keys()))
def test_every_catalog_entry_validates(meditation_id: str) -> None:
    block_dict = _build(meditation_id)
    block = MeditationBlock.model_validate(block_dict)
    assert block.title
    assert block.duration
    assert block.theme
    assert len(block.script) >= 3


def test_unknown_meditation_id_raises() -> None:
    with pytest.raises(ValueError, match="Unknown meditation_id"):
        _build("third_eye_opening")


@pytest.mark.asyncio
async def test_tool_returns_valid_block_and_audits() -> None:
    with patch(
        "app.tools._audit_helper.log_tool_invocation", AsyncMock()
    ) as audit_mock:
        result = await suggest_meditation.ainvoke({"meditation_id": "body_scan_3min"})
    assert result["type"] == "meditation"
    assert result["title"] == "3-Minute Body Scan"
    assert audit_mock.await_count == 1
    assert audit_mock.await_args.kwargs["tool"] == "suggestMeditation"
