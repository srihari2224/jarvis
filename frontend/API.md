# ResearchIQ API (what the frontend expects)

All endpoints are under the base path `/api`. In development, Vite forwards
`/api` to `http://localhost:8000`. The browser only ever calls the same
origin, so the backend does not need CORS for local development.

## Headers

Every request sends an `X-User-Id` header. This is a random ID that the
frontend creates once and keeps in localStorage. Use it to tell users' own
papers apart.

## Errors

Any error response (4xx or 5xx) should have this JSON body:

```json
{ "detail": "message" }
```

The frontend shows `detail` to the user. FastAPI's default validation error
(`detail` as a list of `{ msg }`) is also handled.

## Citations

A citation always has this shape, wherever it appears:

```json
{ "number": 1, "chunk_id": "c-101", "paper_title": "Paper title", "page": 2, "label": "Section 1" }
```

- `number` is what the user sees as `[1]`. Inside one response, the same
  number should always point to the same `chunk_id`, and text such as
  `answer` or `summary` should refer to citations by these numbers.
- `chunk_id` is passed to `GET /api/sources/{chunk_id}` when the user clicks
  the citation.

## Paper status values

`checking | parsing | indexing | writing_wiki | ready | failed | rejected`

`ready`, `failed` and `rejected` are final. While a paper has any other
status, the frontend calls the status endpoint every 3 seconds and shows the
steps Checking, Parsing, Indexing, Writing wiki. For `failed` and
`rejected`, put the reason in `error`; it is shown to the user.

## Endpoints

### GET /api/papers?scope=user|global

Lists papers. `scope=user` means the papers of the user in `X-User-Id`.
`scope=global` means the papers that everyone can search.

```json
[
  {
    "paper_id": "p1",
    "title": "Paper title",
    "scope": "user",
    "status": "ready",
    "error": null,
    "created_at": "2026-11-28T09:14:00Z"
  }
]
```

`created_at` is an ISO 8601 date-time (UTC). It is shown as "Added <date>".

### POST /api/papers

Multipart form with two fields:

- `file`: one PDF (the frontend checks that it is a PDF and at most 20 MB
  before sending; please check again on the server)
- `scope`: `user` or `global`

```json
{ "paper_id": "p1", "status": "checking" }
```

### GET /api/papers/{paper_id}/status

```json
{ "paper_id": "p1", "status": "indexing", "error": null }
```

### POST /api/ask

Request body (JSON):

```json
{ "question": "What method does the paper propose?" }
```

or, to search only some papers (used by "Ask about these two papers" on the
Compare page):

```json
{ "question": "Which datasets do they use?", "paper_ids": ["p1", "p2"] }
```

- Without `paper_ids`, search every ready paper the user can see (their own
  and the global papers).
- With `paper_ids`, search only those papers. The frontend currently always
  sends two IDs here.

Response:

```json
{
  "answer": "The paper proposes ... [1]",
  "enough_evidence": true,
  "citations": [{ "number": 1, "chunk_id": "c-101", "paper_title": "Paper title", "page": 2, "label": "Section 1" }],
  "steps": [
    { "name": "Searched the papers", "detail": "20 passages found" },
    { "name": "Ranked the passages", "detail": "Kept the best 3" },
    { "name": "Wrote the answer", "detail": "Using only those 3 passages" }
  ]
}
```

- `answer` is rendered as Markdown. Raw HTML in it is not rendered, and
  Markdown images are dropped. Markers like `[1]` in the text become
  clickable citation squares when a citation with that number exists.
- When `enough_evidence` is `false`, the frontend shows "The papers do not
  contain enough evidence for this." above the answer. `answer` may be an
  empty string in that case.
- `steps` is what actually happened for this question, in order. The
  frontend shows it next to the answer once the response arrives. It never
  shows steps while waiting, so please report real work here, not a fixed
  list. `name` is required; `detail` is optional (use `null` or leave it
  out). An empty list or a missing `steps` is allowed.

### GET /api/sources/{chunk_id}

```json
{
  "chunk_id": "c-101",
  "paper_title": "Paper title",
  "page": 2,
  "section": "1 Introduction",
  "type": "text",
  "label": "Section 1",
  "caption": null,
  "content": "Original text from the paper...",
  "image_url": null
}
```

- `content` is shown as plain text (line breaks are kept).
- `image_url` is used for figures; use `null` when there is no image. It must
  be an `http(s)` URL or a path on this site such as `/api/figures/abc.png`.
  A plain `<img>` request cannot send the `X-User-Id` header, so figure image
  URLs must work without it.

### POST /api/compare

Compares two papers. The request always has exactly two different
`paper_ids`: Paper A first, then Paper B. The frontend only offers papers
whose status is `ready`, from both the user's papers and the global papers.

Request body (JSON):

```json
{ "paper_ids": ["p1", "p2"] }
```

Response:

```json
{
  "papers": [{ "paper_id": "p1", "title": "Paper one" }, { "paper_id": "p2", "title": "Paper two" }],
  "rows": [
    {
      "aspect": "Objective",
      "cells": [
        { "paper_id": "p1", "text": "...", "citations": [{ "number": 1, "chunk_id": "c-1", "paper_title": "Paper one", "page": 1, "label": "Abstract" }] },
        { "paper_id": "p2", "text": "...", "citations": [] }
      ]
    }
  ],
  "similarities": [{ "text": "...", "citations": [] }],
  "differences": [{ "text": "...", "citations": [] }],
  "tradeoffs": [{ "text": "...", "citations": [] }]
}
```

- `papers` gives the two table columns, in the same order as `paper_ids`.
- `rows` should contain these aspects, in this order: Objective, Method,
  Architecture, Datasets, Metrics, Results, Limitations.
- Each row has one cell per paper, matched by `paper_id`. A missing cell is
  shown as "Not reported."
- Number citations across the whole response, so `[3]` means the same
  source in the table and in the lists below it.
- Empty `similarities`, `differences` or `tradeoffs` lists are shown as
  "None found."
- Every cell and every similarity, difference and trade-off should carry
  at least one citation; the UI shows them as numbered squares.
- If the request is invalid (not exactly two different papers, or a paper
  that is not ready), return a 4xx error with `detail`.

### POST /api/synthesis

Reads across all ready papers the user can search (their own and global).

Request body (JSON): `{}`

Response:

```json
{
  "summary": "The papers share ... [1] ... [2].",
  "citations": [{ "number": 1, "chunk_id": "c-1", "paper_title": "Paper one", "page": 6, "label": "Table 3" }],
  "gaps": [
    {
      "idea": "Test whether ...",
      "reason": "Retrieval is measured only by recall [1] ...",
      "citations": [{ "number": 1, "chunk_id": "c-1", "paper_title": "Paper one", "page": 6, "label": "Table 3" }]
    }
  ]
}
```

- `summary` is rendered as Markdown (same rules as `answer`).
- `reason` is the evidence behind the idea, shown as plain text.
- Number citations across the whole response, as for compare.
- The research gaps are labelled in the UI as "AI-generated suggestions, not
  findings from the papers."
- If there are no ready papers, return `summary: ""` and `gaps: []`; the
  frontend shows "There are no ready papers to summarise yet."
