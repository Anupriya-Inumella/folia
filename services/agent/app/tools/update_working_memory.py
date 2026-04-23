"""`updateWorkingMemory` tool: the agent's per-patient running notes.

Markdown scratchpad kept small on purpose — it loads into every turn's system
context, so size directly costs tokens. We enforce a max total of 2000 chars
and truncate from the oldest content on overflow.

Writes are scoped by user_id from contextvars. If the user is not a real
beta_users row (dev/test), we raise a clear ValueError and the LLM sees it.
"""

from __future__ import annotations

from typing import Literal

from langchain_core.tools import tool

from app.agent.context import current_user_id
from app.db.pool import get_pool
from app.tools._audit_helper import audited_call

MAX_MEMORY_CHARS = 2000
MAX_PATCH_CHARS = 1500

Mode = Literal["append", "prepend", "replace"]


def _merge(existing: str, patch: str, mode: Mode) -> str:
    patch = patch.strip()
    existing = existing.strip()
    if mode == "replace":
        merged = patch
    elif mode == "prepend":
        merged = f"{patch}\n\n{existing}" if existing else patch
    else:  # append
        merged = f"{existing}\n\n{patch}" if existing else patch
    if len(merged) <= MAX_MEMORY_CHARS:
        return merged
    # Overflow: keep newest content.
    if mode == "prepend" or mode == "replace":
        return merged[:MAX_MEMORY_CHARS].rstrip()
    # append: drop the front.
    return merged[-MAX_MEMORY_CHARS:].lstrip()


async def _write(user_id: str, patch: str, mode: Mode) -> dict:
    if not patch or not patch.strip():
        raise ValueError("patch cannot be empty")
    if len(patch) > MAX_PATCH_CHARS:
        raise ValueError(
            f"patch is {len(patch)} chars; max {MAX_PATCH_CHARS}. "
            "Summarize before saving."
        )
    if mode not in ("append", "prepend", "replace"):
        raise ValueError(f"mode must be one of append|prepend|replace, got {mode!r}")

    pool = await get_pool()
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "select 1 from beta_users where id = %s",
                (user_id,),
            )
            if not await cur.fetchone():
                raise ValueError(
                    f"user_id {user_id} is not in beta_users; "
                    "cannot persist memory."
                )

        async with conn.cursor() as cur:
            await cur.execute(
                "select markdown from agent_working_memory where user_id = %s",
                (user_id,),
            )
            row = await cur.fetchone()
            existing = row[0] if row and row[0] else ""

        merged = _merge(existing, patch, mode)

        await conn.execute(
            """
            insert into agent_working_memory (user_id, markdown, updated_at)
            values (%s, %s, now())
            on conflict (user_id) do update
              set markdown = excluded.markdown,
                  updated_at = now()
            """,
            (user_id, merged),
        )
    return {
        "status": "ok",
        "mode": mode,
        "total_chars": len(merged),
        "truncated": len(merged) < len(existing) + len(patch),
    }


@tool("updateWorkingMemory")
async def update_working_memory(
    patch: str,
    mode: Literal["append", "prepend", "replace"] = "append",
) -> dict:
    """Update your running notes about this patient.

    Use for durable context that should follow them across sessions:
    - preferences ("prefers morning routines", "dislikes metaphors about 'fighting' PCOS")
    - goals ("wants to reduce reliance on coffee", "hopes to regain regular cycles")
    - ongoing themes ("keeps returning to self-blame around weight")

    Do NOT use for clinical data — use `saveProfileFact` instead.

    Args:
        patch: what to save. Write in second-person or shorthand ("User values…").
            Max 1500 chars.
        mode: "append" (default — add to end), "prepend" (add to top), or
            "replace" (overwrite everything — only use to prune old notes).
    """
    user_id = current_user_id.get()
    if not user_id:
        raise ValueError("No user_id in context; cannot save memory.")

    async def impl() -> dict:
        return await _write(user_id=user_id, patch=patch, mode=mode)

    return await audited_call(
        tool_name="updateWorkingMemory",
        input_payload={"patch": patch, "mode": mode},
        impl=impl,
    )
