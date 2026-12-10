from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class PaperItem(BaseModel):
    id: UUID
    title: str
    metadata: dict = Field(default_factory=dict)
    status: str
    created_at: datetime


class PaperList(BaseModel):
    items: list[PaperItem]


class QuestionRequest(BaseModel):
    question: str = Field(min_length=1, max_length=10_000)
    chunk_top_k: int = Field(default=5, ge=1, le=100)
    wiki_top_k: int = Field(default=5, ge=1, le=100)


class Citation(BaseModel):
    paper_id: UUID
    title: str
    page: int | None = None


class QuestionResponse(BaseModel):
    answer: str
    citations: list[Citation] = Field(default_factory=list)


class UploadResponse(BaseModel):
    id: UUID
    filename: str
    status: str
    message: str
    created_at: datetime
