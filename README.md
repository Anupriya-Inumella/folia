# Folia

Research-rooted care for PCOS.

Web-first MVP for research-grounded PCOS Q&A and evidence-backed insights from uploaded medical history.

## Stack

- `Next.js` in `apps/web`
- `LlamaParse` as the default managed PDF parser
- `LlamaIndex` as the default citation-aware RAG framework
- `Postgres` plus vector search for corpus metadata and retrieval

## Workspace Layout

- `apps/web` (`@folia/web`): product UI and route handlers
- `packages/shared` (`@folia/shared`): shared domain types and demo seed data
- `packages/corpus` (`@folia/corpus`): corpus ingestion strategy and 20-paper pilot workflow
- `packages/rag` (`@folia/rag`): grounded Q&A orchestration and evaluation helpers
- `packages/insights` (`@folia/insights`): upload-to-insight flow and safety rules
- `docs`: product, corpus, and evaluation docs

## Commands

```bash
npm install
npm run dev
```

## Environment

The current implementation ships with local demo behavior so the app can run without external credentials. To wire real providers locally, create `apps/web/.env.local` from `apps/web/.env.example`:

- `LLAMA_PARSE_API_KEY`
- `LLAMA_INDEX_API_KEY`
- `OPENAI_API_KEY`
- `DATABASE_URL`

Do not keep live API keys or database passwords in `README.md`.
