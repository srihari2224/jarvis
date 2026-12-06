---
name: enterprise-knowledge-rag
description: Build FR-02 — the RAG/semantic-search layer every other agent queries for coding standards, architecture guidelines, reusable assets, and docs. Use when implementing or modifying rag/ingest.py or rag/retriever.py, or seeding data/.
---

# Enterprise Knowledge Retrieval (build spec)

This is infrastructure every other agent depends on — build it before
building agents that call it.

## Where it lives

`rag/ingest.py`, `rag/retriever.py`, `data/` (synthetic source documents).

## What to build

**1. Seed data (`data/`)** — synthetic, not real. Create a handful of
markdown/JSON files representing: coding standards (e.g. `data/standards/
python-style.md`), architecture guidelines (`data/architecture/
microservices-patterns.md`), an API catalog (`data/apis/internal-apis.json`),
DevOps templates (`data/devops/ci-templates.md`), and a security policy
(`data/security/owasp-checklist.md`). These are the only grounding sources
that exist until real enterprise docs are plugged in — every retrieval
result traces back to one of these files.

**2. Ingestion (`rag/ingest.py`)**
```python
def ingest(source_dir: str, collection: str) -> int:
    """Chunk every file under source_dir, embed, upsert into Chroma.
    Returns number of chunks written."""
```
- Chunk by heading/paragraph (~300–500 tokens), not fixed-char windows, so a
  chunk is a coherent standard/rule, not a mid-sentence cut.
- Embed with `sentence-transformers` (e.g. `all-MiniLM-L6-v2`) for local/
  offline demo use; swappable to Azure OpenAI embeddings via the same
  `llm_client` wrapper.
- Store metadata per chunk: `source_path`, `doc_type` (standard/architecture/
  api/devops/security), `chunk_id` — required so every downstream answer can
  cite a specific file, not just "the knowledge base."

**3. Retrieval (`rag/retriever.py`)**
```python
def retrieve(query: str, doc_type: str | None = None, k: int = 5) -> list[RetrievedChunk]:
    """Semantic search over the collection, optionally filtered by doc_type.
    RetrievedChunk = {text, source_path, doc_type, score}."""
```
- This is the **one function every agent calls** — `requirements_analyst`,
  `solution_architect`, `developer`, `security_reviewer`, `devops_engineer`
  all import `rag.retriever.retrieve`, never query Chroma directly. Keeps
  the vector store swappable in one place (Pinecone/Azure AI
  Search/FAISS/PgVector per scope boundaries).
- Return an empty list, not a fabricated chunk, when nothing scores above a
  relevance threshold (e.g. cosine similarity < 0.3) — callers must handle
  "nothing grounded this" explicitly (feeds FR-09 groundedness evaluation).

## API surface exposed to the rest of the app

`apps/api` should expose `GET /knowledge/search?q=...&doc_type=...` purely
as a debugging/demo endpoint backed by `retrieve()` — not a separate
implementation.

## Groundedness contract

Every agent response that claims "per enterprise standard X" must include
the `source_path` of the chunk that justified it, in a `sources: []` field
on its output. This is what `evaluation/` later scores for groundedness/
hallucination — if an agent doesn't pass sources through, the metric can't
be computed later.

## Tests

- Ingest the sample `data/` set, assert expected chunk counts and that
  metadata round-trips.
- Retrieve a query with a known matching doc and assert the top result's
  `source_path` matches.
- Retrieve a nonsense/off-topic query and assert an empty or low-confidence
  result rather than a forced top-k match.
