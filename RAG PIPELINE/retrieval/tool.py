"""
LangChain @tool wrapper around retriever.retrieve() — the single tool
the agent sees (plan 1). Thin: no planning, no LLM calls, exact
signature from plan 2.
"""

from langchain_core.tools import tool

from retriever import retrieve as _retrieve


@tool
def retrieval(
    query: str,
    document_ids: list[str] | None = None,
    category: str | None = None,
    keywords: list[str] | None = None,
    top_k: int = 5,
) -> list[dict]:
    """
    Search the closed research-paper collection.

    Returns a list of chunks, each with: chunk_id, document_id,
    paper_title, page_number, section_heading, chunk_text, image_paths,
    score.

    - document_ids: scope to specific papers' document_id values.
    - category: filter by the chunk's stored category.
    - keywords: extra terms to bias keyword/full-text matching.
    - top_k: how many chunks to return (hard ceiling 20).
    """
    return _retrieve(
        query=query,
        document_ids=document_ids,
        category=category,
        keywords=keywords,
        top_k=top_k,
    )
