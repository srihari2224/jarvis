"""POST /api/ask — direct retrieve() + one JSON-constrained Groq call.

Deliberately NOT the multi-turn Deep Agent: gpt-oss-120b leaks raw
chain-of-thought into tool-call slots on follow-up turns, which Groq
rejects with `output_parse_failed` (400). The agent also costs 3-5 LLM
calls per question, which overruns the 8000 TPM on-demand tier. Compare
and synthesis already use this single-call shape; ask now matches.
RAG PIPELINE/agent/ is still the retrieval-tool owner and stays intact.
"""
import json
import logging
import uuid

from fastapi import APIRouter, Depends

from backend import ragpipeline
from backend.chunks import number_citations
from backend.db import run_db
from backend.identity import GLOBAL_SCOPE, Identity, require_identity, user_scope
from backend.llm import UNTRUSTED_CONTENT_NOTICE, check_question_safety, complete_json
from backend.schemas import AskRequest, AskResponse, Citation, Step

logger = logging.getLogger(__name__)
router = APIRouter(tags=["ask"])

TOP_K = 8

_ANSWER_SYSTEM = (
    "You answer questions about a closed collection of research papers, "
    "using ONLY the excerpts provided. Respond with ONLY a JSON object: "
    '{"answer": str, "enough_evidence": bool, "citation_chunk_ids": [str]}.\n'
    "- Cite with [1], [2]... in `answer`, where [n] is the n-th entry of "
    "`citation_chunk_ids` (1-indexed).\n"
    "- `citation_chunk_ids` must contain only real chunk_id values from the "
    "excerpts below. Never invent one.\n"
    "- If the excerpts do not answer the question, set `enough_evidence` to "
    "false, `citation_chunk_ids` to [], and briefly say what is missing. "
    "Do not fabricate.\n"
    "- Label any research-gap or future-direction suggestion as "
    "AI-generated, not a finding from the papers.\n" + UNTRUSTED_CONTENT_NOTICE
)


def _allowed_document_ids(cur, identity: Identity, paper_ids: list[str] | None) -> list[str]:
    if paper_ids:
        return paper_ids
    cur.execute(
        "SELECT document_id FROM documents WHERE status = 'ready' AND (owner_scope = %s OR owner_scope = %s)",
        (user_scope(identity.user_id), GLOBAL_SCOPE),
    )
    return [row[0] for row in cur.fetchall()]


def _format_context(chunks: list[dict]) -> str:
    return "\n\n".join(
        f"[chunk_id={c['chunk_id']} paper='{c['paper_title']}' page={c['page_number']}]\n{c['chunk_text']}"
        for c in chunks
    )


@router.post("/ask", response_model=AskResponse)
async def ask_question(
    payload: AskRequest,
    identity: Identity = Depends(require_identity),
) -> AskResponse:
    check_question_safety(payload.question)

    allowed_ids = await run_db(_allowed_document_ids, identity, payload.paper_ids)
    if not allowed_ids:
        return AskResponse(
            answer="",
            enough_evidence=False,
            citations=[],
            steps=[Step(name="Searched the papers", detail="No ready papers to search")],
        )

    chunks = ragpipeline.retrieve(
        query=payload.question,
        document_ids=allowed_ids,
        top_k=TOP_K,
    )

    if not chunks:
        return AskResponse(
            answer="",
            enough_evidence=False,
            citations=[],
            steps=[Step(name="Searched the papers", detail="No matching passages found")],
        )

    user_content = f"Question: {payload.question}\n\nExcerpts:\n{_format_context(chunks)}"
    parsed = complete_json(_ANSWER_SYSTEM, user_content, max_tokens=1500)

    answer = str(parsed.get("answer", ""))
    enough_evidence = bool(parsed.get("enough_evidence", False))
    chunk_ids = [str(c) for c in parsed.get("citation_chunk_ids", [])]

    retrieved_ids = {c["chunk_id"] for c in chunks}
    chunk_ids = [cid for cid in chunk_ids if cid in retrieved_ids]

    citations: list[Citation] = await run_db(lambda cur: number_citations(cur, chunk_ids))

    steps = [
        Step(name="Searched the papers", detail=f"{len(chunks)} passages found"),
        Step(name="Wrote the answer", detail=f"Using {len(citations)} cited passage(s)"),
    ]

    def log_conversation(cur) -> None:
        cur.execute(
            "INSERT INTO conversations (conversation_id, owner_scope, paper_ids, question, answer, "
            "enough_evidence, citations) VALUES (%s, %s, %s, %s, %s, %s, %s)",
            (
                f"conv_{uuid.uuid4().hex[:12]}",
                user_scope(identity.user_id),
                payload.paper_ids,
                payload.question,
                answer,
                enough_evidence,
                json.dumps([c.model_dump() for c in citations]),
            ),
        )

    await run_db(log_conversation)

    return AskResponse(
        answer=answer,
        enough_evidence=enough_evidence,
        citations=citations,
        steps=steps,
    )
