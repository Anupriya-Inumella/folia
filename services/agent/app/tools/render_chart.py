"""`renderChart` tool: LLM-authored small charts.

Same shape as renderTable — validation here keeps the client renderer simple.
We only support line / bar / scatter today; extend the Pydantic union first.
"""

from __future__ import annotations

from typing import Any

from langchain_core.tools import tool
from pydantic import ValidationError

from app.agent.blocks import ChartBlock, ChartSeries, ChartSeriesPoint
from app.tools._audit_helper import audited_call


def _build(
    kind: str,
    series: list[dict[str, Any]],
    title: str | None,
    x_label: str | None,
    y_label: str | None,
) -> dict:
    if not series:
        raise ValueError("renderChart requires at least one series.")

    built: list[ChartSeries] = []
    for s_idx, raw in enumerate(series):
        if not isinstance(raw, dict):
            raise ValueError(f"series[{s_idx}] is not an object")
        name = raw.get("name")
        points_raw = raw.get("data")
        if not name or not isinstance(name, str):
            raise ValueError(f"series[{s_idx}] must have a string 'name'")
        if not isinstance(points_raw, list) or not points_raw:
            raise ValueError(f"series[{s_idx}] must have a non-empty 'data' list")
        try:
            points = [ChartSeriesPoint(**p) for p in points_raw]
        except (ValidationError, TypeError) as exc:
            raise ValueError(f"series[{s_idx}] has malformed points: {exc}") from exc
        built.append(ChartSeries(name=name, data=points))

    try:
        block = ChartBlock(
            kind=kind,  # type: ignore[arg-type]
            title=title,
            x_label=x_label,
            y_label=y_label,
            series=built,
        )
    except ValidationError as exc:
        raise ValueError(f"Invalid chart: {exc}") from exc
    return block.model_dump()


@tool("renderChart")
async def render_chart(
    kind: str,
    series: list[dict[str, Any]],
    title: str | None = None,
    x_label: str | None = None,
    y_label: str | None = None,
) -> dict:
    """Plot numerical data.

    Use when the user shared numbers or asked to visualize a trend — e.g.
    cycle lengths over months, symptom scores over weeks, lab values over time.
    Do NOT invent data. If the user has not shared numbers, do not use this tool.

    Args:
        kind: "line" | "bar" | "scatter".
        series: [{"name": "Energy", "data": [{"x": "Week 1", "y": 3}, ...]}, ...].
            Every series needs a name and a non-empty list of {x, y} points.
            x is a label (string); y is a number.
        title, x_label, y_label: Optional human-readable labels.

    Returns a fully structured ChartBlock. Do NOT also restate the numbers as
    prose; the client renders the chart.
    """

    async def impl() -> dict:
        return _build(
            kind=kind,
            series=series,
            title=title,
            x_label=x_label,
            y_label=y_label,
        )

    return await audited_call(
        tool_name="renderChart",
        input_payload={
            "kind": kind,
            "series": series,
            "title": title,
            "x_label": x_label,
            "y_label": y_label,
        },
        impl=impl,
    )
