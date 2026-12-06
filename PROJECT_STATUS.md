# Project Status

Read this after CLAUDE.md/AGENTS.md at the start of every session. Keep this
file current — overwrite sections as state changes, do not append a dated
log of chat conversations here (git commit history is the record of what
happened and when; this file is the record of where things stand right
now).

## Current build state

Nothing implemented yet. Scaffolding only:

- [x] CLAUDE.md / AGENTS.md — problem statement, FRs, evaluation criteria,
      scope boundaries, repo layout, tech stack, interaction style
- [x] `skills/` — build specs for FR-01–FR-08, FR-12 (9 skills)
- [x] Git repo initialized, baseline committed
- [ ] `data/` — synthetic seed documents (standards, architecture,
      API catalog, DevOps templates, security policy)
- [ ] `rag/ingest.py`, `rag/retriever.py` — FR-02
- [ ] `agents/requirements_analyst/` — FR-01
- [ ] `agents/solution_architect/` — FR-03
- [ ] `agents/developer/` — FR-04
- [ ] `agents/security_reviewer/` — FR-05
- [ ] `agents/devops_engineer/` — FR-08
- [ ] `apps/api/routers/debug.py` — FR-06
- [ ] `apps/api/routers/docs.py` — FR-07
- [ ] `orchestration/graph.py` — FR-12
- [ ] `apps/web` — Engineering Review Experience (FR-10/11)
- [ ] `governance/` — policy checks, audit trail (FR-09/FR-11)
- [ ] `evaluation/` — Evaluation Report generation

## Next step (as of 2026-12-07)

Start the RAG pipeline: seed `data/`, then build `rag/ingest.py` +
`rag/retriever.py` per `skills/enterprise-knowledge-rag/SKILL.md`. This is
the dependency every agent calls into, so build it first.

## Decisions log

(one line per decision, with why — not the conversation that led to it)

- 2026-12-07 — Using use case #1 from the HCL docx ("AI-Powered Enterprise
  Software Engineering Assistant") as the problem statement, since the
  source file is titled "FullStack Web Engineer" and that use case matches.
- 2026-12-07 — Repo layout and stack fixed in CLAUDE.md (FastAPI + LangGraph
  + ChromaDB + Postgres + Next.js) so all skill build specs target the same
  structure instead of describing it abstractly.
- 2026-12-07 — Rejected a per-session MEMORY.md chat-log auto-loaded by
  CLAUDE.md: it grows unbounded and gets loaded into every future session's
  context regardless of relevance. Using this status file (overwritten, not
  appended) plus git history instead.

## Open questions

(none currently)
