"""`suggestBreathworkExercise` tool: curated breathing routines.

Why a catalog instead of LLM-generated content:
- Safety. The LLM cannot invent unsafe instructions — it can only pick a
  routine_id. We control every phase label, second count, and instruction.
- Quality. Pre-written phase instructions are calmer and more consistent than
  what a cold-start LLM tends to produce.
- Testability. Deterministic output; no "did the LLM pick reasonable counts"
  eval needed.

Adding a routine: append to BREATHWORK_CATALOG. Update the persona prompt so
the model learns when to pick it.
"""

from __future__ import annotations

from typing import Any

from langchain_core.tools import tool

from app.agent.blocks import BreathPhase, BreathworkBlock
from app.tools._audit_helper import audited_call

BREATHWORK_CATALOG: dict[str, dict[str, Any]] = {
    "box_breathing": {
        "title": "Box Breathing",
        "duration": "~90 seconds",
        "best_for": "acute stress, tight chest, racing thoughts",
        "intro": (
            "A steady 4-count pattern used by first responders and athletes to "
            "settle the nervous system in the moment."
        ),
        "cycle_count": 4,
        "phases": [
            {"label": "Inhale", "seconds": 4, "instruction": "Breathe in slowly through your nose."},
            {"label": "Hold", "seconds": 4, "instruction": "Hold gently — no squeezing."},
            {"label": "Exhale", "seconds": 4, "instruction": "Release slowly through your mouth."},
            {"label": "Hold", "seconds": 4, "instruction": "Rest before the next breath."},
        ],
    },
    "478_breathing": {
        "title": "4-7-8 Breathing",
        "duration": "~1 minute",
        "best_for": "pre-sleep anxiety, quieting racing thoughts",
        "intro": (
            "A longer exhale than inhale nudges your body toward its "
            "rest-and-digest mode. Often used before bed."
        ),
        "cycle_count": 4,
        "phases": [
            {"label": "Inhale", "seconds": 4, "instruction": "Breathe in quietly through your nose."},
            {"label": "Hold", "seconds": 7, "instruction": "Hold the breath gently."},
            {
                "label": "Exhale",
                "seconds": 8,
                "instruction": "Exhale completely through your mouth with a soft whoosh.",
            },
        ],
    },
    "physiological_sigh": {
        "title": "Physiological Sigh",
        "duration": "~30 seconds",
        "best_for": "fastest in-the-moment stress reset",
        "intro": (
            "Two short inhales through the nose, then one long exhale through "
            "the mouth. Your body already does this when calming itself down."
        ),
        "cycle_count": 3,
        "phases": [
            {
                "label": "First inhale",
                "seconds": 1,
                "instruction": "Short inhale through the nose.",
            },
            {
                "label": "Top-up inhale",
                "seconds": 1,
                "instruction": "A second, sharper inhale through the nose.",
            },
            {
                "label": "Long exhale",
                "seconds": 6,
                "instruction": "Slow, long exhale through the mouth.",
            },
        ],
    },
    "coherent_breathing": {
        "title": "Coherent Breathing (5-5)",
        "duration": "~2 minutes",
        "best_for": "steady regulation, improving heart rate variability",
        "intro": (
            "Breathe in for five, out for five, at an even pace. About six "
            "breaths per minute is linked with favorable HRV patterns."
        ),
        "cycle_count": 6,
        "phases": [
            {"label": "Inhale", "seconds": 5, "instruction": "Breathe in smoothly through your nose."},
            {"label": "Exhale", "seconds": 5, "instruction": "Breathe out evenly through your nose."},
        ],
    },
}


def _build(routine_id: str) -> dict:
    if routine_id not in BREATHWORK_CATALOG:
        raise ValueError(
            f"Unknown routine_id '{routine_id}'. Valid options: "
            f"{sorted(BREATHWORK_CATALOG.keys())}."
        )
    spec = BREATHWORK_CATALOG[routine_id]
    block = BreathworkBlock(
        routine_id=routine_id,
        title=spec["title"],
        duration=spec["duration"],
        best_for=spec["best_for"],
        intro=spec["intro"],
        cycle_count=spec["cycle_count"],
        phases=[BreathPhase(**p) for p in spec["phases"]],
    )
    return block.model_dump()


@tool("suggestBreathworkExercise")
async def suggest_breathwork_exercise(routine_id: str) -> dict:
    """Offer a guided breathing exercise from the curated catalog.

    Use when the user is emotionally activated, explicitly asks for a grounding
    practice, or when a clinical answer benefits from an in-the-moment regulation
    cue. Pick exactly one routine_id:

    - "box_breathing" — acute stress, tight chest, racing thoughts.
    - "478_breathing" — pre-sleep anxiety, slowing down.
    - "physiological_sigh" — fastest in-the-moment stress reset.
    - "coherent_breathing" — a longer HRV-friendly session.

    Returns a fully structured BreathworkBlock (do NOT retype the phases in
    your prose; the client renders the block as an animated timer).
    """

    async def impl() -> dict:
        return _build(routine_id)

    return await audited_call(
        tool_name="suggestBreathworkExercise",
        input_payload={"routine_id": routine_id},
        impl=impl,
    )
