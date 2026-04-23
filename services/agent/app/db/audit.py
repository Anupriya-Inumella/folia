"""Audit every agent tool invocation to `agent_tool_invocations`.

Each row captures input, output, error, and latency so we can debug the agent's
decisions and satisfy audit requirements for health data.

Writes are best-effort: we never fail a tool call because audit logging failed.
"""

from __future__ import annotations

import json
import logging
from typing import Any
from uuid import UUID

from app.agent.context import current_chat_session_id, current_user_id
from app.db.pool import get_pool

_log = logging.getLogger(__name__)


def _safe_uuid(value: str | None) -> UUID | None:
    if not value:
        return None
    try:
        return UUID(value)
    except (ValueError, TypeError):
        return None


async def log_tool_invocation(
    *,
    tool: str,
    input: dict[str, Any],
    output: dict[str, Any] | None = None,
    error: str | None = None,
    latency_ms: int | None = None,
) -> None:
    user_uuid = _safe_uuid(current_user_id.get())
    session_uuid = _safe_uuid(current_chat_session_id.get())

    # If the calling context passed a non-UUID user/session id (e.g. dev/test),
    # preserve it inside the input payload so audit trails are not lost.
    input_payload = dict(input)
    raw_user = current_user_id.get()
    raw_session = current_chat_session_id.get()
    if raw_user and not user_uuid:
        input_payload.setdefault("_raw_user_id", raw_user)
    if raw_session and not session_uuid:
        input_payload.setdefault("_raw_chat_session_id", raw_session)

    try:
        pool = await get_pool()
        async with pool.connection() as conn:
            # Resolve FK-safe user/session: if the ids aren't actually present in
            # their parent tables (common in dev/smoke scripts), store NULL and
            # preserve the raw id inside `input` so the audit row still lands.
            resolved_user = await _resolve_user_fk(conn, user_uuid)
            if user_uuid and not resolved_user:
                input_payload.setdefault("_unresolved_user_id", str(user_uuid))

            resolved_session = await _resolve_session_fk(conn, session_uuid)
            if session_uuid and not resolved_session:
                input_payload.setdefault("_unresolved_chat_session_id", str(session_uuid))

            await conn.execute(
                """
                insert into agent_tool_invocations
                  (chat_session_id, user_id, tool, input, output, error, latency_ms)
                values (%s, %s, %s, %s::jsonb, %s::jsonb, %s, %s)
                """,
                (
                    resolved_session,
                    resolved_user,
                    tool,
                    json.dumps(input_payload),
                    json.dumps(output or {}),
                    error,
                    latency_ms,
                ),
            )
    except Exception as exc:
        # Audit failures must not break an agent turn. Log and swallow.
        _log.warning("audit log failed for tool=%s: %s", tool, exc)


async def _resolve_user_fk(conn: Any, user_uuid: UUID | None) -> UUID | None:
    if user_uuid is None:
        return None
    async with conn.cursor() as cur:
        await cur.execute("select 1 from beta_users where id = %s", (user_uuid,))
        row = await cur.fetchone()
    return user_uuid if row else None


async def _resolve_session_fk(conn: Any, session_uuid: UUID | None) -> UUID | None:
    if session_uuid is None:
        return None
    async with conn.cursor() as cur:
        await cur.execute("select 1 from chat_sessions where id = %s", (session_uuid,))
        row = await cur.fetchone()
    return session_uuid if row else None
