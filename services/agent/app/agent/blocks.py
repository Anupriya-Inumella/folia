"""Typed response blocks the agent composes per turn.

The agent returns a list of blocks. Each block has a discriminator `type` so the
client (web or mobile) can pick the right renderer. Pydantic is the source of
truth; `packages/shared/src/blocks.ts` mirrors these for TypeScript clients.

Adding a new block:
  1. Add a new subclass of `BaseBlock` with `type: Literal["..."]`.
  2. Append it to the `Block` union below.
  3. Add the equivalent TS type to `packages/shared/src/blocks.ts`.
  4. Add a renderer in `apps/web/components/blocks/` (Chunk 5).
"""

from __future__ import annotations

from typing import Annotated, Literal
from uuid import uuid4

from pydantic import BaseModel, Field


def _block_id() -> str:
    return str(uuid4())


class BaseBlock(BaseModel):
    id: str = Field(default_factory=_block_id)


class TextBlock(BaseBlock):
    """Plain prose, markdown allowed."""

    type: Literal["text"] = "text"
    body: str
    tone: Literal["neutral", "warm", "cautious", "celebratory"] = "neutral"


class Citation(BaseModel):
    paper_id: str
    paper_title: str | None = None
    doi: str | None = None
    section: str | None = None
    page: int | None = None
    excerpt: str


class CitationsBlock(BaseBlock):
    """Evidence list attached to a prior claim."""

    type: Literal["citations"] = "citations"
    citations: list[Citation]


class TableColumn(BaseModel):
    key: str
    label: str
    align: Literal["left", "center", "right"] = "left"


class TableBlock(BaseBlock):
    """Structured comparison, e.g. lab panel vs reference ranges."""

    type: Literal["table"] = "table"
    title: str | None = None
    columns: list[TableColumn]
    rows: list[dict[str, str | int | float | None]]
    footnote: str | None = None


class ChartSeriesPoint(BaseModel):
    x: str
    y: float


class ChartSeries(BaseModel):
    name: str
    data: list[ChartSeriesPoint]


class ChartBlock(BaseBlock):
    """Trend or comparison; the client renders with Recharts / native chart kit."""

    type: Literal["chart"] = "chart"
    kind: Literal["line", "bar", "scatter"] = "line"
    title: str | None = None
    x_label: str | None = None
    y_label: str | None = None
    series: list[ChartSeries]


class BreathPhase(BaseModel):
    label: str
    seconds: int
    instruction: str


class BreathworkBlock(BaseBlock):
    """Guided breathing exercise rendered as an animated timer."""

    type: Literal["breathwork"] = "breathwork"
    routine_id: str
    title: str
    duration: str
    best_for: str
    intro: str
    cycle_count: int
    phases: list[BreathPhase]


class MeditationBlock(BaseBlock):
    """Scripted short meditation / grounding exercise."""

    type: Literal["meditation"] = "meditation"
    title: str
    duration: str
    theme: str
    script: list[str]


Block = Annotated[
    TextBlock | CitationsBlock | TableBlock | ChartBlock | BreathworkBlock | MeditationBlock,
    Field(discriminator="type"),
]


class AgentResponse(BaseModel):
    """Final envelope returned at the end of a turn."""

    blocks: list[Block]
    abstained: bool = False
    confidence: Literal["low", "medium", "high"] = "medium"
    next_step: str | None = None


__all__ = [
    "AgentResponse",
    "BaseBlock",
    "Block",
    "BreathPhase",
    "BreathworkBlock",
    "ChartBlock",
    "ChartSeries",
    "ChartSeriesPoint",
    "Citation",
    "CitationsBlock",
    "MeditationBlock",
    "TableBlock",
    "TableColumn",
    "TextBlock",
]
