"""
The 7-stage retrieval pipeline from plan/agentic_architecture_2.md, as
plain Python. No LangChain, no agent — pure function in, ranked
RetrievedChunk list out. `retrieval/tool.py` wraps this for the agent.
"""

import os
import sys
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from pgvector import Vector
from pgvector.psycopg import register_vector

RAG_PIPELINE_DIR = Path(__file__).parent.parent
sys.path.insert(0, str(RAG_PIPELINE_DIR / "ingestion"))

from embed import embed_text  # noqa: E402

load_dotenv(RAG_PIPELINE_DIR / ".env")

RRF_K = 60
VECTOR_CANDIDATES = 20
KEYWORD_CANDIDATES = 20
TOP_K_CEILING = 20


def _connect():
    conn = psycopg.connect(os.environ["NEON_DATABASE_URL"].strip())
    register_vector(conn)
    return conn


def _embed_query(query: str) -> list[float]:
    url = os.environ["EMBEDDING_API_URL"]
    model = os.environ["EMBEDDING_MODEL"]
    return embed_text(query, url, model)


def _vector_search(
    cur, query_vector: list[float], document_ids: list[str] | None, category: str | None
) -> list[tuple[str, float]]:
    # pgvector's register_vector() only intercepts numpy arrays / its own
    # Vector type for comparison operators like <=> — a plain Python list
    # gets bound as double precision[], which has no <=> operator at all.
    # Confirmed against real Neon data; must wrap explicitly.
    qv = Vector(query_vector)
    cur.execute(
        """
        SELECT chunk_id, embedding <=> %s AS distance
        FROM chunks
        WHERE (%s::text[] IS NULL OR document_id = ANY(%s))
          AND (%s::text IS NULL OR category = %s)
        ORDER BY embedding <=> %s
        LIMIT %s
        """,
        (
            qv,
            document_ids,
            document_ids,
            category,
            category,
            qv,
            VECTOR_CANDIDATES,
        ),
    )
    return [(row[0], row[1]) for row in cur.fetchall()]


def _keyword_search(
    cur,
    query: str,
    keywords: list[str] | None,
    document_ids: list[str] | None,
    category: str | None,
) -> list[tuple[str, float]]:
    fts_text = " ".join([query, *(keywords or [])])
    cur.execute(
        """
        SELECT chunk_id, ts_rank(tsv, plainto_tsquery('english', %s)) AS rank
        FROM chunks
        WHERE tsv @@ plainto_tsquery('english', %s)
          AND (%s::text[] IS NULL OR document_id = ANY(%s))
          AND (%s::text IS NULL OR category = %s)
        ORDER BY rank DESC
        LIMIT %s
        """,
        (
            fts_text,
            fts_text,
            document_ids,
            document_ids,
            category,
            category,
            KEYWORD_CANDIDATES,
        ),
    )
    return [(row[0], row[1]) for row in cur.fetchall()]


def _rrf_fuse(
    vector_hits: list[tuple[str, float]], keyword_hits: list[tuple[str, float]]
) -> list[tuple[str, float]]:
    scores: dict[str, float] = {}
    for rank, (chunk_id, _) in enumerate(vector_hits, start=1):
        scores[chunk_id] = scores.get(chunk_id, 0.0) + 1.0 / (RRF_K + rank)
    for rank, (chunk_id, _) in enumerate(keyword_hits, start=1):
        scores[chunk_id] = scores.get(chunk_id, 0.0) + 1.0 / (RRF_K + rank)
    return sorted(scores.items(), key=lambda item: item[1], reverse=True)


def _hydrate(cur, chunk_ids: list[str]) -> dict[str, dict]:
    if not chunk_ids:
        return {}
    cur.execute(
        """
        SELECT c.chunk_id, c.document_id, d.title, c.metadata, c.chunk_text
        FROM chunks c
        JOIN documents d ON d.document_id = c.document_id
        WHERE c.chunk_id = ANY(%s)
        """,
        (chunk_ids,),
    )
    rows = {}
    for chunk_id, document_id, title, metadata, chunk_text in cur.fetchall():
        rows[chunk_id] = {
            "chunk_id": chunk_id,
            "document_id": document_id,
            "paper_title": title,
            "page_number": metadata.get("page_number"),
            "section_heading": metadata.get("section_heading"),
            "chunk_text": chunk_text,
            "image_paths": metadata.get("image_paths") or [],
        }
    return rows


def retrieve(
    query: str,
    document_ids: list[str] | None = None,
    category: str | None = None,
    keywords: list[str] | None = None,
    top_k: int = 5,
) -> list[dict]:
    top_k = min(top_k, TOP_K_CEILING)
    query_vector = _embed_query(query)

    with _connect() as conn:
        with conn.cursor() as cur:
            vector_hits = _vector_search(cur, query_vector, document_ids, category)
            keyword_hits = _keyword_search(cur, query, keywords, document_ids, category)
            fused = _rrf_fuse(vector_hits, keyword_hits)[:top_k]
            hydrated = _hydrate(cur, [chunk_id for chunk_id, _ in fused])

    results = []
    for chunk_id, score in fused:
        row = hydrated.get(chunk_id)
        if row is None:
            continue
        results.append({**row, "score": score})
    return results
