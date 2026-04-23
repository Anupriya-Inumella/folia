"""Tiny helper so every tool logs to `agent_tool_invocations` the same way.

Pattern:
    async def impl() -> dict:
        ...build a block dict...
        return block_dict

    return await audited_call(
        tool_name="renderTable",
        input_payload={"title": title, ...},
        impl=impl,
    )
"""

from __future__ import annotations

import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

from app.db.audit import log_tool_invocation

_log = logging.getLogger(__name__)


async def audited_call(
    *,
    tool_name: str,
    input_payload: dict[str, Any],
    impl: Callable[[], Awaitable[dict]],
) -> dict:
    started = time.monotonic()
    error: str | None = None
    result: dict = {}
    try:
        result = await impl()
        return result
    except Exception as exc:
        error = f"{type(exc).__name__}: {exc}"
        _log.exception("%s failed", tool_name)
        raise
    finally:
        await log_tool_invocation(
            tool=tool_name,
            input=input_payload,
            output=result if isinstance(result, dict) else {},
            error=error,
            latency_ms=int((time.monotonic() - started) * 1000),
        )
