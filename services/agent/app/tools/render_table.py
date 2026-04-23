"""`renderTable` tool: LLM-authored comparison tables.

Unlike breathwork/meditation, table content comes from the LLM — the table
summarizes what it was *just* about to say in prose anyway. The tool exists
to guarantee the payload is well-shaped so the client renderer can be simple.

Validation rules enforced here:
- `columns` must be non-empty and every key must be unique.
- every row's keys must be a subset of declared columns.
- rows cannot be empty (an empty table is a bug, not a UX).
"""

from __future__ import annotations

from typing import Any

from langchain_core.tools import tool
from pydantic import ValidationError

from app.agent.blocks import TableBlock, TableColumn
from app.tools._audit_helper import audited_call


def _build(
    title: str | None,
    columns: list[dict[str, Any]],
    rows: list[dict[str, Any]],
    footnote: str | None,
) -> dict:
    if not columns:
        raise ValueError("renderTable requires at least one column.")
    if not rows:
        raise ValueError("renderTable requires at least one row.")

    try:
        table_columns = [TableColumn(**c) for c in columns]
    except ValidationError as exc:
        raise ValueError(f"Invalid column definition: {exc}") from exc

    col_keys = [c.key for c in table_columns]
    if len(set(col_keys)) != len(col_keys):
        raise ValueError(f"Duplicate column keys: {col_keys}")
    col_key_set = set(col_keys)

    for idx, row in enumerate(rows):
        if not isinstance(row, dict):
            raise ValueError(f"row {idx} is not an object")
        unknown = set(row) - col_key_set
        if unknown:
            raise ValueError(
                f"row {idx} has keys not declared in columns: {sorted(unknown)}. "
                f"Declared keys: {sorted(col_key_set)}."
            )

    block = TableBlock(
        title=title,
        columns=table_columns,
        rows=rows,
        footnote=footnote,
    )
    return block.model_dump()


@tool("renderTable")
async def render_table(
    columns: list[dict[str, Any]],
    rows: list[dict[str, Any]],
    title: str | None = None,
    footnote: str | None = None,
) -> dict:
    """Produce a structured comparison table.

    Use when the user asked to compare things, or when tabular structure is
    clearer than prose (e.g. "spironolactone vs metformin", "lab ranges vs my
    value"). Do NOT use this for bullet lists — prose is better.

    Args:
        columns: [{"key": "metformin", "label": "Metformin", "align": "left"}, ...].
            Each row below must only use these keys. `align` is optional
            (default "left").
        rows: [{"metformin": "...", "spiro": "..."}, ...]. Every dict's keys
            must be a subset of the declared column keys. Values can be strings,
            numbers, or null.
        title: Optional table title.
        footnote: Optional small-print at the bottom of the table.

    Returns a fully structured TableBlock. Do NOT also write the table contents
    as prose; the client renders the block.
    """

    async def impl() -> dict:
        return _build(title=title, columns=columns, rows=rows, footnote=footnote)

    return await audited_call(
        tool_name="renderTable",
        input_payload={
            "title": title,
            "columns": columns,
            "rows": rows,
            "footnote": footnote,
        },
        impl=impl,
    )
