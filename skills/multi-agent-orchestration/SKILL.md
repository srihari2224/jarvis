---
name: multi-agent-orchestration
description: Build FR-12 — the coordinator that wires Requirements Analyst, Solution Architect, Developer, Security Reviewer, QA Engineer, and DevOps Engineer agents into one pipeline with human-approval gates. Use when implementing orchestration/graph.py or apps/api routers that drive a multi-step request.
---

# Multi-Agent Collaboration (build spec)

This is the piece that makes it "a multi-agent framework" rather than seven
unconnected scripts — it owns hand-off and state between agents.

## Where it lives

`orchestration/graph.py` (LangGraph graph definition), `orchestration/
state.py` (shared state schema), `apps/api/routers/pipeline.py` (HTTP
entrypoint).

## Shared state schema (`orchestration/state.py`)

```python
class PipelineState(TypedDict):
    request: str                       # original user/business input
    tasks: list[EngineeringTask]        # from requirements_analyst
    architecture: ArchitectureProposal | None
    code_artifacts: list[CodeArtifact]
    security_findings: list[Finding]
    docs: list[DocArtifact]
    devops_plan: DevOpsPlan | None
    approvals: list[ApprovalRecord]      # FR-10 — human decisions so far
    trace: list[AgentStep]               # FR-11 — every agent call, its
                                          # inputs, retrieved sources, and
                                          # output, for audit
```

Every agent node reads from and writes to this one state object — this is
what "coordination" concretely means here, not just calling functions in
sequence with no shared memory.

## Graph wiring (`orchestration/graph.py`)

```
requirements_analyst → solution_architect → [HUMAN GATE] →
developer → security_reviewer → [HUMAN GATE] →
qa_engineer → devops_engineer → [HUMAN GATE]
```

- Each node is a thin wrapper calling the corresponding `agents/<name>/
  run(state) -> state` function — the actual logic lives in each agent's own
  skill-built module, this file only sequences them.
- **Human gates are real interrupts, not log lines.** Use LangGraph's
  interrupt/checkpoint mechanism (or an equivalent polling flag in
  `PipelineState.approvals`) so the graph actually pauses and the API
  returns a "pending approval" status until `apps/web` posts a decision —
  do not fake this as a no-op that always continues.
- A node that fails or that `security_reviewer` flags as blocking must stop
  the pipeline, not silently proceed to the next stage.

## API contract (`apps/api/routers/pipeline.py`)

- `POST /pipeline/start {request: str} -> {run_id, status}`
- `GET /pipeline/{run_id} -> PipelineState` (current state + trace, for the
  Engineering Review Experience UI)
- `POST /pipeline/{run_id}/approve {stage, decision, feedback?} -> PipelineState`
  — resumes the graph past the corresponding human gate

## Observability (FR-11)

Every node append to `state.trace` with: agent name, timestamp, input
summary, retrieved source paths (from `rag.retriever`), output summary,
model/version used. This is what the Engineering Observability deliverable
and the Evaluation Report are built from later — if a node skips this,
there's nothing to audit for that step.

## Tests

- Run the graph end-to-end with a stub request and assert it actually
  pauses at each human gate (doesn't silently skip it).
- Assert `security_reviewer` returning a blocking finding halts the
  pipeline rather than reaching `devops_engineer`.
- Assert every stage appends a trace entry with non-empty `sources` or an
  explicit "no grounding found" marker.
