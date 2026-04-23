"""Agent tools exposed to the LLM."""

from app.tools.log_exercise_feedback import log_exercise_feedback
from app.tools.query_research_papers import query_research_papers
from app.tools.render_chart import render_chart
from app.tools.render_table import render_table
from app.tools.save_profile_fact import save_profile_fact
from app.tools.suggest_breathwork import suggest_breathwork_exercise
from app.tools.suggest_meditation import suggest_meditation
from app.tools.update_working_memory import update_working_memory

ALL_TOOLS = [
    query_research_papers,
    suggest_breathwork_exercise,
    suggest_meditation,
    render_table,
    render_chart,
    update_working_memory,
    save_profile_fact,
    log_exercise_feedback,
]

__all__ = [
    "ALL_TOOLS",
    "log_exercise_feedback",
    "query_research_papers",
    "render_chart",
    "render_table",
    "save_profile_fact",
    "suggest_breathwork_exercise",
    "suggest_meditation",
    "update_working_memory",
]
