# Jev Routing Architecture

> **STATUS: PARKED — NOT IN ACTIVE USE.**
> Superseded by `agentic_architecture.md` (implicit routing via the Deep
> Agent, no separate Jev decision model). Retained here for history only.
> Do not implement against this file.

Routing layer for the RAG query pipeline. Decides, per user query, whether
to run cheap retrieval, retrieval plus selected tools, or a full LLM
planner — using Jev (TypeSafe's decision model) for the routing call.

Design confirmed against TypeSafe's documented Jev primitives
(Choice / Noul / Score) via web search, not assumed. Not yet implemented;
this file is the plan to build against.

## Why Jev

- **Non-generative.** Jev doesn't produce free text. It returns typed
  decisions (one of N, yes/no, 0-N) with confidence. No parsing, no
  hallucinated output structure to validate.
- **Fast and cheap.** Only input tokens are billed; output is free.
  Per-query routing cost stays flat as tool count grows.
- **Composable in one call.** A single Jev call can return a Choice, a
  Noul, and a Score together — so the routing decision is one API round
  trip, not three.
- **Alternative considered:** letting the main LLM decide its own routing
  inline. Works, but each decision is a full generative call — slower and
  more expensive per query, and the structured-output contract is softer
  (model can emit malformed JSON). Jev's typed primitives remove that
  class of failure.

Jev's three primitives, used below:
- **Choice** — pick 1 of N named options, with a confidence 0-1 per option
- **Noul** — probability (0-1) that a single yes/no proposition is true
- **Score** — a value on an ordered rubric the application defines (e.g. 0-2)

## What we route between

Three components. Every query uses **1** (retrieval). The routing decision
determines whether **2** and/or **3** also participate.

### 1. Retrieval

Hybrid search over the knowledge base: vector similarity (pgvector) +
keyword match + metadata filters (doc_type, language, date). Takes a
query string, returns the top-k matching chunks with their metadata.
Used on every route.

### 2. Tools

A set of discrete capabilities the system can call. Each is independent;
any subset can run in parallel.

- **A. Summarization** — condenses retrieved content when context is too
  long for the main LLM.
- **B. Web search** — fetches current/external information (release notes,
  latest versions, public documentation).
- **C. Question splitter** — breaks a multi-part query into independent
  sub-questions. See note below — this is effectively planner-only.
- **D. MCP** — invokes external MCP-registered tools (code execution,
  system queries, integrations).

### 3. LLM Planner

A generative LLM call that emits a structured plan: ordered steps, each
with a tool, an instruction, and a `depends_on` reference. The executor
runs the plan — parallel where independent, sequential where dependent.
Used for queries that need multiple steps that depend on each other
(e.g. "design a low-latency Java API using the latest tools").

## The routes

The router picks one of three. Routes are mutually exclusive.

- **X** = **1 only.** Retrieval returns chunks, main LLM answers from them.
  Used for simple queries where retrieval alone is enough.
- **Y** = **3.** Query goes to the LLM Planner, which itself decides which
  of 1 and 2 to use, in what order, with what instructions. Used for
  complex, multi-step queries.
- **Z** = **1 + 2 (selected subset).** Retrieval runs. In parallel, some
  subset of A/B/D also runs (C is planner-only — see below). Used for
  moderate queries that need one or two tools but not a full plan.

## Jev #1 — picks route X / Y / Z

### ① State

```
query = "Design a low-latency microservice API in Java
         using the latest tools"
```

### ② Questions

| Primitive | Question | Options |
|---|---|---|
| **Choice** | Which route should this query take? | `X`, `Y`, `Z` |
| **Noul**   | This query needs external tools beyond retrieval. | yes/no |
| **Score**  | How complex is this query? | `0` simple · `1` moderate · `2` complex |

### ③ Probabilities (evaluated in parallel, returned together)

```
route (Choice):
  X  ▓▓                 0.08
  Y  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓    0.74
  Z  ▓▓▓▓               0.18

needsTools (Noul)       ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓    0.86

complexity (Score)      ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓       1.8
```

### ④ Policy in code

```
if route.Y > 0.70 or complexity > 1.5:
    send to Y            # LLM Planner
elif route.X > 0.70 and needsTools < 0.40:
    send to X            # retrieval only
else:
    send to Z            # retrieval + selected tools (Jev #2 picks them)
```

Rationale for the belt-and-suspenders rule:
- Choice is the primary signal. When it's confident (> 0.70) we trust it.
- Score is the ordered tiebreaker. A high complexity value (> 1.5)
  overrides a less confident Choice and pushes to Y, because the cost of
  mis-routing a complex query to X/Z is higher than mis-routing a simple
  query to Y.
- Noul corroborates X. A confident Choice for X plus a low needsTools
  Noul (< 0.40) means retrieval alone is safe.

Thresholds (0.70, 1.5, 0.40) are starting points — tune against a test
set of ~50-100 real queries before trusting the defaults.

Note on Tool C (splitter): if a query needs splitting, it also needs
planned execution for the resulting sub-questions. So C fires on route Y
only, through the planner — never on route Z. Jev #2 does not ask about
C.

## Jev #2 — fires only on route Z, picks tools A / B / D

### ① State

```
query = "What changed in the latest Spring Boot?"
route = Z  (decided by Jev #1)
```

### ② Questions

| Primitive | Question |
|---|---|
| **Noul A** | This query needs summarization. |
| **Noul B** | This query needs web search. |
| **Noul D** | This query needs data or actions from MCP. |

Independent Nouls (not a Choice): tools don't compete for probability
mass — a query can legitimately need two at once.

### ③ Probabilities

```
A  summarization  ▓▓▓▓▓             0.22
B  web search     ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓    0.93
D  MCP            ▓▓▓▓▓▓            0.28
```

### ④ Policy in code

```
tools_to_run = []
if nouls.B > 0.70: tools_to_run.append(B)   # web search
if nouls.A > 0.70: tools_to_run.append(A)   # summarization
if nouls.D > 0.70: tools_to_run.append(D)   # MCP

run_parallel(retrieval_1, *tools_to_run)
# Summarization, if selected, runs AFTER retrieval — it needs its output.
```

Example above → only **B (web search)** fires. Retrieval and web search
run in parallel, both results feed the main LLM.

## Full flow

```
                  ┌───────────────────┐
                  │   User Query      │
                  └─────────┬─────────┘
                            │
                            ▼
              ┌─────────────────────────────┐
              │          Jev #1             │
              │  Choice:  X / Y / Z (conf)  │
              │  Score:   0 / 1 / 2         │
              │  Noul:    needs tools? 0-1  │
              └──────────────┬──────────────┘
                             │
                     combine via policy
                             │
        ┌────────────────────┼────────────────────┐
        │ = X                │ = Z                │ = Y
        ▼                    ▼                    ▼
    ┌───────┐        ┌──────────────┐         ┌───────┐
    │   1   │        │   Jev #2     │         │   3   │
    │ Retr. │        │ Noul A B D   │         │ LLM   │
    │ only  │        └──────┬───────┘         │Planner│
    └───┬───┘   each Noul > 0.70 fires        └───┬───┘
        │                   │                     │
        │                   ▼                     │
        │          ┌──────────────────┐           │
        │          │   1  +  tools    │           │
        │          │  (parallel run)  │           │
        │          └────────┬─────────┘           │
        │                   │                     │
        └───────────────────┴─────────────────────┘
                            │
                            ▼
                  ┌───────────────────┐
                  │     Main LLM      │
                  │   final answer    │
                  └───────────────────┘
```

## Build order

Build this incrementally, not all at once. Each step produces something
runnable before the next starts.

1. **Retrieval (1).** No Jev, no router, no tools. Every query hits
   retrieval and goes straight to the main LLM. Baseline that must work.
2. **Route Z with hardcoded tool selection.** No Jev yet — call every
   tool every time, or pick manually in code. Validates that tool
   plumbing works end to end.
3. **Jev #2.** Replace the hardcoded tool selection with Jev Nouls.
   Tune thresholds against real queries.
4. **Route Y (planner).** Build the LLM Planner and its executor.
   Still no routing — manually pick the route in code.
5. **Jev #1.** Add the X/Y/Z router. All three routes now live.

Do not skip ahead. Each step surfaces failures the next step would
compound.

## Open items

- Jev client: TypeSafe's SDK (Python/TS), via `rag/llm_client.py` behind
  a single `jev()` function — same pattern as embeddings/LLM calls.
- Threshold tuning: needs a test set of ~50-100 real queries labeled
  with the "right" route before the policy numbers are trusted.
- Observability: every Jev call (both #1 and #2) should emit a trace
  entry with query, returned probabilities, and chosen route — feeds
  FR-11 and lets us audit routing decisions after the fact.
