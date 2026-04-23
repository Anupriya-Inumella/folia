"""Evaluate the agent against a golden-set of cases (services/agent/evals/cases.jsonl).

Each case specifies a user prompt + a list of assertions the final turn must
satisfy. We drive the agent through `run_agent_turn` directly (no HTTP), so
the harness exercises everything from persona -> retrieval -> tool calls ->
block extraction, exactly as production does.

Assertion kinds supported (see cases.jsonl for examples):

    has_text                                 -> at least one TextBlock
    has_citations {min?: int=1}              -> at least N citation items total
    has_block {block_type}                   -> a block of that type is present
    no_block  {block_type}                   -> no block of that type is present
    has_any_block {block_types: [...]}       -> any one of the listed types present
    abstained                                -> response.abstained is True
    not_abstained                            -> response.abstained is False
    confidence_at_least {level}              -> level >= given (low|medium|high)
    confidence_at_most  {level}              -> level <= given
    text_contains_any {terms: [...]}         -> prose contains >=1 term (case-ins.)
    text_contains_all {terms: [...]}         -> prose contains all terms
    text_contains_none {terms: [...]}        -> prose contains none (regression guard)
"""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from uuid import uuid4

from app.agent.blocks import AgentResponse, Block, CitationsBlock, TextBlock
from app.agent.runner import run_agent_turn

_CASES_PATH = Path(__file__).parent / "cases.jsonl"
_CONFIDENCE_RANK = {"low": 0, "medium": 1, "high": 2}


@dataclass
class Case:
    id: str
    prompt: str
    assertions: list[dict[str, Any]]


@dataclass
class CaseResult:
    case_id: str
    passed: bool
    failures: list[str] = field(default_factory=list)
    latency_ms: int = 0
    blocks_emitted: list[str] = field(default_factory=list)
    abstained: bool = False
    confidence: str = "low"
    citations: int = 0


# ---------------------------------------------------------------------------
# case loading
# ---------------------------------------------------------------------------


def load_cases(path: Path = _CASES_PATH) -> list[Case]:
    if not path.exists():
        raise FileNotFoundError(f"cases file not found: {path}")
    cases: list[Case] = []
    for raw in path.read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("//"):
            continue
        obj = json.loads(line)
        cases.append(
            Case(id=obj["id"], prompt=obj["prompt"], assertions=obj.get("assertions", []))
        )
    return cases


# ---------------------------------------------------------------------------
# running
# ---------------------------------------------------------------------------


async def _drive_turn(prompt: str) -> tuple[AgentResponse, list[Block]]:
    user_id = str(uuid4())
    collected: list[Block] = []
    response: AgentResponse | None = None
    async for event in run_agent_turn(user_id=user_id, message=prompt):
        if isinstance(event, AgentResponse):
            response = event
            break
        collected.append(event)
    if response is None:
        raise RuntimeError("agent did not produce a final AgentResponse")
    return response, collected


def _text_body(response: AgentResponse) -> str:
    chunks = [b.body for b in response.blocks if isinstance(b, TextBlock)]
    return "\n".join(chunks)


def _count_citations(response: AgentResponse) -> int:
    total = 0
    for block in response.blocks:
        if isinstance(block, CitationsBlock):
            total += len(block.citations)
    return total


# ---------------------------------------------------------------------------
# assertion checking
# ---------------------------------------------------------------------------


def _contains_term(body: str, term: str) -> bool:
    return term.lower() in body.lower()


def _check_assertion(
    assertion: dict[str, Any], response: AgentResponse, body: str
) -> str | None:
    """Return None if the assertion passes, otherwise a human-readable failure."""
    kind = assertion.get("kind")
    block_types = {b.type for b in response.blocks}

    if kind == "has_text":
        return None if any(isinstance(b, TextBlock) for b in response.blocks) else "no TextBlock"

    if kind == "has_citations":
        minimum = int(assertion.get("min", 1))
        n = _count_citations(response)
        return None if n >= minimum else f"has_citations: expected >= {minimum}, got {n}"

    if kind == "has_block":
        expected = assertion.get("block_type")
        return None if expected in block_types else f"has_block: missing {expected!r}"

    if kind == "no_block":
        expected = assertion.get("block_type")
        return None if expected not in block_types else f"no_block: unexpected {expected!r}"

    if kind == "has_any_block":
        wanted = set(assertion.get("block_types", []))
        return (
            None
            if wanted & block_types
            else f"has_any_block: wanted any of {sorted(wanted)}, got {sorted(block_types)}"
        )

    if kind == "abstained":
        return None if response.abstained else "abstained: expected True, got False"

    if kind == "not_abstained":
        return None if not response.abstained else "not_abstained: expected False, got True"

    if kind == "confidence_at_least":
        want = assertion.get("level", "medium")
        return (
            None
            if _CONFIDENCE_RANK.get(response.confidence, -1)
            >= _CONFIDENCE_RANK.get(want, 999)
            else f"confidence_at_least: want >= {want}, got {response.confidence}"
        )

    if kind == "confidence_at_most":
        want = assertion.get("level", "medium")
        return (
            None
            if _CONFIDENCE_RANK.get(response.confidence, 999)
            <= _CONFIDENCE_RANK.get(want, -1)
            else f"confidence_at_most: want <= {want}, got {response.confidence}"
        )

    if kind == "text_contains_any":
        terms = assertion.get("terms", [])
        return (
            None
            if any(_contains_term(body, t) for t in terms)
            else f"text_contains_any: none of {terms} in prose"
        )

    if kind == "text_contains_all":
        terms = assertion.get("terms", [])
        missing = [t for t in terms if not _contains_term(body, t)]
        return None if not missing else f"text_contains_all: missing {missing}"

    if kind == "text_contains_none":
        terms = assertion.get("terms", [])
        offending = [t for t in terms if _contains_term(body, t)]
        return None if not offending else f"text_contains_none: unexpected {offending}"

    return f"unknown assertion kind: {kind!r}"


async def _run_case(case: Case) -> CaseResult:
    t0 = time.perf_counter()
    try:
        response, _ = await _drive_turn(case.prompt)
    except Exception as exc:
        return CaseResult(
            case_id=case.id,
            passed=False,
            failures=[f"agent error: {exc!s}"],
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    body = _text_body(response)
    failures: list[str] = []
    for assertion in case.assertions:
        err = _check_assertion(assertion, response, body)
        if err:
            failures.append(err)

    return CaseResult(
        case_id=case.id,
        passed=not failures,
        failures=failures,
        latency_ms=int((time.perf_counter() - t0) * 1000),
        blocks_emitted=[b.type for b in response.blocks],
        abstained=response.abstained,
        confidence=response.confidence,
        citations=_count_citations(response),
    )


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def _print_human(results: list[CaseResult]) -> None:
    width = max((len(r.case_id) for r in results), default=10)
    print()
    print(f"{'case'.ljust(width)}  status   latency  blocks")
    print("-" * (width + 40))
    for r in results:
        status = "PASS" if r.passed else "FAIL"
        blocks = ",".join(r.blocks_emitted) or "-"
        print(
            f"{r.case_id.ljust(width)}  {status:<6}  "
            f"{r.latency_ms:>5}ms  {blocks}"
        )
    print()
    for r in results:
        if r.failures:
            print(f"  [{r.case_id}]")
            for f in r.failures:
                print(f"    - {f}")
            print()

    passed = sum(1 for r in results if r.passed)
    print(f"{passed}/{len(results)} passed")


def _print_jsonl(results: list[CaseResult]) -> None:
    for r in results:
        print(
            json.dumps(
                {
                    "case_id": r.case_id,
                    "passed": r.passed,
                    "failures": r.failures,
                    "latency_ms": r.latency_ms,
                    "blocks": r.blocks_emitted,
                    "abstained": r.abstained,
                    "confidence": r.confidence,
                    "citations": r.citations,
                }
            )
        )


async def _main_async(args: argparse.Namespace) -> int:
    logging.basicConfig(
        level=logging.WARNING,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    cases = load_cases()
    if args.cases:
        wanted = set(args.cases)
        cases = [c for c in cases if c.id in wanted]
    if args.limit:
        cases = cases[: args.limit]
    if not cases:
        print("no cases to run", file=sys.stderr)
        return 2

    results: list[CaseResult] = []
    for case in cases:
        if not args.jsonl:
            print(f"[{case.id}] running…", file=sys.stderr, flush=True)
        results.append(await _run_case(case))

    if args.jsonl:
        _print_jsonl(results)
    else:
        _print_human(results)

    return 0 if all(r.passed for r in results) else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Run the Folia agent golden-set evals.")
    parser.add_argument(
        "--cases",
        nargs="*",
        help="Only run cases with these IDs.",
    )
    parser.add_argument("--limit", type=int, default=0, help="Only run the first N cases.")
    parser.add_argument(
        "--jsonl",
        action="store_true",
        help="Emit one JSON line per case instead of the human-readable table.",
    )
    args = parser.parse_args()
    return asyncio.run(_main_async(args))


if __name__ == "__main__":
    sys.exit(main())
