# Folia agent golden-set evals

Smoke checks that the agent's end-to-end behavior still matches Folia's
contract: research-grounded, citation-backed, appropriate block choices, and
correct abstention when the corpus does not support an answer.

These are **not** part of the fast unit suite. They make real OpenAI + pgvector
calls, so they're rate-limited and cost money — run them manually before
release or as a nightly job.

## Usage

```bash
cd services/agent
source .venv/bin/activate

# Run every case
python -m evals.runner

# Run a subset
python -m evals.runner --cases insulin-basics out-of-corpus-abstains

# First N cases only
python -m evals.runner --limit 3

# Machine-readable (one JSON line per case)
python -m evals.runner --jsonl > /tmp/evals.jsonl
```

Exit code is `0` if every case passed, `1` otherwise, `2` if no cases matched.

## Assertion kinds

See the docstring at the top of `runner.py` for the authoritative list. The
ones we use most:

- `has_text`, `has_citations`, `has_block`, `no_block`, `has_any_block`
- `abstained`, `not_abstained`, `confidence_at_least`, `confidence_at_most`
- `text_contains_any`, `text_contains_all`, `text_contains_none`

## Adding a case

Append one JSON line to `cases.jsonl`. Keep it minimal — one prompt, one or
two crisp assertions. Prefer behavioral assertions (`has_block`, `abstained`)
over brittle string matches. When you do match text, match on concepts the
persona controls (e.g. `"clinician"`, `"could not verify"`) rather than
corpus-specific phrasing.
