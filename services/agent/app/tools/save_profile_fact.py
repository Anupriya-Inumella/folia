"""`saveProfileFact` tool: store a structured fact about the patient.

Uses the temporal pattern on `patient_profile_facts` — saving a fact with the
same (category, key) supersedes the previous one (sets its valid_to=now()).
This preserves history so we can later ask "how has cycle_length_days changed
over time?" without destroying the record.

Contract:
    category: high-level bucket. Prefer these canonical values:
        'clinical', 'cycle', 'symptom', 'lifestyle', 'preference', 'goal', 'context'.
    key: machine-readable slug, snake_case (e.g. 'fasting_insulin').
    value: the actual datum — number, string, boolean, or small structured JSON.
    unit: optional unit string ('mg/dL', 'days', 'µIU/mL').
    confidence: 'low' | 'medium' | 'high'.
"""

from __future__ import annotations

import json
from typing import Any, Literal

from langchain_core.tools import tool

from app.agent.context import current_user_id
from app.db.pool import get_pool
from app.tools._audit_helper import audited_call

Confidence = Literal["low", "medium", "high"]

_ALLOWED_CATEGORIES = {
    "clinical",
    "cycle",
    "symptom",
    "lifestyle",
    "preference",
    "goal",
    "context",
}


def _validate(
    category: str, key: str, value: Any, unit: str | None, confidence: str
) -> None:
    if not category or not isinstance(category, str):
        raise ValueError("category must be a non-empty string")
    if category not in _ALLOWED_CATEGORIES:
        raise ValueError(
            f"category {category!r} is not one of {sorted(_ALLOWED_CATEGORIES)}. "
            "Pick the closest bucket."
        )
    if not key or not isinstance(key, str):
        raise ValueError("key must be a non-empty string")
    if len(key) > 80:
        raise ValueError("key must be ≤ 80 chars")
    if confidence not in ("low", "medium", "high"):
        raise ValueError(f"confidence must be low|medium|high, got {confidence!r}")
    if value is None:
        raise ValueError("value must not be null")
    if unit is not None and not isinstance(unit, str):
        raise ValueError("unit must be a string if provided")


async def _write(
    user_id: str,
    category: str,
    key: str,
    value: Any,
    unit: str | None,
    confidence: str,
) -> dict:
    _validate(category, key, value, unit, confidence)

    pool = await get_pool()
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "select 1 from beta_users where id = %s",
                (user_id,),
            )
            if not await cur.fetchone():
                raise ValueError(
                    f"user_id {user_id} is not in beta_users; cannot save fact."
                )

        # Supersede any currently-valid fact with the same (category, key).
        await conn.execute(
            """
            update patient_profile_facts
               set valid_to = now()
             where user_id = %s
               and category = %s
               and key = %s
               and valid_to is null
            """,
            (user_id, category, key),
        )

        async with conn.cursor() as cur:
            await cur.execute(
                """
                insert into patient_profile_facts
                  (user_id, category, key, value, unit, confidence)
                values (%s, %s, %s, %s::jsonb, %s, %s)
                returning id
                """,
                (user_id, category, key, json.dumps(value), unit, confidence),
            )
            row = await cur.fetchone()

    return {
        "status": "ok",
        "id": str(row[0]) if row else None,
        "category": category,
        "key": key,
        "superseded_prior": True,  # we issued the update unconditionally; harmless if no prior
    }


@tool("saveProfileFact")
async def save_profile_fact(
    category: str,
    key: str,
    value: str | int | float | bool | list | dict,
    unit: str | None = None,
    confidence: Confidence = "medium",
) -> dict:
    """Save a structured fact about this patient.

    Use when the user shares specific data that will matter in future turns:
    labs, diagnoses, medications, cycle patterns, symptoms, preferences, goals.

    Args:
        category: one of: 'clinical', 'cycle', 'symptom', 'lifestyle',
            'preference', 'goal', 'context'. Pick the closest bucket.
        key: snake_case identifier. Examples: 'fasting_insulin',
            'cycle_length_days', 'amh', 'preferred_exercise_time'.
        value: the datum itself (number, string, boolean, list, or small dict).
            Store what the user said, not your interpretation.
        unit: optional unit string — 'µIU/mL', 'days', 'mg/dL', 'ng/mL'.
        confidence: 'low' if you're guessing, 'medium' if the user stated it
            clearly, 'high' if it came from a reviewed medical record.

    Saving a fact with an existing (category, key) pair automatically supersedes
    the previous value (history is preserved, not destroyed).
    """
    user_id = current_user_id.get()
    if not user_id:
        raise ValueError("No user_id in context; cannot save memory.")

    async def impl() -> dict:
        return await _write(
            user_id=user_id,
            category=category,
            key=key,
            value=value,
            unit=unit,
            confidence=confidence,
        )

    return await audited_call(
        tool_name="saveProfileFact",
        input_payload={
            "category": category,
            "key": key,
            "value": value,
            "unit": unit,
            "confidence": confidence,
        },
        impl=impl,
    )
