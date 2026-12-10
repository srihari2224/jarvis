"""Shared chunk/citation lookups against the RAG PIPELINE `chunks` table.
Used by /api/sources, /api/ask, /api/compare, /api/synthesis so citation
hydration logic (and its SQL) lives in exactly one place.
"""
from backend.schemas import Citation


def hydrate_chunks(cur, chunk_ids: list[str]) -> dict[str, dict]:
    if not chunk_ids:
        return {}
    # content_type and image_paths live inside the metadata jsonb column
    # (see RAG PIPELINE/ingestion/store.py), not as their own columns.
    cur.execute(
        """
        SELECT c.chunk_id, c.document_id, d.title, c.metadata, c.chunk_text
        FROM chunks c
        JOIN documents d ON d.document_id = c.document_id
        WHERE c.chunk_id = ANY(%s)
        """,
        (chunk_ids,),
    )
    rows: dict[str, dict] = {}
    for chunk_id, document_id, title, metadata, chunk_text in cur.fetchall():
        meta = metadata or {}
        rows[chunk_id] = {
            "chunk_id": chunk_id,
            "document_id": document_id,
            "paper_title": title,
            "content_type": meta.get("content_type"),
            "page_number": meta.get("page_number"),
            "section_heading": meta.get("section_heading"),
            "image_paths": meta.get("image_paths") or [],
            "chunk_text": chunk_text,
        }
    return rows


def number_citations(cur, chunk_ids_in_order: list[str]) -> list[Citation]:
    """Numbers each chunk_id 1..N in the order given (duplicates collapse to
    their first occurrence's number), dropping any chunk_id that no longer
    resolves to a real row."""
    seen: dict[str, int] = {}
    ordered_unique: list[str] = []
    for chunk_id in chunk_ids_in_order:
        if chunk_id not in seen:
            seen[chunk_id] = len(ordered_unique) + 1
            ordered_unique.append(chunk_id)

    hydrated = hydrate_chunks(cur, ordered_unique)
    citations: list[Citation] = []
    for chunk_id in ordered_unique:
        row = hydrated.get(chunk_id)
        if row is None:
            continue
        citations.append(
            Citation(
                number=seen[chunk_id],
                chunk_id=chunk_id,
                paper_title=row["paper_title"] or "Untitled paper",
                page=row["page_number"],
                label=row["section_heading"],
            )
        )
    return citations
