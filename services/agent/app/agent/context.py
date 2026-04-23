"""Per-turn context (user_id, chat_session_id) via contextvars.

Tools read these to attach audit logs and memory scoping without threading
parameters through LangChain/LangGraph internals.
"""

from __future__ import annotations

from contextvars import ContextVar

current_user_id: ContextVar[str | None] = ContextVar("folia_current_user_id", default=None)
current_chat_session_id: ContextVar[str | None] = ContextVar(
    "folia_current_chat_session_id", default=None
)
