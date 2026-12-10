"""POST /api/synthesis — direct retriever.retrieve() across every ready
paper the caller can see, then one Groq call for a cross-paper summary +
AI-labeled research gaps.
"""
from fastapi import APIRouter, Depends

from backend import ragpipeline
from backend.chunks import number_citations
from backend.db import run_db
from backend.identity import GLOBAL_SCOPE, Identity, require_identity, user_scope
from backend.llm import UNTRUSTED_CONTENT_NOTICE, complete_json
from backend.schemas import Citation, Gap, SynthesisResponse

router = APIRouter(tags=["synthesis"])

TOP_K = 20

_SYNTHESIS_SYSTEM = (
    "You read excerpts from a collection of research papers and write a "
    "concise literature synthesis. Respond with ONLY a JSON object: "
    '{"summary": str, "summary_chunk_ids": [str], '
    '"gaps": [{"idea": str, "reason": str, "chunk_ids": [str]}]}. '
    "`summary` may use \"[1]\", \"[2]\"... referring to position in "
    "`summary_chunk_ids`. Each gap's `reason` must be evidence from the "
    "excerpts (not invented), and `idea` must read as an AI-generated "
    "suggestion, not an established finding. " + UNTRUSTED_CONTENT_NOTICE
)


@router.post("/synthesis", response_model=SynthesisResponse)
async def synthesis(identity: Identity = Depends(require_identity)) -> SynthesisResponse:
    def ready_document_ids(cur) -> list[str]:
        cur.execute(
            "SELECT document_id FROM documents WHERE status = 'ready' AND (owner_scope = %s OR owner_scope = %s)",
            (user_scope(identity.user_id), GLOBAL_SCOPE),
        )
        return [row[0] for row in cur.fetchall()]

    document_ids = await run_db(ready_document_ids)
    if not document_ids:
        return SynthesisResponse(summary="", citations=[], gaps=[])

    chunks = ragpipeline.retrieve(
        query="objectives methods architectures datasets metrics results limitations",
        document_ids=document_ids,
        top_k=TOP_K,
    )
    context = "\n\n".join(
        f"[chunk_id={c['chunk_id']} paper='{c['paper_title']}']\n{c['chunk_text']}" for c in chunks
    )

    parsed = complete_json(_SYNTHESIS_SYSTEM, context, max_tokens=2500)

    summary_chunk_ids = [str(c) for c in parsed.get("summary_chunk_ids", [])]
    citations = await run_db(lambda cur: number_citations(cur, summary_chunk_ids))
    by_chunk_id = {c.chunk_id: c for c in citations}

    def to_citations(chunk_ids: list[str]) -> list[Citation]:
        seen = []
        for cid in chunk_ids:
            c = by_chunk_id.get(cid)
            if c and c not in seen:
                seen.append(c)
        return seen

    gaps = [
        Gap(
            idea=g.get("idea", ""),
            reason=g.get("reason", ""),
            citations=to_citations([str(c) for c in g.get("chunk_ids", [])]),
        )
        for g in parsed.get("gaps", [])
    ]

    return SynthesisResponse(summary=parsed.get("summary", ""), citations=citations, gaps=gaps)
