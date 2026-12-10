"""The one ingestion endpoint: a PDF upload runs the entire RAG PIPELINE
(parse -> upload images -> chunk -> enrich -> embed -> store) as a single
background job, with `documents.status` tracking progress for the
frontend's 3-second poll.
"""
import logging
import uuid
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, UploadFile
from typing import Literal

from backend import ragpipeline
from backend.config import get_settings
from backend.db import run_db
from backend.errors import EmptyOrUnreadablePDF, FileTooLarge, PaperNotFound, UnsupportedFileType
from backend.identity import GLOBAL_SCOPE, Identity, require_identity, user_scope
from backend.schemas import PaperStatusResponse, PaperSummary, PaperUploadResponse

logger = logging.getLogger(__name__)
router = APIRouter(tags=["papers"])

UPLOAD_DIR = ragpipeline.PROJECT_ROOT / "data_sources" / "output" / "uploads"


def _set_status(cur, document_id: str, status: str, error: str | None = None) -> None:
    cur.execute(
        "UPDATE documents SET status = %s, error = %s WHERE document_id = %s",
        (status, error, document_id),
    )


def _run_ingestion(pdf_path: Path, document_id: str, owner_scope: str, uploaded_by: str) -> None:
    """Runs synchronously in a background thread; never raises (errors are
    recorded on the row for the status endpoint to surface)."""
    import psycopg
    import os

    def set_status(status: str, error: str | None = None) -> None:
        with psycopg.connect(os.environ["NEON_DATABASE_URL"].strip()) as conn:
            with conn.cursor() as cur:
                _set_status(cur, document_id, status, error)
            conn.commit()

    try:
        set_status("parsing")
        doc = ragpipeline.parse_pdf(str(pdf_path), ragpipeline.IMAGE_OUTPUT_DIR)
        doc.document_id = document_id

        ragpipeline.upload_document_images(doc)
        chunks = ragpipeline.chunk_document(doc)
        if not chunks:
            set_status("failed", "No extractable text was found in this PDF (it may be scanned).")
            return

        set_status("indexing")
        ragpipeline.enrich_all(chunks)
        ragpipeline.embed_all(chunks)
        ragpipeline.store(doc, chunks)

        with psycopg.connect(os.environ["NEON_DATABASE_URL"].strip()) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE documents SET owner_scope = %s, uploaded_by = %s, status = 'ready', error = NULL "
                    "WHERE document_id = %s",
                    (owner_scope, uploaded_by, document_id),
                )
            conn.commit()
        logger.info("document=%s ingestion complete chunks=%d", document_id, len(chunks))
    except Exception as exc:  # noqa: BLE001 — background job, must not crash the pool
        logger.exception("document=%s ingestion failed", document_id)
        set_status("failed", f"{type(exc).__name__}: {exc}")


@router.post("/papers", response_model=PaperUploadResponse)
async def upload_paper(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    scope: Literal["global", "user"] = Form(default="user"),
    identity: Identity = Depends(require_identity),
) -> PaperUploadResponse:
    settings = get_settings()

    looks_like_pdf = (file.content_type == "application/pdf") or (file.filename or "").lower().endswith(".pdf")
    if not looks_like_pdf:
        raise UnsupportedFileType("Only PDF files are accepted.")

    file_bytes = await file.read(settings.max_upload_bytes + 1)
    if len(file_bytes) > settings.max_upload_bytes:
        raise FileTooLarge(f"File exceeds the maximum upload size of {settings.max_upload_mb} MB.")
    if len(file_bytes) == 0 or not file_bytes.startswith(b"%PDF-"):
        raise EmptyOrUnreadablePDF("This file is empty or not a valid PDF.")

    document_id = f"doc_{uuid.uuid4().hex[:12]}"
    owner_scope = GLOBAL_SCOPE if scope == "global" else user_scope(identity.user_id)

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    pdf_path = UPLOAD_DIR / f"{document_id}.pdf"
    pdf_path.write_bytes(file_bytes)

    def insert_checking(cur) -> None:
        cur.execute(
            "INSERT INTO documents (document_id, source_path, file_type, title, parser_used, owner_scope, "
            "uploaded_by, status) VALUES (%s, %s, %s, %s, %s, %s, %s, 'checking')",
            (document_id, str(pdf_path), "pdf", file.filename, "pending", owner_scope, identity.user_id),
        )

    await run_db(insert_checking)

    background_tasks.add_task(_run_ingestion, pdf_path, document_id, owner_scope, identity.user_id)

    return PaperUploadResponse(paper_id=document_id, status="checking")


@router.get("/papers", response_model=list[PaperSummary])
async def list_papers(
    scope: Literal["user", "global"],
    identity: Identity = Depends(require_identity),
) -> list[PaperSummary]:
    target_scope = GLOBAL_SCOPE if scope == "global" else user_scope(identity.user_id)

    def query(cur) -> list[tuple]:
        cur.execute(
            "SELECT document_id, title, status, error, ingested_at FROM documents "
            "WHERE owner_scope = %s ORDER BY ingested_at DESC",
            (target_scope,),
        )
        return cur.fetchall()

    rows = await run_db(query)
    return [
        PaperSummary(
            paper_id=document_id,
            title=title or "Untitled paper",
            scope=scope,
            status=status,
            error=error,
            created_at=ingested_at.isoformat(),
        )
        for document_id, title, status, error, ingested_at in rows
    ]


@router.get("/papers/{paper_id}/status", response_model=PaperStatusResponse)
async def get_paper_status(paper_id: str) -> PaperStatusResponse:
    def query(cur) -> tuple | None:
        cur.execute("SELECT status, error FROM documents WHERE document_id = %s", (paper_id,))
        return cur.fetchone()

    row = await run_db(query)
    if row is None:
        raise PaperNotFound("This paper does not exist.")
    status, error = row
    return PaperStatusResponse(paper_id=paper_id, status=status, error=error)
