"""Pydantic shapes matching frontend/API.md exactly — field names here are
load-bearing, the frontend reads them as-is."""
from pydantic import BaseModel


class Citation(BaseModel):
    number: int
    chunk_id: str
    paper_title: str
    page: int | None = None
    label: str | None = None


class PaperSummary(BaseModel):
    paper_id: str
    title: str
    scope: str  # "user" | "global"
    status: str
    error: str | None = None
    created_at: str


class PaperUploadResponse(BaseModel):
    paper_id: str
    status: str


class PaperStatusResponse(BaseModel):
    paper_id: str
    status: str
    error: str | None = None


class AskRequest(BaseModel):
    question: str
    paper_ids: list[str] | None = None


class Step(BaseModel):
    name: str
    detail: str | None = None


class AskResponse(BaseModel):
    answer: str
    enough_evidence: bool
    citations: list[Citation]
    steps: list[Step]


class SourceResponse(BaseModel):
    chunk_id: str
    paper_title: str
    page: int | None = None
    section: str | None = None
    type: str
    label: str | None = None
    caption: str | None = None
    content: str
    image_url: str | None = None


class CompareRequest(BaseModel):
    paper_ids: list[str]


class ComparePaperRef(BaseModel):
    paper_id: str
    title: str


class CompareCell(BaseModel):
    paper_id: str
    text: str
    citations: list[Citation]


class CompareRow(BaseModel):
    aspect: str
    cells: list[CompareCell]


class Finding(BaseModel):
    text: str
    citations: list[Citation]


class CompareResponse(BaseModel):
    papers: list[ComparePaperRef]
    rows: list[CompareRow]
    similarities: list[Finding]
    differences: list[Finding]
    tradeoffs: list[Finding]


class Gap(BaseModel):
    idea: str
    reason: str
    citations: list[Citation]


class SynthesisResponse(BaseModel):
    summary: str
    citations: list[Citation]
    gaps: list[Gap]
