# Folia

Research-rooted care for PCOS.

An agentic PCOS companion: research-grounded answers, breathwork and meditation
that respond to how you're feeling, and memory of labs/cycles/what's helped you
before — all driven by a single LangGraph agent with per-patient memory.

## Stack

- `Next.js` (`apps/web`) — auth, chat UI, admin paper ingestion, SSE proxy
- `FastAPI` + `LangGraph` (`services/agent`) — the agent, its tools, and per-patient memory
- `Postgres` + `pgvector` (Supabase) — corpus, chat, memory, audit
- `LlamaParse` + OpenAI embeddings — admin paper ingestion pipeline

## Workspace layout

- `apps/web` (`@folia/web`) — product UI, auth, admin paper ingestion, `/api/chat` SSE proxy
- `services/agent` — the Python agent service (persona, tools, memory, evals)
- `packages/shared` (`@folia/shared`) — cross-stack types: typed blocks, chat records, user account
- `supabase/schema.sql` — canonical schema for new databases
- `supabase/migrations/` — incremental SQL for existing databases (e.g. `beta_users` → `users`)
- `docs` — product, corpus, and evaluation notes

## Commands

```bash
# web app
npm install
npm run dev           # next dev on :3000

# agent service
cd services/agent
python -m venv .venv && ./.venv/bin/pip install -e .
./.venv/bin/uvicorn app.main:app --reload --port 8001
```

## Environment

- `apps/web/.env.local` — web app secrets (see `apps/web/.env.example`)
  - `OPENAI_API_KEY`, `DATABASE_URL`, `LLAMA_PARSE_API_KEY`, `LLAMA_INDEX_API_KEY`
  - `AGENT_SERVICE_URL`, `AGENT_SHARED_SECRET`
- `services/agent/.env` — agent service secrets (see `services/agent/.env.example`)
  - `OPENAI_API_KEY`, `DATABASE_URL`, `AGENT_SHARED_SECRET`

Do not keep live API keys or database passwords in `README.md`.
