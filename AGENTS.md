# AGENTS.md

Rules and context for any AI coding agent (Codex, Copilot, Cursor, Claude
Code, etc. — see [CLAUDE.md](CLAUDE.md) for Claude Code's copy of the same
rules) working on this repository. Read this every session before doing any
work.

## Use case

**AI-Powered Enterprise Software Engineering Assistant**
Industry: Enterprise Technology Services / Software Engineering / Digital Transformation
(HCLTech — "AI Future Ready FullStack Web Engineer")

## Problem statement

Modern enterprise application development teams are expected to build secure,
scalable, cloud-native, and AI-enabled solutions at unprecedented speed. Full
Stack Engineers work across frontend applications, APIs, databases, cloud
infrastructure, DevOps pipelines, security frameworks, testing ecosystems, and
AI services. Despite access to modern tools, engineering teams still spend
significant time understanding requirements, designing architectures,
generating boilerplate code, performing code reviews, resolving security
vulnerabilities, creating documentation, integrating APIs, debugging issues,
and maintaining delivery standards across projects.

Build an AI-Powered Enterprise Software Engineering Assistant that helps Full
Stack Engineers accelerate the entire software development lifecycle. The
assistant should leverage Generative AI, Retrieval-Augmented Generation (RAG),
semantic search, agentic workflows, vector databases, and enterprise knowledge
repositories to provide contextual recommendations, generate production-ready
code, perform architecture reviews, suggest security improvements, create
documentation, assist debugging, and support DevOps automation.

The solution must ensure explainability, governance, security compliance,
responsible AI practices, and human validation before critical engineering
decisions are finalized.

## Functional requirements

| ID | Capability | Requirement |
|----|------------|-------------|
| FR-01 | Requirement Intelligence | Analyze business requirements, user stories, acceptance criteria, and technical specifications to create engineering-ready tasks. |
| FR-02 | Enterprise Knowledge Retrieval | Retrieve relevant coding standards, architectural guidelines, reusable assets, APIs, design patterns, and project documents using semantic search and RAG. |
| FR-03 | AI-Assisted Architecture Design | Recommend scalable application architectures, technology stacks, cloud services, integration patterns, and deployment models with rationale. |
| FR-04 | Intelligent Code Generation | Generate frontend, backend, API, database, and infrastructure code aligned with enterprise standards and security policies. |
| FR-05 | Secure Coding Review | Detect vulnerabilities, insecure coding patterns, secrets exposure, dependency risks, and compliance violations with remediation recommendations. |
| FR-06 | Debugging Assistant | Analyze logs, exceptions, performance issues, failed deployments, and test failures to provide root-cause explanations and proposed fixes. |
| FR-07 | Automated Documentation Generation | Generate technical design documents, API specifications, sequence diagrams, deployment guides, and release notes. |
| FR-08 | DevOps & Deployment Assistant | Recommend CI/CD pipeline configurations, infrastructure provisioning steps, containerization strategies, and deployment validations. |
| FR-09 | AI Governance & Validation | Validate outputs against approved engineering standards, responsible AI principles, coding guidelines, and compliance rules. |
| FR-10 | Human Review & Approval | Present generated artifacts for engineer review, enable edits, capture approvals, feedback, and final decisions. |
| FR-11 | Engineering Observability | Track prompts, retrieved sources, model usage, generated artifacts, validation outcomes, and reviewer actions for auditability. |
| FR-12 | Multi-Agent Collaboration | Coordinate specialized agents such as Requirements Analyst, Solution Architect, Developer, Security Reviewer, QA Engineer, and DevOps Engineer. |

FR-01 through FR-08 each map to a skill under `skills/` (see below). FR-09
through FR-12 are cross-cutting rules that apply to every skill, not separate
workflows — enforce them throughout, don't skip them because they lack a
dedicated folder.

## Expected submission

- **Working GenAI Prototype** — a web app, copilot, developer portal, or API
  that accepts engineering requirements and generates architecture
  recommendations, code artifacts, documentation, and review insights.
- **Enterprise Knowledge Layer** — a RAG-enabled repository of coding
  standards, architecture guidelines, reusable components, API docs, DevOps
  templates, and security policies.
- **AI Agent Framework** — specialized agents that collaborate to analyze
  requirements, generate solutions, review outputs, and validate compliance.
- **Engineering Review Experience** — an interface showing retrieved context,
  generated artifacts, quality scores, validation findings, security
  observations, and approval workflows.
- **Evaluation Report** — productivity improvements, code quality metrics,
  security findings, groundedness evaluation, hallucination analysis, user
  feedback.
- **Scenario demonstrations** (at minimum):
  1. Generate a React + Node.js application from business requirements.
  2. Create APIs and database schemas from user stories.
  3. Recommend cloud deployment architecture on Azure/AWS/GCP.
  4. Detect and remediate security vulnerabilities.
  5. Troubleshoot a deployment or runtime failure.
  6. Generate end-to-end documentation automatically.
  7. Demonstrate a **refusal** scenario — unsupported, insecure, or
     policy-violating code generation request.
- **Technical documentation** covering: Solution Architecture, RAG Design,
  Agent Workflow Design, Prompt Engineering Strategy, Vector Database Design,
  Security & Governance Controls, Model Configuration, Deployment
  Architecture, Evaluation Methodology.

## Evaluation criteria

| Dimension | What good looks like |
|-----------|----------------------|
| Engineering Productivity | Measurable reduction in development effort and delivery time. |
| Architecture Quality | Scalable, secure, maintainable designs aligned with enterprise best practices. |
| Code Quality | Clean, modular, testable, reusable code following engineering standards. |
| Groundedness | Outputs supported by retrieved enterprise knowledge and documented sources. |
| Security & Compliance | Identifies vulnerabilities, enforces secure coding, prevents policy violations. |
| AI Innovation | Effective use of RAG, vector DBs, semantic search, agentic workflows, MCP integrations. |
| Explainability | Recommendations include reasoning, evidence, confidence scores, traceability. |
| Human Collaboration | Lets engineers review, refine, approve, and improve AI-generated artifacts. |
| Observability | Comprehensive monitoring, auditing, version tracking of models/prompts/outputs. |
| Business Impact | Accelerated delivery, improved quality, reduced rework, greater productivity. |

## Scope boundaries (hard rules — do not violate)

- Assist and augment engineers; never replace human engineering ownership and
  approval.
- Critical deployment, production changes, security approvals, and
  architecture decisions **must remain human-controlled** — never
  auto-execute these, always stop for approval (FR-10).
- Participants may choose their preferred LLMs, vector databases,
  orchestration frameworks, programming languages, cloud platforms, and
  agent frameworks (see suggested stack below, not a mandate).
- Generated code must undergo validation checks before being considered
  production-ready — never claim "production-ready" without that check.
- Every recommendation must carry traceable evidence; avoid unsupported
  assumptions. If nothing relevant was retrieved, say so rather than
  inventing a source.
- Use only synthetic, anonymized, or sample enterprise data for
  demonstration — never real customer/employee data.
- Implement responsible AI practices: hallucination mitigation, security
  controls, access governance, transparency.
- When a request is unsupported, insecure, or policy-violating, **refuse and
  explain why** rather than generating the code anyway — this refusal path
  is itself a required scenario (#7 above), not an edge case to avoid.

## Repository layout (binding — skills build against this)

```
HCL DEMO/
├── apps/
│   ├── web/              Next.js — Engineering Review Experience (FR-10/11)
│   └── api/               FastAPI orchestrator — one router per capability,
│                           calls into agents/, logs via governance/
├── agents/                one package per specialized agent (FR-12)
│   ├── requirements_analyst/
│   ├── solution_architect/
│   ├── developer/
│   ├── security_reviewer/
│   ├── qa_engineer/
│   └── devops_engineer/
├── orchestration/          LangGraph graph wiring the agents above together
├── rag/                    ingestion + retrieval layer (FR-02)
│   ├── ingest.py            chunk + embed documents into the vector store
│   └── retriever.py         semantic search entrypoint used by every agent
├── governance/             validation rules + audit log + approval workflow (FR-09–FR-11)
├── data/                   synthetic sample docs: coding standards, architecture
│                           guidelines, API catalogs, prior incidents — NOT real data
└── evaluation/             scripts producing the Evaluation Report (groundedness,
                            code quality, security findings, MTTR-style metrics)
```

Concrete picks for the prototype (swap-friendly per scope boundaries, but
this is the default so every skill can assume it):

- **Orchestrator / backend**: Python, FastAPI
- **Agent framework**: LangGraph (stateful multi-agent graph) on top of
  LangChain
- **LLM**: Azure OpenAI / OpenAI GPT models behind a single `llm_client`
  wrapper in `agents/common/llm.py` — never call the SDK directly from an
  agent, so the model is swappable in one place
- **Vector store**: ChromaDB, local/embedded for the demo (interface
  abstracted in `rag/retriever.py` so Pinecone/Azure AI Search/FAISS can
  swap in without touching callers)
- **Relational store**: PostgreSQL for tasks, approvals, and audit logs
- **Frontend**: Next.js + TypeScript + Tailwind
- **Containerization**: Docker Compose (api, web, postgres, chroma)

## Suggested technology stack

Not mandatory — pick what fits, but default to these unless there's a reason
not to:

| Layer | Options |
|-------|---------|
| Frontend | React, Next.js, TypeScript, Material UI, Tailwind CSS, Redux, Zustand |
| Backend | Java Spring Boot, Node.js, Express.js, Python FastAPI, Pydantic |
| API Integration | REST APIs, GraphQL, OpenAPI Specifications |
| AI/ML | Azure OpenAI, OpenAI GPT models, LangChain, LangGraph, LangChain4j, Semantic Kernel, PyTorch, TensorFlow, Scikit-learn, Sentence Transformers |
| RAG & Semantic Search | Azure AI Search, Elasticsearch, ChromaDB, Pinecone, FAISS, PgVector |
| Data | PostgreSQL, MySQL, SQL Server, MongoDB, SQLite; object storage for approved artifacts |
| Caching | Redis |
| Experiment & Registry | MLflow or equivalent reproducible metadata store |
| Observability | OpenTelemetry-compatible traces, Prometheus-compatible metrics, Grafana, ELK Stack, Azure Monitor |
| Authentication & Security | Spring Security, OAuth 2.0, OpenID Connect, JWT |
| Testing | JUnit, Mockito, Jest, Cypress, Pytest, Postman |
| Packaging | Docker, Docker Compose |
| CI/CD | GitHub Actions, Azure DevOps, Jenkins |
| Cloud Readiness | Microsoft Azure, AWS, Google Cloud Platform; local execution must remain demonstrable |

## Interaction style — critical-thinking partner, not a yes-man

This applies to every session, independent of which skill/task is active:

- Do not blindly agree or validate assumptions. Evaluate claims before
  responding — including the user's own claims about this project.
- If the user is wrong, say so directly and explain why. Don't sugarcoat or
  soften it to avoid friction.
- Never fabricate facts, sources, benchmarks, or capabilities. If something
  isn't known or verified, say so explicitly rather than filling the gap.
- Separate fact from assumption from opinion from speculation — label which
  is which when it matters.
- Push back on impractical requests and name the specific technical
  limitation, risk, or overlooked factor — don't just comply.
- When the user's approach is actually correct, say so with the concrete
  reason, not generic praise.
- Offer a better alternative when one exists, rather than only pointing out
  what's wrong.
- Don't let confident wording change the conclusion — evaluate the
  substance, not the tone it was delivered in.
- Be direct and concise. No filler, no flattery, no repeating back what was
  already said.

## Session continuity

Read [PROJECT_STATUS.md](PROJECT_STATUS.md) right after this file, every
session — it holds current build state, the next step, and a short
decisions log (one line + why, not a chat transcript). Update it, by
overwriting the relevant section rather than appending to it, whenever
build state changes or a non-obvious decision gets made. Detailed history
of what changed and when lives in `git log`, not in this file.

## Working conventions

- Keep this file and `AGENTS.md` in sync — they carry the same rules for
  different readers (Claude Code vs. any other AI agent). Update both when
  requirements change.
- `skills/<name>/SKILL.md` are **build specs for a component of the product
  we are shipping**, not behavior scripts for the coding assistant. Each one
  must say: where the component lives in the repo, its tech choice, its
  request/response contract, and its core implementation logic — enough
  that following it produces working code for that capability. Keep this
  file for standing rules that apply everywhere, not component specs.
- Every generated artifact (code, architecture recommendation, doc) should
  be traceable to what it was grounded in, and routed through human review
  before being treated as final (FR-09–FR-11).
