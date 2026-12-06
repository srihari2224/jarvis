---
name: security-review
description: Build FR-05 — the Security Reviewer agent that scans generated/existing code for vulnerabilities and enforces the shared refusal policy. Use when implementing agents/security_reviewer/ or governance/policy.py.
---

# Secure Coding Review (build spec)

## Where it lives

`agents/security_reviewer/agent.py` (fourth node, runs on
`state['code_artifacts']`), plus `governance/policy.py` which it shares with
`code-generation`'s refusal check — one policy definition, not two
divergent copies.

## Contract

```python
def run(state: PipelineState) -> PipelineState:
    """Reads state['code_artifacts'], writes state['security_findings']:
    list[Finding]; sets a blocking flag that orchestration checks."""

class Finding(TypedDict):
    file_path: str
    line: int | None
    severity: Literal["low", "medium", "high", "critical"]
    category: str          # e.g. "sql_injection", "hardcoded_secret"
    description: str
    remediation: str
    blocking: bool         # critical/high => True
```

## Core logic

1. **Static scan, not just an LLM opinion.** Run an actual tool as a
   subprocess — `bandit` for Python, `semgrep` with its default ruleset for
   multi-language — and parse its real output into `Finding`s first. Use
   the LLM (grounded via `rag.retriever.retrieve(..., doc_type="security")`
   against `data/security/owasp-checklist.md`) to add remediation text and
   enterprise-policy-specific findings the generic scanner wouldn't catch —
   don't replace the scanner with an LLM guess.
2. Dependency risk: run `pip-audit` / `npm audit` (per language) against
   the artifact's declared dependencies and convert findings into the same
   `Finding` shape.
3. Set `blocking=True` on any `critical`/`high` finding. `orchestration/
   graph.py` must check this and halt before `qa_engineer` runs if any
   blocking finding exists — this is the hard dependency between this
   skill and `multi-agent-orchestration`'s graph wiring.
4. `governance/policy.py:check_request()` (shared with the Developer
   agent's pre-generation refusal check) is the single source of truth for
   "what counts as a policy violation" — adding a new forbidden pattern
   means editing this one file, not two agents separately.

## Human gate

Findings + remediations render in `apps/web` with per-finding
approve-fix / dismiss / escalate actions (FR-10). Critical/high findings
block progression to `qa_engineer` until dismissed with a recorded reason
or fixed and re-scanned — don't let the pipeline silently continue past a
blocking finding.

## Tests

- Run the scanner against a file with a known-vulnerable pattern (e.g.
  `os.system(user_input)`) and assert a `critical`/`blocking` finding is
  produced from the real tool's output, not a mocked one.
- Assert `orchestration/graph.py` actually halts when `blocking=True` is
  present (integration test against the graph, not just this agent in
  isolation).
