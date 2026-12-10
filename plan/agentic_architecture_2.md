# Retrieval Tool — Detailed Design (plan 2 of 3)

Companion to `agentic_architecture.md` (plan 1). That file says the agent
has exactly one tool. This file is the exact design of that tool.

No MCP. No web search. Both were in an earlier draft of this file,
dropped per direction — research corpus is closed, neither has a job.

## Tool signature (what the agent sees)

```python
retrieval(
    query: str,
    document_ids: list[str] | None = None,
    category: str | None = None,
    keywords: list[str] | None = None,
    top_k: int = 5,
) -> list[RetrievedChunk]
```

The agent decides every argument. The tool itself does not plan.

`RetrievedChunk`:

```python
{
    "chunk_id":        str,
    "document_id":     str,
    "paper_title":     str,
    "page_number":     int | None,
    "section_heading": str | None,
    "chunk_text":      str,
    "image_paths":     list[str],   # S3 URIs, the agent can inspect later
    "score":           float,       # final fused rank score
}
```

## Pipeline — 7 stages inside the tool

Each stage either narrows the candidate pool or reorders it. **Stage 0 is
internal to the tool — the agent never sees an embedding vector and never
calls an "embed" tool.** It only ever passes/receives text. Whatever
sub-question string the agent decided on (its own planning, splitting,
rephrasing — see plan 1) is what gets embedded here, once per
`retrieval()` call.

| Stage | What | How | Source in DB |
|---|---|---|---|
| 0. Embed query | Call `embed_text(query, ...)` (`ingestion/embed.py`) against the **same** voyage-4-nano endpoint/model used at ingestion time. Must match ingestion's embedding space or cosine similarity is meaningless. Deterministic, not an LLM call, not agent-visible. | `embed_text(query, EMBEDDING_API_URL, EMBEDDING_MODEL)` → `list[float]` | — |
| 1. Metadata filter | Apply `WHERE` on `document_ids`, `category`. Narrows pool *before* expensive search | `WHERE document_id = ANY(%s) AND metadata->>'category' = %s` | `chunks.document_id`, `chunks.metadata` |
| 2. Vector search | Cosine search using stage 0's vector | `ORDER BY embedding <=> %s LIMIT 20` | `chunks.embedding vector(1024)` |
| 3. Keyword / FTS | Postgres full-text search on `chunk_text` + stored `keywords[]` + stored `hypothetical_questions[]`. Everything useful for keyword matching lives in one tsvector | `WHERE tsv @@ plainto_tsquery(%s)` | `chunks.chunk_text` + `keywords` + `hypothetical_questions` |
| 4. Hypothetical-question hit boost | If the user's query matches a stored `hypothetical_questions` entry well via the FTS of stage 3, that chunk is almost certainly the answer. Boost its RRF rank | Scored inside stage 3's tsvector — ranking weighted by which field matched | Same tsvector as stage 3 |
| 5. RRF fusion | Reciprocal Rank Fusion merges the vector result list and the keyword result list into one ordered list | `1/(k+rank)` sum across lists, standard RRF with k=60 | — |
| 6. Return top_k | Clip to `top_k`, join against `documents` for `paper_title` | — | `documents.title` |

Reranker stage (Cohere / Voyage API) is **reserved for the next phase, not wired now** — the fused RRF ordering is the ranking we ship first. Add a reranker only if retrieval quality tests show it's needed.

## How we actually use `hypothetical_questions`

We spent one Groq call per chunk at ingestion to generate 3–5 hypothetical questions each chunk could answer (125 chunks in Neon today, all have them). The retrieval uses them **as keyword-matchable text**, not as separate vectors:

- Put `chunk_text`, `keywords[]`, and `hypothetical_questions[]` into one combined `tsvector` column (ideally materialized on the table, or built at query time if the volume stays small).
- When the user's query lexically overlaps with a stored hypothetical question, the FTS score spikes — this is a strong signal that chunk is the answer, and RRF carries that signal into the final ranking.

**Why not embed each hypothetical question as its own vector?** Possible later, requires a new column (`hypQ_embedding vector(1024)[]`) and a re-ingest. Starting with the FTS approach: zero schema change, zero re-ingest, and catches most of the benefit for query-phrased questions.

## Required one-time DB setup (not yet done)

Need to add before any retrieval code runs:

```sql
ALTER TABLE chunks
    ADD COLUMN tsv tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('english', chunk_text), 'A') ||
        setweight(to_tsvector('english', array_to_string(coalesce(keywords, '{}'), ' ')), 'B') ||
        setweight(to_tsvector('english', array_to_string(coalesce(hypothetical_questions, '{}'), ' ')), 'B')
    ) STORED;

CREATE INDEX chunks_tsv_gin ON chunks USING gin(tsv);
```

Weight A on `chunk_text`, weight B on keywords + hypothetical questions — matches in the raw text count more than matches in the generated metadata, but the metadata still gets credit.

## Multi-paper strategy — supported by the agent, not the tool

The tool accepts a list of `document_ids` and applies it as a filter. It does not know whether the agent is asking about one paper or comparing several. **The agent fans out:**

| User intent | Agent behavior |
|---|---|
| One paper | 1 call, `document_ids=[id]` |
| Compare A vs B | 2 calls in parallel, `document_ids=[A]` and `document_ids=[B]`, results stay separate |
| Across whole collection | 1 call, no filter, higher `top_k` |
| Collection scope with topic filter | 1 call, `category=...` |

Keeping the fan-out in the agent (not the tool) keeps the retrieval tool simple and deterministic.

## Top-k per call — agent decides, not a fixed default

Different question shapes want different `top_k`:

| Call pattern | Reasonable `top_k` |
|---|---|
| Focused "what does X say about Y" | 5 |
| Each side of a comparison (per paper) | 3–4 |
| Survey ("which papers do Y") | 10 |
| Figure/table lookup with `keywords=["Figure 3"]` | 3 |

The agent system prompt teaches it which `top_k` fits which pattern. Hard ceiling at 20 enforced inside the tool (the stage-2 vector LIMIT) — the agent can't ask for a thousand.

## What the tool does NOT do

- Does not decide filters (agent's job)
- Does not split queries (agent's job)
- Does not synthesize answers (agent's job)
- Does not know about multi-paper comparison patterns (agent fans out)
- Does not call the LLM — pure retrieval, deterministic
- Does not expose embedding vectors to the agent in any form — query
  embedding (stage 0) is internal plumbing, reusing `ingestion/embed.py`'s
  `embed_text()`, never a separate agent-callable tool

The simpler the tool stays, the easier the agent's behavior is to reason about.
