"""Lock in critical contract lines of the persona prompt.

If you change these on purpose, update the tests AND run the golden-set evals
in Chunk 5 before shipping.
"""

from __future__ import annotations

from app.agent.persona import PERSONA_SYSTEM_PROMPT


def test_persona_names_the_agent_and_role() -> None:
    assert "Folia" in PERSONA_SYSTEM_PROMPT
    assert "health psychologist" in PERSONA_SYSTEM_PROMPT.lower()
    assert "not a doctor" in PERSONA_SYSTEM_PROMPT.lower()


def test_persona_requires_grounded_citations() -> None:
    assert "queryResearchPapers" in PERSONA_SYSTEM_PROMPT
    assert "abstain" in PERSONA_SYSTEM_PROMPT.lower()


def test_persona_covers_emotional_and_safety_behaviors() -> None:
    lowered = PERSONA_SYSTEM_PROMPT.lower()
    assert "acknowledge" in lowered
    # Safety must mention at least one escalation pathway.
    assert "clinician" in lowered or "emergency" in lowered


def test_persona_forbids_inline_citations_to_match_block_renderer() -> None:
    assert "do not inline" in PERSONA_SYSTEM_PROMPT.lower()


def test_persona_mentions_all_multimodal_tools() -> None:
    for name in (
        "suggestBreathworkExercise",
        "suggestMeditation",
        "renderTable",
        "renderChart",
    ):
        assert name in PERSONA_SYSTEM_PROMPT, f"persona missing tool: {name}"


def test_persona_budgets_at_most_one_structured_block() -> None:
    lowered = PERSONA_SYSTEM_PROMPT.lower()
    assert "at most one" in lowered
    # Plus an explicit "don't stack" style reminder near the budget.
    assert "do not stack" in lowered or "not stack" in lowered


def test_persona_forbids_inventing_chart_data() -> None:
    lowered = PERSONA_SYSTEM_PROMPT.lower()
    assert "never invent numbers" in lowered or "do not invent" in lowered


def test_persona_mentions_memory_tools() -> None:
    for name in (
        "saveProfileFact",
        "updateWorkingMemory",
        "logExerciseFeedback",
    ):
        assert name in PERSONA_SYSTEM_PROMPT, f"persona missing tool: {name}"


def test_persona_explains_memory_section_loaded_per_turn() -> None:
    # Agent must know it will see a WHAT YOU REMEMBER block and how to use it.
    assert "WHAT YOU REMEMBER ABOUT THIS PATIENT" in PERSONA_SYSTEM_PROMPT
    lowered = PERSONA_SYSTEM_PROMPT.lower()
    assert "do not list it back" in lowered
    assert "never re-ask" in lowered or "not re-ask" in lowered


def test_persona_separates_fact_vs_working_memory() -> None:
    # Agent must know working memory is for themes/preferences and
    # profile facts are for structured data — otherwise it will pollute one with the other.
    assert "clinical data" in PERSONA_SYSTEM_PROMPT.lower()
    assert "saveProfileFact" in PERSONA_SYSTEM_PROMPT
