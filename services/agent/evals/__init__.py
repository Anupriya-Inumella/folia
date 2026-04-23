"""Golden-set evaluation harness for the Folia agent.

Run as a script:

    cd services/agent
    source .venv/bin/activate
    python -m evals.runner                        # all cases
    python -m evals.runner --cases insulin-basics # subset
    python -m evals.runner --limit 3              # first N
    python -m evals.runner --jsonl                # machine-readable output

These evaluations make REAL LLM + vector-db calls. They are not part of the
fast unit-test suite; they're meant for pre-release spot-checks and nightly
regression runs. Update `cases.jsonl` when you change the persona or add a
failure mode worth guarding against.
"""
