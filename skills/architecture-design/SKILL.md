---
name: architecture-design
description: Build FR-03 — the Solution Architect agent that recommends stack/cloud/integration pattern with rationale for a set of engineering tasks. Use when implementing agents/solution_architect/.
---

# AI-Assisted Architecture Design (build spec)

## Where it lives

`agents/solution_architect/agent.py`, the second node in
`orchestration/graph.py`, downstream of `requirements_analyst`.

## Contract

```python
def run(state: PipelineState) -> PipelineState:
    """Reads state['tasks'], writes state['architecture']: ArchitectureProposal."""

class ArchitectureCandidate(TypedDict):
    stack: dict[str, str]              # layer -> chosen tech, e.g. {"frontend": "React"}
    cloud: Literal["Azure", "AWS", "GCP"]
    integration_pattern: str
    rationale: str
    tradeoffs: str
    sources: list[str]

class ArchitectureProposal(TypedDict):
    candidates: list[ArchitectureCandidate]   # 1-3
    recommended_index: int
```

## Core logic

1. `rag.retriever.retrieve(tasks_summary, doc_type="architecture")` before
   generating candidates — this call is what makes it RAG-grounded rather
   than the LLM's generic training-data opinion; without it, don't ship
   this agent as satisfying FR-02/FR-03 together.
2. Generate 1–3 `ArchitectureCandidate`s via structured LLM output, each
   populated from the suggested stack table in `CLAUDE.md` unless retrieved
   material justifies a deviation — a deviation must cite why in
   `rationale`.
3. Pick `recommended_index` based on an explicit, stated rule (e.g. lowest
   operational complexity meeting the task's NFRs) — not an unexplained
   default to candidate 0.
4. If retrieval returned nothing relevant, set `sources: []` on every
   candidate and the rationale must say "no enterprise precedent found,
   recommending general best practice" — never imply a citation that isn't
   there.

## Human gate

This is the **first real approval gate** in the pipeline
(`orchestration/graph.py`) — the graph must pause here (see
`multi-agent-orchestration` skill's interrupt mechanism) until
`apps/web` posts an approval/edit/rejection before `developer` runs. Do not
let `developer` start against an unapproved architecture.

## UI touchpoint

`apps/web` renders all candidates side-by-side with rationale/trade-offs
and the cited sources, with a selector + approve/edit action — not just the
single recommended candidate, since evaluators need to see the comparison
that happened (Evaluation Guidance: Architecture Quality, Explainability).

## Tests

- Assert the chosen `recommended_index` candidate's rationale references at
  least one of: a retrieved source, or an explicit "no precedent" statement
  — never neither.
- Assert the pipeline actually halts at this node pending approval (don't
  assert only that the function returns a value).
