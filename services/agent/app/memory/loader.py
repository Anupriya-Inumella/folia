"""Read per-patient memory and render it as a compact markdown system message.

Contract:
    snapshot = await load_memory_snapshot(user_id)
    markdown = render_memory_markdown(snapshot)

If the user isn't in `beta_users` (dev/test), or the DB is unreachable, we
return an empty snapshot and no memory gets injected. The agent simply behaves
as if it has no prior context, which is the right fallback.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID

from app.db.pool import get_pool

_log = logging.getLogger(__name__)

_RECENT_EXERCISE_LIMIT = 5


@dataclass
class ProfileFact:
    category: str
    key: str
    value: Any
    unit: str | None
    confidence: str
    valid_from: str  # iso8601


@dataclass
class ExerciseEntry:
    kind: str
    exercise_id: str
    helpful: bool | None
    note: str | None
    created_at: str


@dataclass
class MemorySnapshot:
    user_id: UUID | None
    working_memory: str = ""
    facts: list[ProfileFact] = field(default_factory=list)
    recent_exercises: list[ExerciseEntry] = field(default_factory=list)

    @property
    def is_empty(self) -> bool:
        return (
            not self.working_memory.strip()
            and not self.facts
            and not self.recent_exercises
        )


def _safe_uuid(value: str | None) -> UUID | None:
    if not value:
        return None
    try:
        return UUID(value)
    except (ValueError, TypeError):
        return None


async def load_memory_snapshot(user_id: str | None) -> MemorySnapshot:
    """Fetch the three memory layers for this user. Empty on any failure."""
    user_uuid = _safe_uuid(user_id)
    if user_uuid is None:
        return MemorySnapshot(user_id=None)

    try:
        pool = await get_pool()
    except Exception as exc:  # DB not configured / not reachable
        _log.warning("memory pool unavailable: %s", exc)
        return MemorySnapshot(user_id=user_uuid)

    snapshot = MemorySnapshot(user_id=user_uuid)

    try:
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    "select markdown from agent_working_memory where user_id = %s",
                    (user_uuid,),
                )
                row = await cur.fetchone()
                if row and row[0]:
                    snapshot.working_memory = row[0]

            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    select category, key, value, unit, confidence, valid_from
                    from patient_profile_facts
                    where user_id = %s and valid_to is null
                    order by category, key
                    """,
                    (user_uuid,),
                )
                fact_rows = await cur.fetchall()
                for category, key, value, unit, confidence, valid_from in fact_rows:
                    snapshot.facts.append(
                        ProfileFact(
                            category=category,
                            key=key,
                            value=value,
                            unit=unit,
                            confidence=confidence,
                            valid_from=valid_from.isoformat()
                            if hasattr(valid_from, "isoformat")
                            else str(valid_from),
                        )
                    )

            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    select kind, exercise_id, helpful, note, created_at
                    from patient_exercise_log
                    where user_id = %s
                    order by created_at desc
                    limit %s
                    """,
                    (user_uuid, _RECENT_EXERCISE_LIMIT),
                )
                ex_rows = await cur.fetchall()
                for kind, exercise_id, helpful, note, created_at in ex_rows:
                    snapshot.recent_exercises.append(
                        ExerciseEntry(
                            kind=kind,
                            exercise_id=exercise_id,
                            helpful=helpful,
                            note=note,
                            created_at=created_at.isoformat()
                            if hasattr(created_at, "isoformat")
                            else str(created_at),
                        )
                    )
    except Exception as exc:
        _log.warning("memory load failed for user=%s: %s", user_uuid, exc)
        return MemorySnapshot(user_id=user_uuid)

    return snapshot


def _format_value(value: Any, unit: str | None) -> str:
    if value is None:
        return "—"
    if isinstance(value, list | dict):
        return str(value)
    s = str(value)
    if unit:
        s = f"{s} {unit}"
    return s


def render_memory_markdown(snapshot: MemorySnapshot) -> str:
    """Render a concise markdown block for the agent's system context.

    Kept short and easy to scan; agent is told not to read it back to the user.
    Returns empty string when there's nothing to share.
    """
    if snapshot.is_empty:
        return ""

    lines: list[str] = ["## WHAT YOU REMEMBER ABOUT THIS PATIENT"]

    lines.append("")
    lines.append("### Your running notes (working memory)")
    if snapshot.working_memory.strip():
        lines.append(snapshot.working_memory.strip())
    else:
        lines.append("_(no notes yet — use `updateWorkingMemory` to add some when relevant)_")

    if snapshot.facts:
        lines.append("")
        lines.append("### Known facts")
        by_category: dict[str, list[ProfileFact]] = {}
        for fact in snapshot.facts:
            by_category.setdefault(fact.category, []).append(fact)
        for category in sorted(by_category.keys()):
            lines.append(f"**{category}**")
            for fact in by_category[category]:
                conf_hint = (
                    f" _(confidence: {fact.confidence})_"
                    if fact.confidence != "medium"
                    else ""
                )
                formatted = _format_value(fact.value, fact.unit)
                lines.append(f"- `{fact.key}`: {formatted}{conf_hint}")

    if snapshot.recent_exercises:
        lines.append("")
        lines.append("### Recent exercises they tried")
        for entry in snapshot.recent_exercises:
            if entry.helpful is True:
                outcome = "helpful"
            elif entry.helpful is False:
                outcome = "not helpful"
            else:
                outcome = "no feedback yet"
            note = f" — {entry.note}" if entry.note else ""
            lines.append(f"- {entry.kind} / `{entry.exercise_id}`: {outcome}{note}")

    lines.append("")
    lines.append(
        "_Use this context naturally. Do NOT list it back to the user. "
        "Do NOT re-ask things you already know._"
    )
    return "\n".join(lines)
