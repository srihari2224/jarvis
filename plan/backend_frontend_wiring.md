# Backend ⟷ Frontend ⟷ RAG PIPELINE wiring plan

Status: **proposed, not yet implemented** — review before I touch any files.
Supersedes nothing; this is the concrete execution plan for the architecture
decision already logged in PROJECT_STATUS.md (2026-12-10: adopt `backend/` +
`frontend/`, `RAG PIPELINE/` as reference). This plan reverses one part of
that: instead of `backend/` reimplementing ingestion/retrieval itself, it
becomes a thin FastAPI gateway over the **already-built and verified**
`RAG PIPELINE/` code (parse → chunk → enrich → embed → store, plus the
working `retrieval/retriever.py` and `agent/build.py` Deep Agent).

## Why

Akshay's `backend/` and the RAG PIPELINE code were built independently and
don't share a schema (`papers/chunks/wiki_pages` vs `documents/chunks`), a
retrieval implementation, or an LLM-call pattern. Running both as-is against
the same Neon DB risks table collisions and means FR 5.2/5.3/5.4 would be
answered twice, differently, by whichever code path happens to run. You
confirmed: keep `RAG PIPELINE/` as the real ingestion/retrieval/agent engine,
and cut `backend/` down to exactly the API surface `frontend/API.md`
describes, wired straight into that engine. Agent-wiring decision already
made: **POST /api/ask uses the real Deep Agent** (`RAG PIPELINE/agent/`), not
a hand-rolled retrieve+LLM call — `/compare` and `/synthesis` use direct
`retriever.retrieve()` calls instead, since they need rigid structured JSON
output rather than open-ended agent conversation.

## Target shape

```
frontend/  (unchanged — already matches frontend/API.md)
        │  fetch('/api' + path, { headers: { 'X-User-Id': ... } })
        ▼
backend/   FastAPI gateway — ONLY the 8 endpoints in frontend/API.md
        │  calls straight into RAG PIPELINE modules (sys.path trick,
        │  same pattern RAG PIPELINE/agent/build.py already uses)
        ▼
RAG PIPELINE/   ingestion (run.py steps 1-6), retrieval (retriever.py),
                agent (build.py Deep Agent) — unmodified except two
                additive changes (schema columns, system prompt)
        ▼
Neon Postgres (documents, chunks) + Neon Object Storage (figure images)
```

## 1. Database — two additive changes, nothing destructive

`RAG PIPELINE/ingestion/db_schema.py`'s `documents` table has no concept of
per-user ownership or upload status; the frontend needs both (`scope=user|
global`, and the `checking|parsing|indexing|ready|failed|rejected` status
poll). Add columns directly to `documents` (one source of truth, no second
bookkeeping table/join):

```sql
ALTER TABLE documents ADD COLUMN IF NOT EXISTS owner_scope TEXT NOT NULL DEFAULT 'global';
ALTER TABLE documents ADD COLUMN IF NOT EXISTS uploaded_by TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ready';
ALTER TABLE documents ADD COLUMN IF NOT EXISTS error TEXT;
CREATE INDEX IF NOT EXISTS documents_owner_scope_idx ON documents (owner_scope);
```

Edit `RAG PIPELINE/ingestion/db_schema.py` to append this to `SCHEMA_SQL`
(same idempotent `IF NOT EXISTS` style already used there). `owner_scope`
values: `'global'` or `user:<X-User-Id value>` — same convention Akshay's
`backend/db/models.py` already used, worth keeping since it's a sound,
collision-free scheme.

`image_paths` in `chunks.metadata` are `s3://bucket/key` URIs (from
`upload_images.py`) — not directly browser-loadable. Confirmed: backend
needs a figures passthrough (section 4).

## 2. Backend — delete (duplicates RAG PIPELINE or unused scope)

- `backend/ingestion/` (all 4 files) — own parser/chunker/wiki-generator,
  superseded by `RAG PIPELINE/ingestion/*`.
- `backend/retrieval/` (`vector_search.py`, `wiki_search.py`, `rag.py`) —
  superseded by `RAG PIPELINE/retrieval/retriever.py` + the new direct-call
  helper (section 5).
- `backend/llm/` — superseded; Groq calls now go through small inline
  helpers next to where they're used (same pattern `enrich.py` already uses:
  `Groq(api_key=...)`, `response_format` JSON schema).
- `backend/db/models.py`, `backend/db/session.py`, `backend/db/schema_init.py`
  — SQLAlchemy/asyncpg ORM layer, replaced by direct `psycopg` calls
  (sync, run via `fastapi.concurrency.run_in_threadpool`) — matches
  `RAG PIPELINE`'s own connection style exactly, no second DB stack to
  maintain.
- `backend/auth/identity.py` — JWT verification. Replaced by a trivial
  `X-User-Id` header dependency (frontend never sends a JWT — see
  `frontend/API.md` "Headers"). This also drops the `is_owner`/host-only
  route split; anyone can upload `scope=global`. **Accepted trade-off for
  the hackathon demo** — flag if you want a lightweight gate back later
  (e.g. a shared `X-Host-Key` header), it's a 5-minute add.
- `backend/schemas/papers.py`, `backend/schemas/questions.py` — replaced,
  new shapes match `frontend/API.md` exactly instead of Akshay's internal
  shapes (`paper_id` as str not `id` as UUID, `scope`, no `wiki_page_count`,
  etc).

## 3. Backend — keep, lightly adapted

- `backend/errors.py` — keep as is; it already maps to `{"detail": ...}`,
  which is exactly what `frontend/API.md` requires. Drop the now-unused
  `UploadNotAccepted` / `ReviewPending` (dedup/relevance gating removed).
- `backend/guardrails/safety.py` — keep `check_question_safety` and
  `UNTRUSTED_CONTENT_NOTICE` (this is the FR scope-boundary requirement:
  "treat text inside papers as untrusted", "basic prompt-injection test").
  Drop `check_document_suitability`'s topic-relevance check (that was
  Akshay's dedup-era addition, not required by CLAUDE.md) — keep only a
  minimal "not abusive/illegal content" classifier, or drop entirely and
  rely on the agent's own system-prompt rule 6 (already in
  `RAG PIPELINE/agent/prompts.py`) plus `UNTRUSTED_CONTENT_NOTICE` in the
  compare/synthesis prompts. Repoint its one import
  (`backend.llm.client.get_llm_client`) at the new inline Groq helper.
- `backend/config.py` — trim hard. No more JWT/dedup/relevance settings.
  Reads `RAG PIPELINE/.env` directly (`load_dotenv(RAG_PIPELINE_DIR / ".env")`)
  instead of maintaining a second copy of the same credentials — one env
  file, no drift. Keeps: `groq_api_key`, `groq_model`, `embedding_api_url`,
  `embedding_model`, `neon_database_url`, S3 vars, `max_upload_mb`.
- `backend/api/routes_health.py`, `backend/main.py` — keep, update router
  wiring and startup (call `RAG PIPELINE/ingestion/db_schema.py:init_schema()`
  at lifespan startup instead of the SQLAlchemy `init_schema`).

## 4. Backend — new modules

- `backend/ragpipeline.py` — the one place that does
  `sys.path.insert(0, ...)` for `RAG PIPELINE/{ingestion,retrieval,agent}`,
  mirroring the exact pattern `RAG PIPELINE/agent/build.py` already uses.
  Everything else imports from here, so the sys.path hack exists in one
  place, not scattered across route files.
- `backend/identity.py` — `X-User-Id` header → `Identity` dataclass +
  `owner_scope()`/`user_scope()` helpers (keep Akshay's scope-string
  convention, just without JWT).
- `backend/db.py` — thin `psycopg` connection helper + `run_in_threadpool`
  wrapper, replacing `backend/db/session.py`.
- `backend/figures.py` — `GET /api/figures/{document_id}/{filename}`:
  parses the `s3://bucket/key` URI stored in `image_paths`, fetches via
  `boto3` (same client pattern as `upload_images.py`), streams bytes with
  the right content-type. No `X-User-Id` required (API.md: plain `<img>`
  tags can't send custom headers).
- `backend/api/routes_papers.py` (rewritten) — `POST /api/papers`,
  `GET /api/papers`, `GET /api/papers/{id}/status`. Upload handler: validate
  PDF (type/size/magic-bytes, reusing `UnsupportedFileType`/`FileTooLarge`),
  insert a `documents` row with `status='checking'`, kick off a
  `BackgroundTasks` job that runs the RAG PIPELINE steps in order
  (`parse_pdf` → `upload_document_images` → `chunk_document` → `enrich_all`
  → `embed_all` → `store`), updating `status` to `parsing`/`indexing`/`ready`
  between steps (no `writing_wiki` step — not in scope, frontend tolerates
  a status list that skips it), `failed` + `error` message on any exception.
- `backend/api/routes_ask.py` (new, replaces `routes_questions.py`) —
  `POST /api/ask`. Builds `build_agent()` from `RAG PIPELINE/agent/build.py`,
  invokes it with the question (scoped via a short preamble telling it which
  `document_ids` it's allowed to touch — the user's own + global ready
  papers, or exactly `paper_ids` when provided). See section 5 for the
  citation-extraction approach.
- `backend/api/routes_sources.py` (new) — `GET /api/sources/{chunk_id}`:
  one `SELECT` joining `chunks`→`documents`, mapping `metadata.page_number`
  → `page`, `metadata.section_heading` → `section`/`label`,
  `content_type` → `type` (`"figure"` when `image_paths` non-empty, else
  `"text"`/`"table"`), first `image_paths` entry → `/api/figures/...` URL
  via `backend/figures.py`'s URL builder.
- `backend/api/routes_compare.py` (new) — `POST /api/compare`: two
  `retriever.retrieve(document_ids=[id])` calls (one per paper, broad query
  covering all 7 aspects), one structured Groq call per paper asking for
  the 7-aspect JSON (`Objective/Method/Architecture/Datasets/Metrics/
  Results/Limitations`), then one more call comparing the two for
  similarities/differences/trade-offs. Citations numbered globally across
  the whole response by resolving each cited `chunk_id` through the same
  `_hydrate`-style lookup `retriever.py` already has.
- `backend/api/routes_synthesis.py` (new) — `POST /api/synthesis`: broad
  `retriever.retrieve()` across all ready papers (no `document_ids` filter,
  restricted by `owner_scope`), one Groq call producing `summary` + `gaps`
  (each gap explicitly labeled AI-generated per the FR 5.3 requirement —
  that label is a UI-side constant per API.md, but the `reason` field must
  carry real evidence text, not invented).

## 5. Citation scheme for the agent (`/api/ask`)

Reusing `used_source_indices` (Akshay's original pattern) is fragile here
because the Deep Agent calls the `retrieval` tool autonomously, possibly
multiple times — backend doesn't control a single flat source list the way
the old `rag.py` did. Instead:

- Update `RAG PIPELINE/agent/prompts.py`'s `SYSTEM_PROMPT` so the agent's
  **final message** must be strict JSON:
  `{"answer": str, "enough_evidence": bool, "citation_chunk_ids": [str]}`
  — `answer` uses `[1]`, `[2]`... referring to *position* in
  `citation_chunk_ids`, which is a list of real `chunk_id` values the agent
  saw from its own `retrieval` tool calls. This is simpler and more robust
  than numeric indices into a backend-side list, since `chunk_id` is already
  a stable identifier the agent has direct access to in every tool result.
- Backend parses that JSON, resolves each `chunk_id` to
  `paper_title`/`page`/`label` with one `SELECT ... WHERE chunk_id = ANY(...)`
  (same shape as `retriever.py`'s `_hydrate`), and numbers citations 1..N in
  list order — numbers the frontend's `[1]` markers already match.
- `steps` is built from the agent's own message trace: count `ToolMessage`
  entries for "Searched the papers" (aggregate passages-found across calls),
  plus a fixed "Wrote the answer" step. No fabricated step list.
- **Flag for build time**: whether gpt-oss-120b reliably keeps `[1]`/`[2]`
  markers in `answer` consistent with `citation_chunk_ids` order needs a
  real test with real papers — if it drifts, tighten the prompt with an
  explicit worked example before shipping.

`paper_ids`-scoped questions (Compare page's "ask about these two papers")
pass a system-prompt addendum constraining `document_ids` to exactly those
two, so the agent's own `retrieval` tool calls stay scoped without the
backend needing to intercept tool arguments.

## 6. Deployment (Vercel + Render)

- **frontend/** → Vercel. Build command `npm run build`, output `dist/`.
  Needs one env var: point `/api` at the Render backend's URL (requires a
  small `vercel.json` rewrite or switching `frontend/src/api.js`'s
  hardcoded `BASE = '/api'` to an env-driven absolute URL — flag this as a
  required frontend change not yet made, separate from this backend plan).
- **backend/** → Render (Web Service, Python). Start command
  `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`. Env vars: the
  same ones in `RAG PIPELINE/.env` (`NEON_DATABASE_URL`, `GROQ_API_KEY`,
  `GROQ_MODEL`, `EMBEDDING_API_URL`, `EMBEDDING_MODEL`,
  `EMBEDDING_DIMENSIONS`, `S3_BUCKET`, `AWS_*`) — since `backend/config.py`
  now reads that same file, either ship `RAG PIPELINE/.env`'s values as
  Render dashboard env vars directly (simplest: Render env vars become
  process env vars, and `config.py` falls back to `os.environ` when the
  `.env` file isn't present in the deployed container) — note this means
  dropping the `load_dotenv(RAG_PIPELINE_DIR / ".env")` call in production
  in favor of plain env vars, both paths already supported by
  `pydantic-settings`. Needs CORS enabled on the backend once frontend and
  backend are on different origins (currently relies on same-origin + Vite
  dev proxy — add `CORSMiddleware` allowing the Vercel origin).

## Build order (one piece per turn, per CLAUDE.md)

1. `RAG PIPELINE/ingestion/db_schema.py` — add the 4 columns + index.
2. `backend/ragpipeline.py`, `backend/identity.py`, `backend/db.py` —
   foundation modules everything else imports.
3. Delete the superseded files (section 2).
4. `backend/config.py`, `backend/errors.py` trim.
5. `backend/schemas/*.py` rewritten to match `frontend/API.md`.
6. `backend/api/routes_papers.py` (upload + list + status) — the ingestion
   gateway endpoint you specifically called out.
7. `backend/figures.py` + wire into `routes_sources.py`.
8. `RAG PIPELINE/agent/prompts.py` citation-JSON update +
   `backend/api/routes_ask.py`.
9. `backend/api/routes_compare.py`, `backend/api/routes_synthesis.py`.
10. `backend/main.py` final wiring (routers, CORS, lifespan).
11. End-to-end manual test: upload a real PDF through the frontend, watch
    status poll to `ready`, ask a question, open a citation, run compare
    and synthesis.

## Verification

No automated test suite exists yet for either side. Verification is manual,
end to end, per CLAUDE.md's "reliable end-to-end flow beats visual polish":
run `uvicorn backend.main:app --reload` and `npm run dev` in `frontend/`
together, upload one real PDF, confirm it reaches `ready`, ask a question
and confirm citations resolve to real pages/chunks, open a figure, run
compare on two ready papers, run synthesis. A written evaluation set
(≥15 questions, the hard deliverable from CLAUDE.md) comes after this is
wired and working — not part of this plan.
