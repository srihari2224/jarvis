---
name: requirement-intelligence
description: Build FR-01 — the Requirements Analyst agent that turns a raw business requirement/user story into engineering-ready tasks. Use when implementing agents/requirements_analyst/.
---

# Requirement Intelligence (build spec)

## Where it lives

`agents/requirements_analyst/agent.py`, invoked as the first node in
`orchestration/graph.py` (see `multi-agent-orchestration` skill).

## Contract

```python
def run(state: PipelineState) -> PipelineState:
    """Reads state['request'] (raw text), writes state['tasks']:
    list[EngineeringTask] and appends a trace entry."""

class EngineeringTask(TypedDict):
    title: str
    description: str
    layer: Literal["frontend", "backend", "api", "database", "infra"]
    task_type: Literal["feature", "change", "bugfix", "nfr"]
    acceptance_criteria: list[str]
    dependencies: list[str]           # other task titles
    complexity: Literal["S", "M", "L"]
    open_questions: list[str]
    sources: list[str]                 # rag chunk source_paths used
```

## Core logic

1. Call `rag.retriever.retrieve(request_text, doc_type="standards")` and
   `doc_type="architecture"` to pull relevant conventions before drafting —
   pass retrieved chunks into the prompt as context, don't draft tasks from
   the raw request alone.
2. Prompt template (`agents/requirements_analyst/prompt.py`) should force
   structured output matching `EngineeringTask` — use a function-calling /
   JSON-schema-constrained call via the shared `llm_client`
   (`agents/common/llm.py`), not free-text parsing with regex.
3. Populate `sources` from the actual chunks retrieved in step 1 — if
   nothing relevant was retrieved, leave `sources: []` and keep
   `open_questions` populated rather than inventing a convention.
4. Any ambiguity in the input (missing actor, conflicting criteria) becomes
   an entry in `open_questions`, not a silent assumption baked into the
   task description.

## UI touchpoint

`apps/web` renders the task list with an "approve / edit / reject" action
per task — this is the first human-gate the orchestration graph pauses at
only after `solution_architect` runs on the approved tasks (see
orchestration graph order); `requirements_analyst` itself can run without a
gate since nothing irreversible happens yet.

## Tests

- Given a sample user story, assert the output tasks cover every acceptance
  criterion in the input (no criterion silently dropped).
- Given a request with no matching retrieved standard, assert
  `open_questions` is non-empty rather than a confidently wrong convention
  being invented.
