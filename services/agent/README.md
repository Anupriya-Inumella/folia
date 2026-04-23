# Folia Agent Service

The Folia agent lives here: a Python FastAPI service that hosts a health-psychologist
agent with research-grounded tools and per-patient memory.

- **Chunk 1** shipped the scaffold + typed block protocol + SSE stub.
- **Chunk 2** wired in the real LangGraph ReAct agent, the health-psychologist
  persona, and the `queryResearchPapers` tool that vector-searches the approved
  Supabase corpus. Every tool call is audit-logged to `agent_tool_invocations`.
- **Chunk 3** adds the multi-modal toolbelt: `suggestBreathworkExercise`,
  `suggestMeditation`, `renderTable`, `renderChart`. The persona now teaches
  the agent when to reach for each block, with a hard budget of one structured
  block per turn.
- **Chunk 4** (current) adds **per-patient memory**. Every turn the runner
  loads a compact snapshot (`working_memory` markdown + current `profile_facts`
  + recent `exercise_log`) and injects it as a system message. Three new tools
  let the agent *write* memory between turns: `updateWorkingMemory` for
  durable prefs/themes, `saveProfileFact` for structured clinical data (with
  automatic supersession), `logExerciseFeedback` to close the loop on
  suggested exercises. Semantic recall of past conversations (Mem0-style)
  is deferred — working memory + facts already makes the agent feel personal.

## Setup

```bash
cd services/agent
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
```

**Environment:** prefer a single **`../../.env`** (or `.env.local`) at the **repo root** — see the root `.env.example`. `app/config.py` loads `../../.env`, `../../.env.local`, then optional `services/agent/.env*` (later files override). You can still `cp .env.example .env` here for agent-only overrides.

Required keys (typically in root `.env`):

- `AGENT_SHARED_SECRET` — any string; the Next.js app will send it as `Authorization: Bearer …`.
- `OPENAI_API_KEY` — for both embeddings (`text-embedding-3-small`) and chat (`gpt-4.1-mini`).
- `DATABASE_URL` — the Supabase direct Postgres connection string (used for vector search + audit).

## Run

```bash
source .venv/bin/activate
uvicorn app.main:app --reload --port 8001
```

## Smoke tests

### Health check (no auth)

```bash
curl -s http://127.0.0.1:8001/healthz
```

### Real agent turn (end-to-end, hits OpenAI + Supabase)

Prereq: at least one paper in Supabase has `review_status = 'approved'` with
embedded `paper_chunks`. If no paper is approved yet, the agent will abstain
(that is the correct behaviour).

From Python directly (nice logs):

```bash
source .venv/bin/activate
python -m scripts.smoke_chat "What does research say about insulin resistance in PCOS?"
```

Or against the running HTTP service:

```bash
curl -N -X POST http://127.0.0.1:8001/chat \
  -H "Authorization: Bearer $AGENT_SHARED_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"user_id": "00000000-0000-0000-0000-000000000001", "message": "Does combined exercise help insulin resistance in PCOS?"}'
```

Expected SSE sequence for a grounded answer:

```
event: block
data: {"type":"text","body":"…","tone":"warm", ...}

event: block
data: {"type":"citations","citations":[…], ...}

event: done
data: {"blocks":[…], "abstained":false, "confidence":"medium", ...}
```

For a question the corpus cannot answer, you will get a single `text` block
with `tone:"cautious"` and `abstained:true` in the `done` envelope.

## Tests

```bash
source .venv/bin/activate
pytest                 # unit tests only; no network / DB
pytest -m integration  # run the opt-in integration tests (require OpenAI + DB)
```

The unit tests override the agent runner with a deterministic stub via FastAPI
dependency injection, so they never call OpenAI or Supabase.

## Layout

```text
services/agent/
  pyproject.toml
  .env.example
  app/
    main.py                       # FastAPI + /healthz + /chat SSE + DI for agent runner
    config.py                     # env settings
    agent/
      blocks.py                   # Pydantic Block union + AgentResponse
      context.py                  # contextvars: user_id, chat_session_id
      persona.py                  # health-psychologist system prompt
      runner.py                   # Loads memory → LangGraph ReAct → Blocks
      state.py                    # AgentState (placeholder for future use)
      stub.py                     # deterministic stub used by tests
    db/
      pool.py                     # shared async psycopg pool
      embeddings.py               # OpenAI embeddings + pgvector formatter
      audit.py                    # agent_tool_invocations writer (best-effort)
    memory/
      loader.py                   # load_memory_snapshot + render_memory_markdown
    tools/
      _audit_helper.py            # shared audited_call() wrapper
      query_research_papers.py    # pgvector retrieval over approved corpus
      suggest_breathwork.py       # curated breathing routines catalog + tool
      suggest_meditation.py       # curated meditation scripts catalog + tool
      render_table.py             # LLM-authored structured tables (validated)
      render_chart.py             # LLM-authored small charts (validated)
      update_working_memory.py    # durable per-patient scratchpad
      save_profile_fact.py        # structured facts with temporal supersession
      log_exercise_feedback.py    # close the loop on suggested exercises
  scripts/
    smoke_chat.py                 # manual end-to-end smoke test
  tests/                          # 97 unit tests; no network / DB
```

## Try the multimodal tools (Chunk 3)

Ask the agent something that should trigger each block type:

```bash
# Breathwork — emotional check-in
python -m scripts.smoke_chat "I'm really anxious right now, can you help me calm down?"

# Meditation — user asks for a longer practice
python -m scripts.smoke_chat "can you give me a short meditation to do tonight?"

# Table — explicit comparison
python -m scripts.smoke_chat "compare metformin and spironolactone for PCOS"

# Chart — user shares numbers
python -m scripts.smoke_chat "my cycle lengths over the last few months were 34, 31, 29, 28, 30 — what does that look like?"
```

You should see a TextBlock, at most one structured block (breathwork / meditation / table / chart), then a CitationsBlock if the agent grounded any claims, then the done envelope.

## Try memory (Chunk 4)

Memory turns the agent from "helpful stranger" into "knows me". Use the same
`--user <uuid>` across runs (pick a real `users.id`) so the agent has a
consistent place to store things.

```bash
# Turn 1 — share some facts; agent should silently call saveProfileFact.
python -m scripts.smoke_chat --user <user_id> \
  "my cycle has been 34 days for the last 6 months and my fasting insulin came back at 18"

# Turn 2 — a preference; agent should silently call updateWorkingMemory.
python -m scripts.smoke_chat --user <user_id> \
  "I really prefer gentle mornings; high-intensity stuff crashes me"

# Turn 3 — ask something that should leverage the first two.
python -m scripts.smoke_chat --user <user_id> \
  "what's one small thing I could try this week that fits me?"
```

You can verify writes in Supabase:

```sql
select markdown from agent_working_memory where user_id = '<user_id>';
select category, key, value, unit, valid_from, valid_to
  from patient_profile_facts
 where user_id = '<user_id>'
 order by category, key, valid_from desc;
select kind, exercise_id, helpful, note, created_at
  from patient_exercise_log
 where user_id = '<user_id>'
 order by created_at desc;
```

Implementation notes:
- Memory loads through a best-effort path: if the user isn't in `users`
  or the DB is unreachable, the loader returns an empty snapshot and the
  agent just runs without memory (no crash).
- `saveProfileFact` supersedes prior values for the same `(category, key)`
  automatically — history is preserved via `valid_to`, not destroyed.
- `updateWorkingMemory` caps the markdown at ~2KB and truncates oldest
  content on overflow so this stays cheap at prompt time.
