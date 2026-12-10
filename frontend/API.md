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

### POST /api/ask/stream

The chat uses this endpoint. It answers like `POST /api/ask`, but reports
what the backend is doing while it works, as server-sent events.

Request body (JSON):

```json
{
  "question": "What datasets does it use?",
  "paper_ids": ["p1"],
  "history": [{ "question": "What method does the hybrid retrieval paper propose?", "answer": "The paper proposes ... [1]" }]
}
```

- `paper_ids` is optional; same meaning as for `POST /api/ask` below. The
  chat sends it when the user limits a question with the "Papers" button
  (one or more IDs), and Compare sends the two compared papers.
- `history` is optional: the last finished questions and answers of the same
  chat, oldest first, at most 3. Use it for follow-ups such as "What about its
  limitations?". Answers in `history` still contain `[n]` markers from their
  own response; those numbers do not carry over to the new answer.

Response: `Content-Type: text/event-stream`. Each event is one `data:` line
with JSON, followed by a blank line:

```
data: {"type":"step","step":"searching","detail":"20 passages found"}

data: {"type":"step","step":"comparing","detail":"Kept the best 3"}

data: {"type":"done","result":{ ...same JSON as the POST /api/ask response... }}
```

or, if something goes wrong after the stream has started:

```
data: {"type":"error","detail":"message shown to the user"}
```

- `step` is one of `thinking`, `searching`, `notes`, `comparing`, `writing`,
  `checking`. The UI shows them as "Thinking", "Searching the papers",
  "Reading related notes", "Comparing passages", "Analyzing and writing the
  answer" and "Checking citations", with the seconds passed. Send a step only
  when that work really starts; the UI never moves through steps on its own.
  Until the first event it shows "Thinking". `detail` is optional (`null` or
  left out) and appears in the "Answered in 8s" details.
- Send exactly one `done` or `error` event, then close the stream. A stream
  that ends without either is shown as an error.
- Errors before the stream starts (bad request, unknown paper) should be a
  normal 4xx/5xx JSON response with `detail`, as everywhere else.
- The user can press Stop; the browser then closes the connection. Please
  stop working on that question when the client disconnects.
- Lines starting with `:` (comments, e.g. keep-alives) are ignored. Turn off
  response buffering in any proxy, or the steps arrive all at once.
- If this endpoint does not exist (404), the frontend falls back to
  `POST /api/ask` with the same body and shows only "Thinking" while waiting.

### POST /api/ask

Request body (JSON):

```json
{ "question": "What method does the paper propose?" }
```

or, to search only some papers:

```json
{ "question": "Which datasets do they use?", "paper_ids": ["p1", "p2"] }
```

- Without `paper_ids`, search every ready paper the user can see (their own
  and the global papers).
- With `paper_ids`, search only those papers (one or more IDs).
- The frontend only calls this as a fallback for `POST /api/ask/stream`, and
  then also sends `history` (see above). It may be ignored here.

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
  frontend shows it in the "Answered in 8s" details only when no step events
  were received (the fallback), so please report real work here, not a fixed
  list. `name` is required; `detail` is optional (use `null` or leave it
  out). An empty list or a missing `steps` is allowed.
- A citation whose `label` starts with "Figure" is treated as a figure: the
  frontend loads its source and shows `image_url` with `caption` under the
  answer.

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
