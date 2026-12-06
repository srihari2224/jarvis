---
name: debugging-assistant
description: Build FR-06 — the standalone debugging capability that analyzes a log/stack trace/failed deployment and proposes a root cause and fix. Use when implementing apps/api/routers/debug.py and its supporting logic (not part of the main pipeline graph).
---

# Debugging Assistant (build spec)

Unlike the other agents, this is **not a node in the main requirement →
deploy graph** — it's invoked ad hoc, whenever an engineer has a failure to
investigate. Build it as its own entrypoint.

## Where it lives

`apps/api/routers/debug.py`, backed by `agents/developer/debug.py` (reuses
the Developer agent's code-context access, not a new top-level agent
package).

## Contract

```
POST /debug/analyze
  body: { logs: str, stack_trace: str | None, recent_changes: str | None }
  -> {
       root_causes: [{ explanation, confidence, evidence: [str] }],  # ranked
       proposed_fix: { file_path, diff } | None,
       reproduction_steps: [str] | None,
       sources: [str]
     }
```

## Core logic

1. Parse the stack trace/log for the actual failing frame/line — extract
   it programmatically (regex/traceback parser per language), don't rely on
   the LLM to "read" unstructured text for the exact location.
2. If `recent_changes` (a diff or commit list) is provided, correlate the
   failing location against changed lines first — a root cause that
   touches a line changed in the last commit outranks one that doesn't.
3. Retrieve similar historical issues via `rag.retriever.retrieve(error_
   signature, doc_type=None)` if `data/` contains any seeded incident
   examples — cite them in `sources` when used.
4. Return **multiple ranked root causes with confidence**, not a single
   answer — forcing a single guess when the evidence is ambiguous
   contradicts the evaluation criterion on explainability.
5. `proposed_fix` is a diff scoped to the identified root cause only — no
   unrelated refactor bundled in.
6. Never auto-apply the fix. The endpoint returns a proposal; applying it
   to the real codebase is a separate, explicit action gated through
   `apps/web`.

## Tests

- Feed a synthetic stack trace with a known injected bug and assert the
  top-ranked root cause actually points at the injected line.
- Feed an ambiguous log with two equally plausible causes and assert both
  appear ranked, rather than the endpoint collapsing to one.
