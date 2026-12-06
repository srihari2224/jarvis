# AI-Powered Enterprise Software Engineering Assistant

HCL Tech — "AI Future Ready FullStack Web Engineer" use case.

An AI assistant that helps Full Stack Engineers accelerate the software
development lifecycle: understanding requirements, designing architecture,
generating code, reviewing security, debugging, writing documentation, and
automating DevOps — with human review before anything critical ships.

## What this is

Enterprise teams spend a lot of time on repetitive engineering work:
re-reading requirements, hunting for the right coding standard, writing
boilerplate, chasing down vulnerabilities, writing docs nobody kept up to
date. This project builds a GenAI assistant (RAG + semantic search +
multi-agent workflows) that does the first pass on all of that, while a
human engineer stays in control of anything that actually ships.

See [CLAUDE.md](CLAUDE.md) / [AGENTS.md](AGENTS.md) for the full functional
requirements, scope boundaries, evaluation criteria, and suggested tech
stack that every session working on this repo should follow.

## Project structure

```
HCL DEMO/
├── README.md        — this file, for humans
├── CLAUDE.md         — rules of the project, read by Claude Code every session
├── AGENTS.md          — same rules, read by any AI coding agent
├── skills/            — BUILD SPECS, one per product capability (not yet code)
│   ├── requirement-intelligence/   FR-01
│   ├── enterprise-knowledge-rag/   FR-02
│   ├── architecture-design/        FR-03
│   ├── code-generation/            FR-04
│   ├── security-review/            FR-05
│   ├── debugging-assistant/        FR-06
│   ├── documentation-generation/   FR-07
│   ├── devops-assistant/           FR-08
│   └── multi-agent-orchestration/  FR-12
└── (not yet created) apps/, agents/, orchestration/, rag/, governance/,
    data/, evaluation/ — the actual implementation, per the repository
    layout fixed in CLAUDE.md
```

Each `skills/<name>/SKILL.md` is a **build spec for one component of the
assistant we're shipping** — where it lives in the repo, its tech choice,
its request/response contract, and its core logic — not a generic
instruction for how an AI should behave. Following a skill should produce
working code for that capability, not a conversation about it.

## Status

Scaffolding stage — structure and rules are in place. Implementation of the
assistant itself (RAG layer, agents, UI) comes next.
