"""Smoke test the real agent end-to-end.

Runs one turn through: persona prompt + LangGraph ReAct agent + queryResearchPapers
tool (hitting Supabase pgvector) + OpenAI. Prints blocks as they arrive.

Usage:
    cd services/agent
    source .venv/bin/activate

    # auto-pick a real beta_user (so audit rows have a valid FK)
    python -m scripts.smoke_chat "Does combined exercise help insulin resistance in PCOS?"

    # or pick a specific user
    python -m scripts.smoke_chat --user 00000000-0000-0000-0000-000000000001 "..."

Prereqs:
    - services/agent/.env has OPENAI_API_KEY + DATABASE_URL set
    - At least one paper in Supabase has review_status = 'approved' and has
      paper_chunks rows with embeddings.
    - For clean audit rows, at least one row exists in beta_users; otherwise
      the agent still works but agent_tool_invocations.user_id lands as NULL.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from uuid import uuid4

from app.agent.blocks import (
    AgentResponse,
    BreathworkBlock,
    ChartBlock,
    CitationsBlock,
    MeditationBlock,
    TableBlock,
    TextBlock,
)
from app.agent.runner import run_agent_turn
from app.db.pool import get_pool


async def _resolve_user_id(requested: str | None) -> str:
    """Pick a sensible beta_users.id so audit rows satisfy the FK.

    Priority:
      1. --user flag, if passed (used as-is).
      2. An arbitrary existing beta_users.id from the DB.
      3. A fresh uuid4 (audit row will land with NULL user_id + raw id kept in input).
    """
    if requested:
        return requested
    try:
        pool = await get_pool()
        async with pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute("select id::text from beta_users order by created_at limit 1")
                row = await cur.fetchone()
                if row:
                    return row[0]
    except Exception as exc:
        print(f"(could not look up beta_users: {exc})", file=sys.stderr)
    print(
        "(no beta_users row found; using throwaway uuid — audit will store NULL user_id)",
        file=sys.stderr,
    )
    return str(uuid4())


async def main(message: str, user: str | None) -> None:
    user_id = await _resolve_user_id(user)
    print(f"\n> user({user_id[:8]}…): {message}\n")
    async for event in run_agent_turn(user_id=user_id, message=message):
        if isinstance(event, TextBlock):
            print(f"[text · {event.tone}]")
            print(event.body)
            print()
        elif isinstance(event, CitationsBlock):
            print(f"[citations · {len(event.citations)}]")
            for c in event.citations:
                label = c.paper_title or c.paper_id
                print(f"  - {label}  §{c.section}  p.{c.page}")
                excerpt = c.excerpt[:160]
                print(f"      {excerpt}{'…' if len(c.excerpt) > 160 else ''}")
            print()
        elif isinstance(event, BreathworkBlock):
            print(f"[breathwork · {event.routine_id}]  {event.title}  ({event.duration})")
            print(f"  best for: {event.best_for}")
            print(f"  {event.intro}")
            for phase in event.phases:
                print(f"    • {phase.label}  {phase.seconds}s — {phase.instruction}")
            print(f"  cycles: {event.cycle_count}")
            print()
        elif isinstance(event, MeditationBlock):
            print(f"[meditation]  {event.title}  ({event.duration})")
            print(f"  theme: {event.theme}")
            for line in event.script:
                print(f"    • {line}")
            print()
        elif isinstance(event, TableBlock):
            print(f"[table]  {event.title or '(untitled)'}")
            header = " | ".join(c.label for c in event.columns)
            print(f"  {header}")
            print(f"  {'-' * len(header)}")
            for row in event.rows:
                cells = [str(row.get(c.key, "")) for c in event.columns]
                print(f"  {' | '.join(cells)}")
            if event.footnote:
                print(f"  ({event.footnote})")
            print()
        elif isinstance(event, ChartBlock):
            print(f"[chart · {event.kind}]  {event.title or '(untitled)'}")
            for series in event.series:
                pts = ", ".join(f"{p.x}={p.y}" for p in series.data)
                print(f"    {series.name}: {pts}")
            print()
        elif isinstance(event, AgentResponse):
            print(
                f"[done] abstained={event.abstained}  confidence={event.confidence}  "
                f"blocks={len(event.blocks)}"
            )


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Folia agent smoke test.")
    parser.add_argument(
        "message",
        nargs="?",
        default="What does research say about insulin resistance in PCOS?",
        help="Message to send to the agent.",
    )
    parser.add_argument(
        "--user",
        default=None,
        help="Optional beta_users.id to use; defaults to an existing one if available.",
    )
    return parser.parse_args(argv)


if __name__ == "__main__":
    args = _parse_args(sys.argv[1:])
    asyncio.run(main(args.message, args.user))
