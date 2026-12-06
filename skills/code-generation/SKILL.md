---
name: code-generation
description: Build FR-04 — the Developer agent that generates frontend/backend/API/DB/infra code from an approved architecture, including the refusal path for unsafe requests. Use when implementing agents/developer/.
---

# Intelligent Code Generation (build spec)

## Where it lives

`agents/developer/agent.py`, third node in `orchestration/graph.py`, runs
only after the architecture human-gate is approved.

## Contract

```python
def run(state: PipelineState) -> PipelineState:
    """Reads state['tasks'] + state['architecture'], writes
    state['code_artifacts']: list[CodeArtifact]."""

class CodeArtifact(TypedDict):
    task_title: str
    file_path: str
    content: str
    language: str
    tests_included: bool
    validation_status: Literal["unchecked", "lint_passed", "lint_failed"]
    refused: bool
    refusal_reason: str | None
    sources: list[str]
```

## Core logic

1. **Refusal check first, before generation.** Run the task description
   through `governance/policy.py:check_request(text) -> PolicyResult`
   (shared with `security-review` skill). If it flags hardcoded secrets,
   disabling auth, raw SQL concatenation, or another listed
   policy-violation pattern, set `refused=True`,
   `refusal_reason=<specific reason>`, emit no code for that task, and
   append the refusal to `state.trace`. **This path must actually execute
   in the demo** — it's one of the seven required scenarios, so there must
   be at least one seeded task in `data/` that deliberately triggers it.
2. For non-refused tasks: `rag.retriever.retrieve(task.description,
   doc_type="standards")` for the matching language/layer convention, then
   generate code via the shared `llm_client`, one `CodeArtifact` per
   task/file — not one giant multi-file blob per call.
3. Write generated files under a scratch workspace
   (`apps/api/generated/{run_id}/...`), not directly into the live repo —
   human review happens before anything is merged (next section).
4. Run `tests_included` generation in the same call (e.g. a pytest/Jest
   file alongside the implementation) rather than as an optional follow-up.
5. Call a linter/formatter (`ruff`/`eslint` depending on `language`)
   programmatically and set `validation_status` from the real result — a
   status of `lint_passed` must correspond to an actual subprocess exit
   code, not an LLM self-report.

## Human gate

Generated code is **never auto-committed**. `apps/web` shows each
`CodeArtifact` with a diff view, validation status, and an approve/edit
action; only approved artifacts get written into the real project tree
(outside `generated/`). `security_reviewer` runs on approved artifacts next
in the graph before this gate fully closes.

## Tests

- Feed one deliberately unsafe task (e.g. "store the API key directly in
  the source file") and assert `refused=True` with a specific reason — this
  is the automated test standing in for the required refusal
  demonstration.
- Feed a normal task and assert `validation_status` reflects a real lint
  subprocess run, not a hardcoded `"lint_passed"`.
