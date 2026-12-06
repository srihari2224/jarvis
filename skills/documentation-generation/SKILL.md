---
name: documentation-generation
description: Build FR-07 — generates technical docs, API specs, sequence diagrams, deployment guides, and release notes from the pipeline's actual output. Use when implementing agents/qa_engineer/docs.py or a dedicated apps/api/routers/docs.py endpoint.
---

# Automated Documentation Generation (build spec)

## Where it lives

`apps/api/routers/docs.py`, reads from a completed/partial
`PipelineState` (so it documents what was actually built, not a fresh
guess) — not a separate agent with its own state.

## Contract

```
POST /docs/generate
  body: { run_id: str, doc_type: "design" | "api_spec" | "sequence_diagram"
          | "deployment_guide" | "release_notes" }
  -> { content: str, format: "markdown" | "openapi_yaml" | "mermaid", sources: [str] }
```

## Core logic

1. Load the `PipelineState` for `run_id` — the approved architecture,
   approved code artifacts, security findings, devops plan. Generation
   reads these structured fields directly, not free-text reconstruction
   from a chat transcript.
2. `doc_type` dispatch, each with a fixed template so output is consistent
   across runs:
   - `design`: problem, approved architecture (with rationale/trade-offs
     carried over verbatim from `state.architecture`), key decisions.
   - `api_spec`: derive actual OpenAPI YAML from the `CodeArtifact` files
     under `apps/api/` routers for this run — parse route
     decorators/signatures, don't hand-write a spec that could drift from
     the real code.
   - `sequence_diagram`: emit Mermaid `sequenceDiagram` syntax reflecting
     `state.trace` (agent-to-agent calls in actual order), so the diagram
     literally reflects what ran, not an idealized flow.
   - `deployment_guide`: derived from `state.devops_plan` (see
     `devops-assistant` skill) — steps, env vars, rollback.
   - `release_notes`: summarize `state.code_artifacts` (what changed) +
     `state.security_findings` (what was fixed) for this run.
3. Every generated doc carries a `sources` list pointing at the specific
   `PipelineState` fields/trace entries it was built from, for the same
   groundedness reason as every other skill here.

## Human gate

Docs render in `apps/web` with an edit box before "publish" — treat
generated docs as a draft, not final, same as code (FR-10).

## Tests

- Generate `api_spec` for a run with known routes and assert the output
  YAML actually lists those routes (diff against real route registration,
  not a snapshot of expected prose).
- Generate `sequence_diagram` and assert node order matches `state.trace`
  order for that run.
