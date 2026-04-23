"""`suggestMeditation` tool: short, scripted meditations from a catalog.

Same philosophy as the breathwork tool — the LLM picks an id, we supply the
words. This keeps scripts trauma-informed, short, and non-prescriptive.
"""

from __future__ import annotations

from typing import Any

from langchain_core.tools import tool

from app.agent.blocks import MeditationBlock
from app.tools._audit_helper import audited_call

MEDITATION_CATALOG: dict[str, dict[str, Any]] = {
    "body_scan_3min": {
        "title": "3-Minute Body Scan",
        "duration": "about 3 minutes",
        "theme": "re-inhabiting your body, kindly",
        "script": [
            "Settle in however feels comfortable — seated, lying down, or leaning back.",
            "Soften your gaze or gently close your eyes.",
            "Bring your attention to the crown of your head. Just notice what's there — temperature, tension, softness.",
            "Slowly let your attention travel down — face, jaw, shoulders, upper back.",
            "Arms, hands, fingertips. No need to change anything; just notice.",
            "Chest, belly, hips. Let your breath come and go on its own.",
            "Legs, feet, toes. Feel where your body meets the ground.",
            "Take one full breath. Open your eyes when you're ready.",
        ],
    },
    "loving_kindness_2min": {
        "title": "2-Minute Loving-Kindness",
        "duration": "about 2 minutes",
        "theme": "softening toward yourself",
        "script": [
            "Sit however feels supported. Let your hands rest where they land.",
            "Bring to mind a version of yourself that needs a little extra kindness today.",
            "Silently offer: 'May I be well.'",
            "Breathe in. 'May I be safe.'",
            "Breathe out. 'May I be gentle with myself.'",
            "If you like, extend the same wishes outward — to someone you love, then to someone neutral, then to all people living with PCOS today.",
            "Close by returning to your own breath. Let the words fade.",
        ],
    },
    "breath_focus_5min": {
        "title": "5-Minute Breath Focus",
        "duration": "about 5 minutes",
        "theme": "anchoring attention in the breath",
        "script": [
            "Find a position that lets you be alert and relaxed.",
            "Bring your attention to the sensation of breathing — wherever it's most obvious for you.",
            "Don't try to control the breath. Just ride along with it.",
            "When you notice your mind has wandered, that's the practice. Kindly come back.",
            "Nothing to fix, achieve, or get right today.",
            "Stay with the breath for a few more rounds.",
            "When you're ready, open your eyes and take what you found here with you.",
        ],
    },
    "open_awareness_3min": {
        "title": "3-Minute Open Awareness",
        "duration": "about 3 minutes",
        "theme": "noticing whatever shows up, without chasing it",
        "script": [
            "Settle into a posture that feels stable.",
            "Let your breath settle into its own rhythm.",
            "Now let your attention widen to include whatever is most present — a sound, a thought, a sensation.",
            "You don't have to name it, follow it, or fix it. Just let it be here.",
            "When something new pulls your attention, let the old thing go and meet the new thing.",
            "No right or wrong. No right or wrong. Just noticing.",
            "Take one more breath, and return to your day.",
        ],
    },
}


def _build(meditation_id: str) -> dict:
    if meditation_id not in MEDITATION_CATALOG:
        raise ValueError(
            f"Unknown meditation_id '{meditation_id}'. Valid options: "
            f"{sorted(MEDITATION_CATALOG.keys())}."
        )
    spec = MEDITATION_CATALOG[meditation_id]
    block = MeditationBlock(
        title=spec["title"],
        duration=spec["duration"],
        theme=spec["theme"],
        script=list(spec["script"]),
    )
    return block.model_dump()


@tool("suggestMeditation")
async def suggest_meditation(meditation_id: str) -> dict:
    """Offer a short scripted meditation from the curated catalog.

    Use when the user asks for a meditation, or when a breathwork exercise would
    be too short for what they're describing. Pick exactly one meditation_id:

    - "body_scan_3min" — grounding, re-inhabiting the body.
    - "loving_kindness_2min" — softening toward self after a harsh moment.
    - "breath_focus_5min" — when the user wants a longer sit.
    - "open_awareness_3min" — for "I don't know what I need, just help me pause."

    Returns a fully structured MeditationBlock. Do NOT retype the script in your
    prose — the client renders the block line by line.
    """

    async def impl() -> dict:
        return _build(meditation_id)

    return await audited_call(
        tool_name="suggestMeditation",
        input_payload={"meditation_id": meditation_id},
        impl=impl,
    )
