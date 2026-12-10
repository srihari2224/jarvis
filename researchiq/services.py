"""Integration seam for the project's existing ingestion and RAG services.

Replace these adapters with imports/wrappers for the existing implementation.
The API refuses to claim success while an adapter is absent.
"""
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession


async def answer_question(session: AsyncSession, owner_id: str, question: str,
                          chunk_top_k: int, wiki_top_k: int, *, host_only: bool = False) -> Any:
    raise NotImplementedError("Connect the existing RAG answer function here.")


async def validate_and_ingest_pdf(session: AsyncSession, owner_id: str, filename: str,
                                  content: bytes) -> Any:
    """Existing pipeline must validate/safety-check, duplicate-check and relevance-check
    before indexing; rejected or review-needed files must never reach vector ingestion.
    """
    raise NotImplementedError("Connect the existing PDF ingestion pipeline here.")
