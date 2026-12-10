# Project Status

Read this after CLAUDE.md/AGENTS.md at the start of every session. Keep this
file current — overwrite sections as state changes, do not append a dated
log of chat conversations here (git commit history is the record of what
happened and when; this file is the record of where things stand right
now).

## Current build state

- [x] 2026-12-10 — Pulled `backend/` (FastAPI, Akshay) and `frontend/`
      (React+Vite, gurramindra7-droid) in from the `jarvis` GitHub repo's
      `Backend`/`frontend` branches, adopted as system of record. Neither
      has been run yet in this environment — not verified working here.
      `RAG PIPELINE/` is now reference-only (superseded, not deleted).
      See CLAUDE.md repo-layout section and decisions log below.
- [x] CLAUDE.md / AGENTS.md — problem statement, FRs, evaluation criteria,
      scope boundaries, repo layout, tech stack, interaction style,
      strictly-incremental build rule, minimal-comments rule, no-premature-
      scaffolding rule, parked RAG-techniques reference
- [x] `skills/` — exists, 9 files, **parked, not in active use** (see
      decisions log) — pending user call on whether to delete
- [x] Git repo initialized, 2 commits so far (scaffolding, continuity setup)
- [x] `.venv` — Python 3.14, torch 2.14.1+cpu (pinned, unrelated to current
      PDF parser), langchain core/text-splitters/chroma/huggingface,
      sentence-transformers, pandas, openpyxl, pdfplumber, openai,
      python-dotenv installed
- [x] `.gitignore` — `.venv/`, `__pycache__/`, `.env`, `.chroma/`, and
      `data_sources/input_docs/` + `output_parsed_docs/` contents (source
      PDF used for testing is a copyrighted book, not synthetic data —
      must not be committed)
- [x] `data_sources/input_docs/`, `data_sources/output_parsed_docs/` —
      real test file present (a copyrighted PDF the user added, used for
      testing only, not committed)
- [x] `rag/parse_documents.py` — Stage 1 (Load+Parse), **verified working**
      against a real 51-page PDF: text, tables, and images all extracted,
      interleaved by actual position on the page (not stacked at the end).
      pdfplumber for PDF (not Docling — see decisions log), pandas for
      Excel, plain read for Markdown. No PPT support yet.
- [x] `rag/llm_client.py` — single LLM call wrapper (OpenAI or Azure
      OpenAI via env vars), currently only used for image captioning
- [x] `rag/caption_images.py` — written, but **decided unnecessary for now**:
      the test book already has author-written figure captions as plain
      text next to each image, so nothing is un-searchable without it.
      Matters for real enterprise docs that lack captions — revisit then.
- [x] `rag/chunk_documents.py` — Stage 2 (Split/Chunk), **verified working**:
      86 chunks from the 51-page test PDF, chunked per `## ` heading
      section + ~1500-char target. 41 images, all correctly paired with
      exactly one chunk each (image + its caption stay together, verified
      against the actual page-4 example discussed in chat). Output written
      to `data_sources/output_chunks/<stem>.json` for inspection.
- [x] `rag/embedding.py` — Stage 3 (Embed), **written, unverified** — needs
      an API key in `.env`, not yet provided. Uses OpenAI's embeddings API
      (`text-embedding-3-small`), not local `sentence-transformers` as
      originally planned (see decisions log — local transformers model
      loading is broken on this machine, confirmed, not just for vision).
- [ ] Stage 4 (Store) — not started. **Target: Neon (Postgres + pgvector)**,
      user decision 2026-12-07, not Chroma as originally planned. Schema
      discussed (see below).
- [ ] Stage 5 (Retrieve) — not started
- [ ] PPT parsing — not started, needs `python-pptx` (or MarkItDown, see
      decisions log) — not yet decided which
- [ ] `agents/` (the 6 specialized agents), `orchestration/graph.py`,
      `apps/`, `governance/`, `evaluation/` — none started

**Vector DB schema, decided but not yet implemented** (Stage 4): one row
per chunk — `id`, `document` (embedded text), `metadata.source_path`,
`metadata.doc_type`, `metadata.page`, `metadata.image_path` (singular —
Chroma's constraint, but keeping the same shape for Neon/pgvector too, no
reason to diverge).

## Next step (as of 2026-12-07)

Waiting on an API key in `.env` (`OPENAI_API_KEY` or the `AZURE_OPENAI_*`
trio) to verify `rag/embedding.py` actually runs. After that: Stage 4
(Store) — needs a Neon connection string too, since that's the target now
instead of local Chroma.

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
- 2026-12-07 — Swapped PDF parser from Docling to `pdfplumber`. Root cause
  wasn't version pinning: `torchvision`'s stable-ABI extension fails to
  load on this machine's Python 3.14 regardless of which torch version it
  pairs with (`torchvision::nms` never registers), and no older Python is
  installed/available via apt on this Ubuntu 26.04 box. `pdfplumber` has
  no torch dependency. Cost: less layout-aware than Docling on complex
  multi-column PDFs/tables — acceptable trade for actually running.
- 2026-12-07 — Corrected after user pushback: built the entire RAG module
  (5 data categories + 5 rag/ files) in one pass when asked only for
  `loaders.py`. Reverted (`data/`, `rag/` were untracked, clean removal).
  Added a binding "one file per turn, stop and verify" rule to
  CLAUDE.md/AGENTS.md. `.venv` (environment/deps) was kept — judged as
  infrastructure, not project deliverable content, and needed for the next
  approved step regardless.
- 2026-12-07 — Extended `parse_pdf` to extract images (crop from rendered
  page by bbox, since pdfplumber has no direct embedded-image API) and
  interleave them with text/tables by actual vertical position — verified
  against real figures in the test PDF, correct placement and content.
- 2026-12-07 — User deleted the `agents/` folder and said not to create
  one — it read as unrequested scope (conflated with the future 6-agent
  framework). Moved the LLM wrapper to `rag/llm_client.py` instead, scoped
  to where it's actually used right now. Added a standing rule against
  premature scaffolding of future folders.
- 2026-12-07 — User said `skills/` is not wanted for guiding the build —
  parked (not deleted pending their call) and CLAUDE.md updated to stop
  referencing it as a build-spec source.
- 2026-12-07 — User flagged inline code comments as clutter — refactored
  `parse_documents.py` into small named helper functions instead of one
  long function with inline comments explaining each step; added a
  standing minimal-comments rule to CLAUDE.md/AGENTS.md.
- 2026-12-07 — User shared the "Advanced RAG techniques" reference diagram
  (query construction/translation/routing/indexing/retrieval/generation).
  Transcribed as text into CLAUDE.md (can't embed the actual image file —
  received inline in chat, no file path available) — parked for future
  discussion, nothing from it adopted yet.
- 2026-12-07 — Decided vector DB schema: `image_path` singular, not a list
  — Chroma metadata values must be scalar, so a multi-image section splits
  into multiple chunks instead.
- 2026-12-07 — Skipped running `caption_images.py` on the test book: its
  figures already have author-written captions as plain text, so nothing
  is un-searchable without an LLM-generated one. Keep the file for real
  enterprise docs later that lack captions — not needed for this test data.
- 2026-12-07 — Chunks never cross a `## ` heading boundary (PDF page,
  Excel sheet, or a heading in plain Markdown) — simpler than allowing
  chunks to span boundaries, at the cost of splitting a paragraph that
  straddles a PDF page break into two chunks. Target size ~1500 chars.
- 2026-12-07 — User pushback: should have web-searched for real
  open-source knowledge-base content (Hugging Face, OWASP, GitHub's own
  template repos, public company handbooks) before defaulting to
  hand-authored synthetic docs. Found real free sources for every
  remaining category: GitLab's public coding-standards handbook, OWASP
  Cheat Sheet Series, GitHub's `actions/starter-workflows`, a public ADR
  research dataset (18,983 ADRs), `danluu/post-mortems`. Added a standing
  rule to CLAUDE.md/AGENTS.md to check for a real resource first. Not yet
  pulled into `data_sources/` — next actual step for the knowledge base.
- 2026-12-07 — Explored using a fine-tuned HF model (CodeBERT-VulnCWE) as
  a dedicated security classifier feeding the LLM. Initially said this
  would work locally — **that was wrong**, based on an insufficient test
  (checking that an import name resolved, not that real model weights
  actually load). Corrected: loading *any* real transformers model on this
  machine crashes with the torchvision error, confirmed with a plain text
  classifier (DistilBERT), not just vision models. This also killed the
  original local-`sentence-transformers`-for-embeddings plan. Switched
  embeddings to OpenAI's API instead. The CodeBERT idea itself is still
  sound — would need Hugging Face's hosted Inference API (remote call,
  no local load) if pursued later, not a local download.
- 2026-12-07 — User decided: Neon (Postgres + `pgvector`) for the vector
  store, replacing the original local-ChromaDB plan. Trade-off: breaks
  pure-local/offline demo capability (needs a connection string +
  internet) in exchange for one database serving both vectors and
  relational app state. Not yet implemented.
- 2026-12-10 — Collaborators pushed independent backend/frontend to the
  `jarvis` GitHub repo without coordinating on the DB schema already
  built this session. `backend/`'s ingestion reimplements chunking/
  embedding/storage with its own `papers`/`chunks`/`wiki_pages`/
  `duplicate_fingerprints` tables (plus JWT auth, per-user scoping,
  dedup/relevance gating — none of which was in the original FR scope),
  instead of the `documents`/`chunks` schema `RAG PIPELINE/ingestion/`
  already wrote and verified. User chose to adopt `backend/`+`frontend/`
  wholesale as the system of record rather than reconcile the two —
  fastest path to one working app for the hackathon deadline. Trade-off
  accepted: the tested `RAG PIPELINE/` ingestion pipeline is now orphaned
  (kept for reference, not deleted), and the added auth/scoping/dedup
  scope wasn't requested but now ships anyway since it's load-bearing in
  `backend/`'s code. Not yet run/verified in this environment — next
  step is standing up `backend/`'s `.env`, confirming no table-name
  collision against whatever's already in the Neon DB, and smoke-testing
  both apps end to end.

## Open questions

- Delete `skills/` entirely, or leave the files in place unused? (asked,
  awaiting answer)
- PPT parsing: `python-pptx` (separate per-format library, consistent with
  current approach) or switch everything to `MarkItDown` (one library,
  covers PDF/Excel/PPT, no torch dependency)? (asked, awaiting answer)
