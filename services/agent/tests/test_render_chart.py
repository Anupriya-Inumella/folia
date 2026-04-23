"""renderChart validation tests."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.agent.blocks import ChartBlock
from app.tools.render_chart import _build, render_chart


def test_build_happy_path_line() -> None:
    block_dict = _build(
        kind="line",
        title="Cycle length over months",
        x_label="Month",
        y_label="Days",
        series=[
            {
                "name": "Cycle length",
                "data": [
                    {"x": "Jan", "y": 34},
                    {"x": "Feb", "y": 31},
                    {"x": "Mar", "y": 29},
                ],
            }
        ],
    )
    block = ChartBlock.model_validate(block_dict)
    assert block.kind == "line"
    assert len(block.series[0].data) == 3


def test_empty_series_raises() -> None:
    with pytest.raises(ValueError, match="at least one series"):
        _build(kind="bar", series=[], title=None, x_label=None, y_label=None)


def test_series_without_name_raises() -> None:
    with pytest.raises(ValueError, match="must have a string 'name'"):
        _build(
            kind="line",
            series=[{"data": [{"x": "a", "y": 1}]}],
            title=None,
            x_label=None,
            y_label=None,
        )


def test_series_without_points_raises() -> None:
    with pytest.raises(ValueError, match="non-empty 'data'"):
        _build(
            kind="line",
            series=[{"name": "x", "data": []}],
            title=None,
            x_label=None,
            y_label=None,
        )


def test_malformed_points_raises() -> None:
    with pytest.raises(ValueError, match="malformed points"):
        _build(
            kind="line",
            series=[{"name": "x", "data": [{"x": "a"}]}],  # missing y
            title=None,
            x_label=None,
            y_label=None,
        )


def test_invalid_kind_raises() -> None:
    with pytest.raises(ValueError, match="Invalid chart"):
        _build(
            kind="pie",  # not in the union
            series=[{"name": "x", "data": [{"x": "a", "y": 1}]}],
            title=None,
            x_label=None,
            y_label=None,
        )


@pytest.mark.asyncio
async def test_tool_audits_and_returns_block() -> None:
    with patch(
        "app.tools._audit_helper.log_tool_invocation", AsyncMock()
    ) as audit_mock:
        result = await render_chart.ainvoke(
            {
                "kind": "bar",
                "series": [{"name": "Energy", "data": [{"x": "Mon", "y": 3}]}],
            }
        )
    assert result["type"] == "chart"
    assert audit_mock.await_args.kwargs["tool"] == "renderChart"
