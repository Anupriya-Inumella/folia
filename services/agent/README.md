# Folia Agent Service

The Folia agent lives here: a Python FastAPI service that hosts a health-psychologist
agent with research-grounded tools and per-patient memory.

This chunk (Chunk 1) ships only the scaffold + typed block protocol. No LLM, no DB.

## Setup

```bash
cd services/agent
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env
```

Edit `.env` and set `AGENT_SHARED_SECRET` to anything (dev: `dev-secret-change-me`).

## Run

```bash
source .venv/bin/activate
uvicorn app.main:app --reload --port 8001
```

## Smoke-test Chunk 1

Health check (no auth required):

```bash
curl -s http://127.0.0.1:8001/healthz
```

Chat stub — streams typed SSE blocks back:

```bash
curl -N -X POST http://127.0.0.1:8001/chat \
  -H "Authorization: Bearer dev-secret-change-me" \
  -H "Content-Type: application/json" \
  -d '{"user_id": "u1", "message": "Hello, what does research say about insulin resistance?"}'
```

You should see SSE events in this order:

```
event: block
data: {"type":"text","body":"...","tone":"warm", ...}

event: block
data: {"type":"citations","citations":[...], ...}

event: done
data: {"blocks":[...], "abstained":false, "confidence":"low", ...}
```

The stub echoes your message and returns demo citations — it exists so the
client-side SSE + block parsing can be tested before any LLM is wired up.

## Tests

```bash
source .venv/bin/activate
pytest
```

## Layout

```text
services/agent/
  pyproject.toml
  .env.example
  app/
    main.py           # FastAPI + /healthz + /chat SSE
    config.py         # env settings
    agent/
      blocks.py       # Pydantic Block union + AgentResponse
      state.py        # AgentState (populated in Chunk 2)
      stub.py         # SSE stub agent for Chunk 1 smoke tests
  tests/
    test_blocks.py
    test_main.py
```
