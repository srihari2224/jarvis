---
name: devops-assistant
description: Build FR-08 — the DevOps Engineer agent that produces a concrete CI/CD + containerization + deployment-validation plan for approved code. Use when implementing agents/devops_engineer/.
---

# DevOps & Deployment Assistant (build spec)

## Where it lives

`agents/devops_engineer/agent.py`, final node in `orchestration/graph.py`,
runs after `qa_engineer` on code that has already passed the security gate.

## Contract

```python
def run(state: PipelineState) -> PipelineState:
    """Reads state['code_artifacts'] (approved), writes
    state['devops_plan']: DevOpsPlan."""

class DevOpsPlan(TypedDict):
    dockerfile: str
    compose_snippet: str
    ci_pipeline_yaml: str          # concrete GitHub Actions / Azure DevOps YAML
    provisioning_steps: list[str]
    validation_steps: list[str]    # health checks, smoke tests
    rollback_plan: str
    sources: list[str]
```

## Core logic

1. `rag.retriever.retrieve(code_summary, doc_type="devops")` against
   `data/devops/ci-templates.md` before generating — reuse the retrieved
   template structure rather than freehand-inventing pipeline stages each
   time.
2. Generate an actual runnable `Dockerfile` scoped to the artifact's
   language/framework — base image, only the dependencies the code
   actually declares, non-root user.
3. `ci_pipeline_yaml` must be valid YAML for the chosen tool (default:
   GitHub Actions) with real stage names: build → test → security-scan
   (reuses `security-review`'s tool invocations) → package → deploy-gate.
4. `validation_steps` must be concrete and executable (e.g. `curl -f
   http://localhost:8080/health`), not vague ("check that it works").
5. `rollback_plan` is mandatory, not optional — a `DevOpsPlan` missing one
   is incomplete and should fail validation in `governance/`.
6. **No autonomous execution.** This agent only produces the plan/config
   files; nothing here invokes `docker build`, `kubectl apply`, or a real
   cloud API. Scope boundary: critical deployment stays human-executed.

## Human gate

`apps/web` renders the plan with an approve/edit action; approval only
marks the plan as reviewed in `state.approvals` — it does not trigger any
real infrastructure change from inside this app.

## Tests

- Assert generated `Dockerfile` references only dependencies actually
  present in the corresponding `CodeArtifact`s (no hallucinated packages).
- Assert `ci_pipeline_yaml` parses as valid YAML and contains all five
  required stages.
- Assert a `DevOpsPlan` with an empty `rollback_plan` fails governance
  validation.
