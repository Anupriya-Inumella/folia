"""renderTable validation tests."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.agent.blocks import TableBlock
from app.tools.render_table import _build, render_table


def test_build_happy_path() -> None:
    block_dict = _build(
        title="Comparison",
        columns=[
            {"key": "drug", "label": "Drug"},
            {"key": "effect", "label": "Primary effect", "align": "left"},
        ],
        rows=[
            {"drug": "Metformin", "effect": "Insulin sensitizer"},
            {"drug": "Spironolactone", "effect": "Anti-androgen"},
        ],
        footnote="Not medical advice.",
    )
    block = TableBlock.model_validate(block_dict)
    assert block.title == "Comparison"
    assert len(block.rows) == 2


def test_no_columns_raises() -> None:
    with pytest.raises(ValueError, match="at least one column"):
        _build(title=None, columns=[], rows=[{"x": "y"}], footnote=None)


def test_no_rows_raises() -> None:
    with pytest.raises(ValueError, match="at least one row"):
        _build(
            title=None,
            columns=[{"key": "a", "label": "A"}],
            rows=[],
            footnote=None,
        )


def test_duplicate_column_keys_raises() -> None:
    with pytest.raises(ValueError, match="Duplicate column keys"):
        _build(
            title=None,
            columns=[
                {"key": "a", "label": "A"},
                {"key": "a", "label": "A2"},
            ],
            rows=[{"a": 1}],
            footnote=None,
        )


def test_row_with_unknown_key_raises() -> None:
    with pytest.raises(ValueError, match="row 0 has keys not declared"):
        _build(
            title=None,
            columns=[{"key": "a", "label": "A"}],
            rows=[{"a": 1, "b": 2}],
            footnote=None,
        )


@pytest.mark.asyncio
async def test_tool_audits_and_returns_block() -> None:
    with patch(
        "app.tools._audit_helper.log_tool_invocation", AsyncMock()
    ) as audit_mock:
        result = await render_table.ainvoke(
            {
                "columns": [
                    {"key": "a", "label": "A"},
                    {"key": "b", "label": "B"},
                ],
                "rows": [{"a": "1", "b": "2"}],
                "title": "t",
            }
        )
    assert result["type"] == "table"
    assert audit_mock.await_args.kwargs["tool"] == "renderTable"
