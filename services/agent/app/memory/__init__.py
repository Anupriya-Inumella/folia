"""Per-patient memory: working memory markdown + structured facts + recent
exercise feedback. Loaded into every turn's system context.

Three layers:
    1. Working memory (`agent_working_memory`) — a running markdown scratchpad
       the agent edits with updateWorkingMemory.
    2. Structured facts (`patient_profile_facts`) — temporal key/value facts
       about labs, cycles, symptoms, preferences. Written with saveProfileFact.
    3. Recent exercise log (`patient_exercise_log`) — what we suggested and how
       the patient received it. Written with logExerciseFeedback.

Semantic recall of past conversations (Mem0-style) is intentionally deferred;
we can add it later without changing this module's contract.
"""

from app.memory.loader import MemorySnapshot, load_memory_snapshot, render_memory_markdown

__all__ = ["MemorySnapshot", "load_memory_snapshot", "render_memory_markdown"]
