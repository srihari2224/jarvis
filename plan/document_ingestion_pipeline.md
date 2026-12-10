# Document Ingestion — Final Plan (step by step)

## Step 1 — Parse each format into JSON

| Format | Parser | Image extraction |
|---|---|---|
| Digital PDF | pdfplumber | Yes, proven |
| Scanned PDF (text) | pytesseract | N/A |
| Scanned PDF (tables) | img2table | N/A |
| Word (.docx) | python-docx | Yes |
| Excel (.xlsx/.xls) | openpyxl + pandas | Partial |
| PowerPoint (.pptx) | python-pptx | Yes |

Output: one JSON per document. Headings, tables (as rows, not flattened), content type, page/slide/sheet number, and image references all preserved in that JSON.

## Step 2 — Images: scrape (extract), upload, link by chunk_id

| Step | Action |
|---|---|
| Scrape | Parser extracts the embedded picture (raw image bytes) out of the document during Step 1 — "scraping" and "extracting bytes" are the same action |
| Upload | Those bytes go to S3 immediately, never stored elsewhere |
| Reference | Only `image_id` + S3 path kept from here on, no raw bytes in JSON/DB |
| Link | Image's path is written into the `image_paths` field of the chunk **after** it in reading order — so pulling an image back later is just: take a `chunk_id` → read its metadata → `image_paths` is already there |

## Step 3 — Chunk the JSON (never the original file)

| Content type in JSON | Strategy name | Split rule |
|---|---|---|
| Prose | Heading-aware chunking | One chunk per section; token-limit split only as fallback |
| Table | Table-aware chunking | One chunk per table; header repeated if split; never mid-row |
| Spreadsheet rows | Row-aware chunking | N rows per chunk, header repeated |
| Slide | Slide-aware chunking | One chunk per slide |
| Image | (no chunk of its own) | Path attached to next chunk's `image_paths`, per Step 2 |

## Step 4 — Per-chunk enrichment

**Model: `openai/gpt-oss-120b` on Groq** (API key in `RAG PIPELINE/.env` as `GROQ_API_KEY`). Same model is the agent LLM in architecture 1 — one model identity, different call sites. Generates: summary, keywords, hypothetical questions, category — one call per chunk.

## Step 5 — Embed

**Embedding endpoint: Ollama on EC2** at `http://65.2.212.147:11434/api/embed`.
**Model: `hf.co/jsonMartin/voyage-4-nano-gguf:latest`** (quantized Voyage-4-nano running on Ollama).
**Dimensions: 1024** (verified against a live call, not assumed). This is the number that goes into the Neon `vector(N)` column — **not 1536**.

Embedding API generates `embedding` from each chunk's `embed_text` (not `chunk_text` — see definitions below) — one call per chunk.

| Field | What it is | Example |
|---|---|---|
| `chunk_text` | Raw extracted content, as it appeared in the source | "Vendor A guarantees 99.95% uptime..." |
| `embed_text` | `chunk_text` with section heading / document title prepended, before sending to the embedding model | "Document: Vendor Handbook > Section: Vendor SLA Comparison > Vendor A guarantees 99.95% uptime..." |

`embed_text` exists only to make the embedding retrieve well; the final answer shown to a user always uses the clean `chunk_text`.

## Where LLM / embedding are actually used

| Step | LLM needed? | Embedding needed? |
|---|---|---|
| 1. Parse | No | No |
| 2. Image extract/upload | No | No |
| 3. Chunk | No | No |
| 4. Enrich (summary/keywords) | **Yes** — small/cheap model | No |
| 5. Embed | No | **Yes** — `text-embedding-3-small` |

## Step 6 — Store in Neon (Postgres + pgvector)

**Neon project: `HCL`**, region AWS US East 2 (Ohio). Postgres + Object Storage + AI Gateway services are all enabled on the same project.
**Database connection string** lives in `NEON_DATABASE_URL` in `.env` — do not hardcode it anywhere else.

| chunk_id (PK) | document_id (FK) | chunk_text | embed_text | embedding | summary | keywords | hypothetical_questions | metadata |
|---|---|---|---|---|---|---|---|---|
| chunk_014 | doc_a1b2c3 | raw table rows | contextualized text | **vector(1024)** | LLM summary | LLM keywords | LLM hypothetical questions | `{"content_type":"table","page_number":12,"section_heading":"Vendor SLA Comparison","image_paths":["<neon-s3>/images/doc_a1b2c3/img_007.png"]}` |

`chunk_id` and `document_id` are real top-level columns (needed for primary-key/join lookups, so they can't live inside jsonb). Everything else that's descriptive but not queried by join — `content_type`, `page_number`, `section_heading`, `image_paths` — stays inside the `metadata` jsonb column.

### Image object storage — Neon Object Storage, not AWS S3 proper

| Setting | Value |
|---|---|
| Endpoint | `AWS_ENDPOINT_URL_S3` in `.env` (Neon-hosted S3-compatible endpoint) |
| Bucket name | `images` (visibility: Public, created in Neon project `HCL`) |
| Credentials | `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY` in `.env` (Neon-issued `nak_*`/`nsk_*` keys — not real AWS keys) |
| Region | `AWS_REGION=us-east-2` |
| Client | Standard `boto3` S3 client, with `endpoint_url` set from env — works unchanged because the bucket is S3-protocol-compatible |

### Neon AI Gateway — token present but routing not decided yet

`NEON_AI_GATEWAY_TOKEN=nt_live_...` is in `.env`. Neon's AI Gateway is a single endpoint that can route to Groq/OpenAI/others. Two real options for the LLM calls (enrichment + agent):

- **Call Groq directly** using `GROQ_API_KEY` → simpler, one vendor to debug.
- **Route everything through Neon AI Gateway** → single-endpoint control, cost/usage visibility, easier to swap models later, but one more layer in the trace.

Not decided yet — flagged in "Still needed" below.

## Code-writing rules for implementation

| Rule | Why |
|---|---|
| One complete, working file per step above — not a pile of small patches/commits | This code has to be explained afterward; a file should read as one coherent unit, not a history of edits |
| Each file opens with a short docstring: what step it implements, which library it uses, what file(s) it reads/writes | So the purpose is clear before reading the logic |
| Function/variable names carry the meaning (`extract_tables_from_sheet`, not `process2`) | Explaining the code means naming already does half the explaining |
| Minimal inline comments — one line only where something is genuinely non-obvious (a workaround, a quirk of a library), never narrating what a line does | Matches CLAUDE.md's existing rule; self-explanatory code + good names beat comment clutter |
| No half-finished functions, no stubs left in place of real logic | If a step isn't done, the file isn't shown yet — not shown with gaps |

## Still needed before implementation

- One sample file each: scanned PDF, .docx, .xlsx, .pptx
- ~~Small LLM model name for Step 4~~ → **decided: `openai/gpt-oss-120b` on Groq**
- ~~Embedding API URL / model / dimensions~~ → **decided: Ollama on EC2, voyage-4-nano-gguf, 1024 dims**
- ~~S3 for images~~ → **decided: Neon Object Storage, bucket `images`**
- ~~Neon Postgres connection~~ → **decided: `NEON_DATABASE_URL` in .env**
- **Open:** route LLM calls directly to Groq or through Neon AI Gateway (both tokens are in `.env`)
