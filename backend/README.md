# ResearchIQ backend

A thin FastAPI gateway. It has no ingestion, retrieval, or LLM logic of its
own — every one of those is the already-built, already-verified code in
[`../RAG PIPELINE/`](../RAG%20PIPELINE/). This app exists only to expose the
8 HTTP endpoints [`../frontend/API.md`](../frontend/API.md) describes and
call straight into that pipeline.

```
frontend/  --fetch('/api/...', {headers: {'X-User-Id': ...}})-->  backend/
                                                                       │
                                                      sys.path import, same process
                                                                       ▼
                                                              RAG PIPELINE/
                                                   (ingestion, retrieval, agent)
                                                                       ▼
                                                   Neon Postgres (documents, chunks,
                                                   conversations) + Object Storage
```

## Identity

Every request carries an `X-User-Id` header — a random per-browser ID the
frontend generates once (see `frontend/API.md`). There is no login and no
JWT; anyone can upload to either `scope=user` or `scope=global`. This is an
accepted simplification for the hackathon demo, not a production auth model.

## Endpoints

`POST/GET /papers`, `GET /papers/{id}/status`, `POST /ask`,
`GET /sources/{chunk_id}`, `POST /compare`, `POST /synthesis`,
`GET /figures/{key}` — see `frontend/API.md` for exact request/response
shapes; this app's `backend/schemas.py` mirrors them field-for-field.

- **Upload** (`POST /papers`) writes the PDF to disk, inserts a `documents`
  row with `status='checking'`, and runs the real pipeline
  (`RAG PIPELINE/ingestion/run.py`'s steps, called directly — parse → S3
  image upload → chunk → enrich → embed → store) as a background task,
  moving `status` through `parsing` → `indexing` → `ready`/`failed`.
- **Ask** (`POST /ask`) invokes `RAG PIPELINE/agent/build.py`'s real Deep
  Agent (LangChain + Groq, one `retrieval` tool) — not a hand-rolled
  retrieve+LLM call. See `RAG PIPELINE/agent/prompts.py` for the citation
  JSON contract the agent's final answer must follow. Every answered
  question is logged to a `conversations` table (same Neon DB) for history.
- **Compare / Synthesis** call `RAG PIPELINE/retrieval/retriever.py`'s
  `retrieve()` directly (not the agent) and make their own structured Groq
  calls, since they need rigid JSON (a fixed 7-row table; a summary + gaps
  list) rather than open-ended agent conversation.

## Database

One Neon Postgres database, one `NEON_DATABASE_URL` — the same one
`RAG PIPELINE/.env` already has. No second connection string, no second
schema. `backend/config.py` reads `RAG PIPELINE/.env` directly; in
production (Render), set the same variable names as plain environment
variables instead of shipping the `.env` file.

Three tables, all created/altered idempotently by
`RAG PIPELINE/ingestion/db_schema.py` (run automatically at startup):

- `documents` / `chunks` — RAG PIPELINE's own schema, plus `owner_scope`,
  `uploaded_by`, `status`, `error` columns this gateway added for the
  upload-status poll and per-user/global library split.
- `conversations` — one row per answered question (question, answer,
  citations, which papers it was scoped to), so Q&A history survives a
  page reload.

## Setup

```bash
cd "RAG PIPELINE" && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r ../backend/requirements.txt
cp .env.example .env   # fill in real values
cd ..
python -m uvicorn backend.main:app --reload
```

Both requirement files install into the **same** virtualenv — this app and
RAG PIPELINE are one Python process, not two services.
