"""`logExerciseFeedback` tool: close the loop on suggested exercises.

Appends a row to `patient_exercise_log`. Used when the user tells us how a
previously suggested breathwork or meditation went. The loader surfaces the
last few rows at the top of every turn so the agent can avoid re-suggesting
something that didn't land.
"""

from __future__ import annotations

from typing import Literal

from langchain_core.tools import tool

from app.agent.context import current_chat_session_id, current_user_id
from app.db.pool import get_pool
from app.tools._audit_helper import audited_call

Kind = Literal["breathwork", "meditation", "grounding", "cbt_reframe"]

_ALLOWED_KINDS = {"breathwork", "meditation", "grounding", "cbt_reframe"}


def _safe_session_uuid(value: str | None):
    from uuid import UUID

    if not value:
        return None
    try:
        return UUID(value)
    except (ValueError, TypeError):
        return None


async def _write(
    user_id: str,
    kind: str,
    exercise_id: str,
    helpful: bool | None,
    note: str | None,
) -> dict:
    if kind not in _ALLOWED_KINDS:
        raise ValueError(f"kind must be one of {sorted(_ALLOWED_KINDS)}, got {kind!r}")
    if not exercise_id or not isinstance(exercise_id, str):
        raise ValueError("exercise_id must be a non-empty string")
    if note is not None and len(note) > 500:
        raise ValueError("note must be ≤ 500 chars")

    session_uuid = _safe_session_uuid(current_chat_session_id.get())

    pool = await get_pool()
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute("select 1 from beta_users where id = %s", (user_id,))
            if not await cur.fetchone():
                raise ValueError(
                    f"user_id {user_id} is not in beta_users; cannot log feedback."
                )

        # FK-safe: null out session_uuid if it doesn't exist.
        if session_uuid is not None:
            async with conn.cursor() as cur:
                await cur.execute(
                    "select 1 from chat_sessions where id = %s",
                    (session_uuid,),
                )
                if not await cur.fetchone():
                    session_uuid = None

        async with conn.cursor() as cur:
            await cur.execute(
                """
                insert into patient_exercise_log
                  (user_id, chat_session_id, kind, exercise_id, helpful, note)
                values (%s, %s, %s, %s, %s, %s)
                returning id
                """,
                (user_id, session_uuid, kind, exercise_id, helpful, note),
            )
            row = await cur.fetchone()

    return {
        "status": "ok",
        "id": str(row[0]) if row else None,
        "kind": kind,
        "exercise_id": exercise_id,
        "helpful": helpful,
    }


@tool("logExerciseFeedback")
async def log_exercise_feedback(
    kind: Kind,
    exercise_id: str,
    helpful: bool | None = None,
    note: str | None = None,
) -> dict:
    """Record patient feedback on a previously suggested exercise.

    Use when the user tells you how an exercise you suggested went — "the box
    breathing helped a lot" or "that meditation was too long". Calling this
    closes the loop so future turns see the feedback and avoid re-suggesting
    things that didn't land.

    Args:
        kind: "breathwork" | "meditation" | "grounding" | "cbt_reframe".
        exercise_id: the id you originally suggested
            (e.g. "box_breathing", "body_scan_3min").
        helpful: True if the user said it helped, False if not, None if they
            didn't say. Do not guess — omit unless they were explicit.
        note: short free-text capturing what they said. Max 500 chars.
    """
    user_id = current_user_id.get()
    if not user_id:
        raise ValueError("No user_id in context; cannot log feedback.")

    async def impl() -> dict:
        return await _write(
            user_id=user_id,
            kind=kind,
            exercise_id=exercise_id,
            helpful=helpful,
            note=note,
        )

    return await audited_call(
        tool_name="logExerciseFeedback",
        input_payload={
            "kind": kind,
            "exercise_id": exercise_id,
            "helpful": helpful,
            "note": note,
        },
        impl=impl,
    )
