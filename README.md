# ResearchIQ API

FastAPI route scaffold for ResearchIQ. User and host paper listings are scoped by the verified identity. The PDF upload route validates basic PDF properties before calling the ingestion adapter.

## Routes

- `GET /health` — process liveness.
- `GET /papers` — authenticated user's papers, newest first.
- `GET /host/papers` — host-only papers, newest first.
- `POST /questions` — user question; calls the user-scoped RAG adapter.
- `POST /host/questions` — host question; calls the RAG adapter with host-only scope.
- `POST /papers/upload` — authenticated multipart PDF upload; use the `file` field.

Protected routes require `Authorization: Bearer <JWT>`. The verified JWT subject supplies ownership; clients do not send user IDs. Host routes require the verified `host` role.

## PDF acceptance and privacy

Only a user's PDF that passes the existing safety and duplicate checks and is relevant to the research database may be indexed. An irrelevant or duplicate PDF must not create chunks or embeddings. If relevance cannot be evaluated, leave it pending review or report that evaluation is unavailable; do not accept it silently. Responses must not disclose host paper titles, IDs, excerpts, matching candidates, or internal scores.

The upload adapter must run parsing, safety, duplicate, and relevance checks before vector insertion. The current `researchiq.services.validate_and_ingest_pdf` is an integration placeholder and raises `NotImplementedError`; upload therefore returns `503` until the real pipeline is connected.

## Setup

1. Install dependencies with `pip install -r requirements.txt`.
2. Copy `.env.example` to `.env` and set the Neon `DATABASE_URL` and a strong `JWT_SECRET`.
3. Apply `migrations/0001_api_papers.sql` to the database.
4. Run `uvicorn main:app --reload`.

`researchiq.services.answer_question` is also an integration placeholder. Question endpoints return `503` until the existing RAG service is connected. This scaffold does not reimplement ingestion, embeddings, wiki generation, or answer generation.
