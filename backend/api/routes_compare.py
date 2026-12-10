"""POST /api/compare — direct retriever.retrieve() calls (not the agent;
this needs rigid structured JSON, not open-ended conversation) plus one
Groq call per paper for the 7-aspect breakdown, then one more for the
cross-paper findings.
"""
from fastapi import APIRouter

from backend import ragpipeline
from backend.chunks import number_citations
from backend.db import run_db
from backend.errors import InvalidRequest, PaperNotFound
from backend.llm import UNTRUSTED_CONTENT_NOTICE, complete_json
from backend.schemas import (
    CompareCell,
    CompareRequest,
    CompareResponse,
    CompareRow,
    ComparePaperRef,
    Finding,
)

router = APIRouter(tags=["compare"])

ASPECTS = ["Objective", "Method", "Architecture", "Datasets", "Metrics", "Results", "Limitations"]
TOP_K = 12


def _context(paper_id: str) -> list[dict]:
    return ragpipeline.retrieve(
        query="objective method architecture datasets metrics results limitations",
        document_ids=[paper_id],
        top_k=TOP_K,
    )


def _format_context(chunks: list[dict]) -> str:
    return "\n\n".join(f"[chunk_id={c['chunk_id']}]\n{c['chunk_text']}" for c in chunks)


_ASPECT_SYSTEM = (
    "You analyze one research paper's excerpts and summarize it along fixed "
    "aspects. Respond with ONLY a JSON object: "
    '{"aspects": {"Objective": {"text": str, "chunk_ids": [str]}, ...}} '
    f"with exactly these keys: {ASPECTS}. For an aspect not covered by the "
    "excerpts, use \"text\": \"Not reported.\" and \"chunk_ids\": []. Every "
    "non-empty text must cite at least one real chunk_id from the excerpts. "
    + UNTRUSTED_CONTENT_NOTICE
)

_FINDINGS_SYSTEM = (
    "You compare excerpts from two research papers (Paper A, Paper B). "
    "Respond with ONLY a JSON object: "
    '{"similarities": [{"text": str, "chunk_ids": [str]}], '
    '"differences": [{"text": str, "chunk_ids": [str]}], '
    '"tradeoffs": [{"text": str, "chunk_ids": [str]}]}. '
    "Every entry must cite at least one real chunk_id from the excerpts "
    "(from either paper). Use empty lists where nothing applies. "
    + UNTRUSTED_CONTENT_NOTICE
)


@router.post("/compare", response_model=CompareResponse)
async def compare_papers(payload: CompareRequest) -> CompareResponse:
    if len(payload.paper_ids) != 2 or payload.paper_ids[0] == payload.paper_ids[1]:
        raise InvalidRequest("Compare needs exactly two different paper_ids.")

    def titles(cur) -> dict[str, str]:
        cur.execute(
            "SELECT document_id, title FROM documents WHERE document_id = ANY(%s) AND status = 'ready'",
            (payload.paper_ids,),
        )
        return dict(cur.fetchall())

    title_by_id = await run_db(titles)
    for pid in payload.paper_ids:
        if pid not in title_by_id:
            raise PaperNotFound(f"Paper {pid} is not ready or does not exist.")

    chunks_by_paper = {pid: _context(pid) for pid in payload.paper_ids}

    all_chunk_ids_in_order: list[str] = []

    def collect(chunk_ids: list[str]) -> None:
        all_chunk_ids_in_order.extend(chunk_ids)

    rows: list[CompareRow] = []
    aspect_data: dict[str, dict] = {}
    for pid in payload.paper_ids:
        parsed = complete_json(_ASPECT_SYSTEM, _format_context(chunks_by_paper[pid]), max_tokens=2000)
        aspect_data[pid] = parsed.get("aspects", {})
        for aspect in ASPECTS:
            collect(aspect_data[pid].get(aspect, {}).get("chunk_ids", []))

    findings_input = "\n\n".join(
        f"=== Paper {label} ({title_by_id[pid]}) ===\n{_format_context(chunks_by_paper[pid])}"
        for label, pid in zip(["A", "B"], payload.paper_ids)
    )
    findings = complete_json(_FINDINGS_SYSTEM, findings_input, max_tokens=2000)
    for key in ("similarities", "differences", "tradeoffs"):
        for item in findings.get(key, []):
            collect(item.get("chunk_ids", []))

    citations_by_chunk_id: dict[str, int] = {}
    numbered = await run_db(lambda cur: number_citations(cur, all_chunk_ids_in_order))
    for c in numbered:
        citations_by_chunk_id[c.chunk_id] = c.number
    by_number = {c.number: c for c in numbered}

    def to_citations(chunk_ids: list[str]) -> list:
        nums = sorted({citations_by_chunk_id[cid] for cid in chunk_ids if cid in citations_by_chunk_id})
        return [by_number[n] for n in nums]

    for aspect in ASPECTS:
        cells = [
            CompareCell(
                paper_id=pid,
                text=aspect_data[pid].get(aspect, {}).get("text", "Not reported."),
                citations=to_citations(aspect_data[pid].get(aspect, {}).get("chunk_ids", [])),
            )
            for pid in payload.paper_ids
        ]
        rows.append(CompareRow(aspect=aspect, cells=cells))

    def findings_list(key: str) -> list[Finding]:
        return [
            Finding(text=item.get("text", ""), citations=to_citations(item.get("chunk_ids", [])))
            for item in findings.get(key, [])
        ]

    return CompareResponse(
        papers=[ComparePaperRef(paper_id=pid, title=title_by_id[pid]) for pid in payload.paper_ids],
        rows=rows,
        similarities=findings_list("similarities"),
        differences=findings_list("differences"),
        tradeoffs=findings_list("tradeoffs"),
    )
