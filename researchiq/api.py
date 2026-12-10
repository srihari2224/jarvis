from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from researchiq.auth import Identity, current_host, current_user
from researchiq.config import settings
from researchiq.db import get_session
from researchiq.models import Paper
from researchiq.schemas import PaperItem, PaperList, QuestionRequest, QuestionResponse, UploadResponse
from researchiq import services

router = APIRouter()


@router.get("/health")
async def health():
    return {"status": "ok"}


@router.get("/papers", response_model=PaperList)
async def list_user_papers(identity: Identity = Depends(current_user), session: AsyncSession = Depends(get_session)):
    result = await session.scalars(select(Paper).where(Paper.visibility == "user", Paper.owner_id == identity.subject)
                                   .order_by(Paper.created_at.desc()))
    rows = result.all()
    return PaperList(items=[PaperItem(id=p.id, title=p.title, metadata=p.metadata_json, status=p.status,
                                      created_at=p.created_at) for p in rows])


@router.get("/host/papers", response_model=PaperList)
async def list_host_papers(identity: Identity = Depends(current_host), session: AsyncSession = Depends(get_session)):
    result = await session.scalars(select(Paper).where(Paper.visibility == "host")
                                   .order_by(Paper.created_at.desc()))
    rows = result.all()
    return PaperList(items=[PaperItem(id=p.id, title=p.title, metadata=p.metadata_json, status=p.status,
                                      created_at=p.created_at) for p in rows])


async def _ask(identity: Identity, payload: QuestionRequest, session: AsyncSession, *, host_only: bool):
    try:
        result = await services.answer_question(session, identity.subject, payload.question,
                                                payload.chunk_top_k, payload.wiki_top_k, host_only=host_only)
    except NotImplementedError:
        raise HTTPException(503, "Question answering is not configured.")
    return QuestionResponse.model_validate(result)


@router.post("/questions", response_model=QuestionResponse)
async def ask_user(payload: QuestionRequest, identity: Identity = Depends(current_user),
                   session: AsyncSession = Depends(get_session)):
    return await _ask(identity, payload, session, host_only=False)


@router.post("/host/questions", response_model=QuestionResponse)
async def ask_host(payload: QuestionRequest, identity: Identity = Depends(current_host),
                   session: AsyncSession = Depends(get_session)):
    return await _ask(identity, payload, session, host_only=True)


@router.post("/papers/upload", response_model=UploadResponse, status_code=202)
async def upload_pdf(file: UploadFile = File(...), identity: Identity = Depends(current_user),
                    session: AsyncSession = Depends(get_session)):
    if file.content_type != "application/pdf":
        raise HTTPException(415, "Only PDF uploads are supported.")
    content = await file.read(settings.max_upload_bytes + 1)
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(413, "The PDF exceeds the upload size limit.")
    if not content.startswith(b"%PDF-"):
        raise HTTPException(400, "The uploaded file is not a valid PDF.")
    try:
        result = await services.validate_and_ingest_pdf(session, identity.subject, file.filename or "upload.pdf", content)
    except NotImplementedError:
        raise HTTPException(503, "PDF ingestion is not configured.")
    return UploadResponse.model_validate(result)
