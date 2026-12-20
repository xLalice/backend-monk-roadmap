# The Monk-Mode Backend & T-Shaped Engineer Roadmap

> **Profile:** Junior Web & App Developer (7 Months YOE) → **Mid-Level Backend & API Systems Engineer (18–20 Months YOE)**  
> **Primary Stack (60%):** TypeScript · Node.js Internals · NestJS · PostgreSQL 18 (RLS & Query Tuning) · Kysely · Docker/Azure · Production AI & Remote MCP (OAuth 2.1)  
> **Contrast Systems Stack (40%):** Go (`net/http`, Goroutines/Channels, `pgx`/`sqlc`) · Distributed Worker Reliability · System Design  
> **Interactive Command Center:** Open [`index.html`](./index.html) locally (or via GitHub Pages) to track weekly progress, run Monk-Mode timers, and update your 4-pillar skill ratings.

---

## 1. The Anti-Atrophy Protocol ("Strict Monk Mode")

Shipping daily with AI coding agents builds product velocity, **but if the model reads the codebase, designs the schema, writes the query, and debugs the stack trace, the model gets senior-level reps while your own instincts atrophy.**

During all **7–10 weekly study hours** in this repository, enforce these non-negotiable rules:

1. **Zero AI Codegen or Chat Debugging:** Disable Copilot, inline ghost text, and AI chat completely.
2. **Primary Sources First:** Debug using stack traces, `node --inspect`, `psql`, `EXPLAIN (ANALYZE, BUFFERS)`, Vitest integration tests, and official documentation (Node.js, PostgreSQL 18, Kysely, MDN, IETF RFCs, `pkg.go.dev`).
3. **Weekly Rhythm (7–10 Hours/Week — Burnout-Proof):**
   - **4× Weekday Mornings (45–60 mins *before* work):** Read primary chapters/docs, trace one **Work-Repo Dissection Drill** by hand (without asking AI), or write unit/SQL exercises while your mind is sharpest.
   - **1× Weekend Deep Block (3.5–4 hours):** Build your current **Surgical Mini-System** from an empty directory with zero tutorial copy-pasting.
4. **Write Before You Code:** Every mini-system in [`projects/`](./projects/) starts with a short schema/contract note or Architecture Decision Record (ADR) in [`docs/adr/`](./docs/adr/000-template.md).

---

## 2. Architecture of the 48-Week Progression

```mermaid
flowchart LR
    P1["Phase 1 (Wks 1–12)\nNode Runtime, HTTP RFCs,\nPostgres 18 Internals & RLS"]
    P2["Phase 2 (Wks 13–24)\nDurable Postgres Workers,\nWebhooks, Docker & Azure"]
    P3["Phase 3 (Wks 25–34)\nProduction AI Pipelines\n& Remote MCP (OAuth 2.1)"]
    P4["Phase 4 (Wks 35–48)\nGo Concurrency, Flagship\nMulti-Tenant Capstone & Interviews"]

    P1 --> P2 --> P3 --> P4
```

| Pillar | Starting Baseline | 12-Month Target | Proof of Mastery |
| :--- | :---: | :---: | :--- |
| **1. PostgreSQL 18, Raw SQL & RLS** | `2.5 / 5` | `4.5 / 5` | Design multi-schema `FORCE ROW LEVEL SECURITY`, tune queries with `EXPLAIN (ANALYZE, BUFFERS)`, prevent race conditions with locks & `Trx` boundaries |
| **2. HTTP, API Contracts & Distributed Workflows** | `2.5 / 5` | `4.5 / 5` | RFC 9457 error contracts, idempotency keys, cursor pagination, webhook HMAC & replay safety, state-machine cascades |
| **3. Async Runtime & Systems Concurrency (Node + Go)** | `2.5 / 5` | `4.5 / 5` | Node Event Loop/Streams/backpressure + Go goroutines, channels, `context` cancellation, and `go test -race` |
| **4. Testing, App Infra (Docker/Azure) & Production AI/MCP** | `2.5 / 5` | `4.5 / 5` | Real-DB integration harnesses, multi-stage Docker + CI gates, OpenTelemetry, `shadow/suggest/apply` AI guardrails, OAuth 2.1 MCP server |

---

## Phase 1 (Weeks 1–12): Runtime, Protocol & Relational Truth
*Objective: Eliminate blank-page anxiety, ORM/query-builder blind spots, and SQL/RLS confusion. Master the exact primitives sitting underneath NestJS, Kysely, and PostgreSQL 18.*

### Part 1A (Weeks 1–6) — Node.js Runtime Internals, TypeScript Parsing & HTTP Semantics
- **Primary Reading & Docs:**
  - **Book:** *Node.js Design Patterns (4th Edition)* — Mario Casciaro & Luciano Mammino *(Focus: Event Loop phases, Callbacks -> Promises -> Async/Await pitfalls, Streams, and Backpressure)*.
  - **Official Docs:** [Node.js Event Loop, Timers & `process.nextTick()`](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick) & [Backpressuring in Streams](https://nodejs.org/en/learn/modules/backpressuring-in-streams).
  - **HTTP Specifications:** [MDN HTTP Guides](https://developer.mozilla.org/en-US/docs/Web/HTTP) + [RFC 9110 (HTTP Semantics — Methods, Status Codes, Caching)](https://www.rfc-editor.org/rfc/rfc9110) + [RFC 9457 (Problem Details for HTTP APIs)](https://www.rfc-editor.org/rfc/rfc9457).
  - **TypeScript Without Magic:** [Total TypeScript — Free Tutorials](https://www.totaltypescript.com/tutorials) *(Type narrowing, generics, discriminated unions, writing explicit `Record<string, unknown>` runtime parsers without `class-validator` decorator magic)*.
- **Video Deep Dives:**
  - **Hussein Nasser (YouTube):** *HTTP/1.1 vs HTTP/2, TCP Connection Pooling, TLS Handshakes, Reverse Proxies, and CORS Internals*.
- **No-AI Work-Repo Dissection Drills:**
  1. **Bootstrap & Request Lifecycle Trace:** Open an API app entry point (`configure-app.ts` -> auth middleware/guard -> controller -> explicit DTO parser) and trace every function call by hand in a notebook. Identify why `127.0.0.1` vs `localhost` (`::1`) changes IPv4/IPv6 socket binding in Node.
  2. **Auth Seam Dissection:** Trace how a single bearer token is verified across local dev mode vs production OIDC/Entra mode, and how app-level access differs from database row-level scoping.
- **Surgical Mini-System 01:** 👉 [`projects/01-raw-http-idempotent-api/SPEC.md`](./projects/01-raw-http-idempotent-api/SPEC.md)
  - Build a zero-framework `node:http` REST service with explicit runtime payload parsers, RFC 9457 errors, streaming CSV ingestion handling backpressure (`100k+` rows under 80 MB RAM), token-bucket rate limiting, and Postgres-persisted `Idempotency-Key` middleware.

### Part 1B (Weeks 7–12) — PostgreSQL 18 Internals, Kysely Transactions & Row-Level Security
- **Primary Reading & Interactive Practice:**
  - **Book (Free PDF):** *[PostgreSQL Internals](https://postgrespro.com/community/books/internals)* — Egor Rogov *(Focus: Heap pages/tuples, MVCC snapshots, WAL, Buffer Cache, Locks, and B-Tree/GIN Index scans)*.
  - **Interactive SQL Tuning:** [Use The Index, Luke!](https://use-the-index-luke.com/) + [PostgreSQL Exercises (`pgexercises.com`)](https://pgexercises.com/).
  - **Official PostgreSQL 18 Docs:** [Chapter 5.9 — Row Security Policies (`ENABLE` vs `FORCE ROW LEVEL SECURITY`)](https://www.postgresql.org/docs/current/ddl-rowsecurity.html), [`SECURITY DEFINER` vs `security_invoker` Views](https://www.postgresql.org/docs/current/sql-createfunction.html), and [Chapter 14 — Using `EXPLAIN (ANALYZE, BUFFERS)`](https://www.postgresql.org/docs/current/using-explain.html).
  - **Kysely Mastery:** Read [Kysely Official Docs & Recipes](https://kysely.dev/) — typed `Transaction<DB>` propagation, CTEs (`with`), `eb` expression builder, and deterministic migration scripts.
- **No-AI Work-Repo Dissection Drills:**
  1. **The Dual-Role RLS Trap:** Open `psql` locally against your dev database. Compare `EXPLAIN (ANALYZE, BUFFERS)` and visible rows when running the exact same `SELECT` as the **owner role** (bypasses RLS silently!) vs the **application role** (`FORCE ROW LEVEL SECURITY` active + `set_config` session claims). Inspect how a `SECURITY DEFINER` function interacts with a view marked `security_invoker = true`.
  2. **Transactional State-Machine Cascade:** Pick one multi-table state transition (e.g., deal stage move or agreement signature) and diagram every table written inside a single Kysely `Trx`, separating **refusals** (409/422 guards), **compositions**, and **cascades**.
- **Surgical Mini-System 02:** 👉 [`projects/02-postgres-rls-state-ledger/SPEC.md`](./projects/02-postgres-rls-state-ledger/SPEC.md)
  - Build a multi-department B2B deal & requisition state-machine library in TypeScript + **Kysely + PostgreSQL 18** enforcing `FORCE ROW LEVEL SECURITY`, dual DB roles (`app_user` vs `migration_owner`), `Trx`-first repositories (no bloated service classes), optimistic/row locking against concurrent stage transitions, and a **Vitest integration suite** proving zero cross-department data leaks.

---

## Phase 2 (Weeks 13–24): Durable Workers, External Syncs & App Engineer's Infra
*Objective: Own everything that happens asynchronously outside the HTTP request-response cycle—background workers, webhook syncs, Docker containers, CI gates, and Azure observability.*

### Part 2A (Weeks 13–18) — Durable Queues, Idempotent Webhooks & 3rd-Party Sync Engines
- **Primary Reading & Essays:**
  - **Book:** *Designing Data-Intensive Applications* — Martin Kleppmann *(Read Chapters 1–4 on Data Models/Storage, Chapter 7 on Transactions & Write Skew/Lost Updates, and Chapter 11 on Stream/Event Processing)*.
  - **Essential Engineering Essays (Brandur Leach):**
    - *[Implementing Stripe-like Idempotency Keys in Postgres](https://brandur.org/idempotency-keys)*
    - *[Transactionally Staged Job Drains in Postgres](https://brandur.org/job-drain)* (The transactional outbox pattern + `FOR UPDATE SKIP LOCKED`).
  - **Auth & Integration Specs:** [OAuth 2.1 Consolidated Draft (`oauth.net/2.1`)](https://oauth.net/2.1/) (Authorization Code + PKCE, refresh token rotation, single-process token caching with mutexes so concurrent worker loops don't stampede OAuth refresh endpoints).
- **No-AI Work-Repo Dissection Drills:**
  1. **Worker Loop Anatomy:** Trace one background loop from wake-up tick -> claiming pending rows safely -> calling an external API (Graph / HubSpot / Zoho) with timeouts -> recording cursor checkpoints -> handling partial failures without corrupting core records.
  2. **Token Stampede Prevention:** Inspect how an external OAuth refresh token is cached in-memory per process so 10 concurrent sync jobs reuse one access token refresh promise instead of racing.
- **Surgical Mini-System 03:** 👉 [`projects/03-durable-worker-webhook-hub/SPEC.md`](./projects/03-durable-worker-webhook-hub/SPEC.md)
  - Build a zero-Redis, **PostgreSQL `FOR UPDATE SKIP LOCKED` job worker & bi-directional webhook sync engine**: HMAC-SHA256 webhook verification, replay window rejection, transactional outbox staging, exponential backoff + dead-letter queue, and cursor-checkpointed delta syncs.

### Part 2B (Weeks 19–24) — Surgical Docker, CI Gates, Azure Containers & Observability
*No Kubernetes YAML bloat—just the exact Linux, container, CI, and telemetry mechanics an API owner needs.*

- **Primary Reading & Labs:**
  - **Linux & Networking Primitives:** [MIT Missing Semester (Processes, Signals, SSH, Networking)](https://missing.csail.mit.edu/) + Julia Evans' zines/articles on *How Containers Work* (namespaces, cgroups, layer caching, `SIGTERM` graceful shutdown in Node).
  - **Docker Without Bloat:** [Official Docker Multi-Stage Build Guide](https://docs.docker.com/build/building/multi-stage/) — build minimal non-root Node 24 pnpm monorepo images (`pnpm deploy --prod`), configure `HEALTHCHECK`, and understand Docker bridge DNS vs WSL2 `127.0.0.1` port publishing.
  - **Azure & Postgres Ops:** [Azure Container Apps Overview](https://learn.microsoft.com/en-us/azure/container-apps/overview) (revisions, secrets, ingress, scaling rules, 1-replica stateful realtime services vs stateless API replicas) + **PgBouncer / Connection Pool Sizing** (`max` pool connections × replicas vs Postgres `max_connections`).
  - **Observability:** [OpenTelemetry Node.js Getting Started](https://opentelemetry.io/docs/languages/js/getting-started/nodejs/) — structured JSON request logging (redacting secrets/tokens), correlation/trace IDs across HTTP -> DB -> Worker jobs, and latency histograms (`p50`, `p95`, `p99`).
- **Deliverable Upgrade (Applied directly to Mini-System 03):**
  - Containerize your API + Worker + Postgres 18 with a multi-stage `Dockerfile` (<150 MB image), add a **GitHub Actions CI pipeline** (typecheck + lint + real Postgres service-container integration tests), wire graceful `SIGTERM` in-flight job draining, and deploy a staging container to Azure Container Apps (or Railway/Fly.io).

---

## Phase 3 (Weeks 25–34): Production AI Backend Engineering & Remote MCP (OAuth 2.1)
*Objective: Master the second half of your T-shape—engineering deterministic, auditable, cost-controlled AI workflows and OAuth 2.1 Model Context Protocol servers inside B2B systems.*

- **Primary Reading & Specifications:**
  - **Book:** *AI Engineering* — Chip Huyen *(Focus: Structured outputs, deterministic guardrails, evaluation pipelines, latency/cost trade-offs, and human-in-the-loop patterns)*.
  - **Anthropic Engineering Guides:**
    - *[Building Effective Agents](https://www.anthropic.com/research/building-effective-agents)* (Prefer simple composable workflows/routing over runaway autonomous loops).
    - *[Anthropic API Docs — Tool Use & Structured Outputs](https://docs.anthropic.com/)* (Strict JSON Schema enforcement, prompt caching, batch processing, and retry classification for `429`/`529` vs permanent schema failures).
  - **Model Context Protocol (MCP) & Auth Spec:**
    - *[MCP Official Specification (`modelcontextprotocol.io`)](https://modelcontextprotocol.io/specification)* — Specifically study **Transports (Streamable HTTP / SSE)** and the **MCP Authorization Specification (OAuth 2.1 Protected Resource Metadata, Dynamic Client Registration / PKCE, scoped tool permissions)**.
- **Core Architectural Patterns to Master:**
  1. **`off -> shadow -> suggest -> apply` Confidence State Machines:** Never let an LLM mutate business tables blindly. Record every execution in an `ai.runs` ledger (`prompt_version`, `input_hash`, `latency_ms`, `tokens_in`, `tokens_out`, `cost_usd`, `structured_output`). In `shadow`, log only; in `suggest`, show UI chips; in `apply`, mutate *only* above a verified confidence threshold and *never* overwrite a human's explicit edit.
  2. **PII Redaction & Boundary Enforcement:** Mask restricted/personal fields before prompt construction, and enforce database RLS on every MCP tool call (an AI client acting on behalf of User X must execute under User X's `app_user` RLS session, never a god-mode service key!).
- **No-AI Work-Repo Dissection Drills:**
  1. **Structured AI Run Audit:** Trace how an inbound email/ticket queues an `ai.runs` record inside the placement transaction, how the worker executes `runStructured` out-of-band, and which safety invariants prevent AI from clobbering human state.
  2. **Remote MCP Door Audit:** Trace the OAuth 2.1 handshake and per-user feature switches on a remote MCP server, verifying how ESLint module boundaries and DB roles restrict what tools the MCP process can touch.
- **Surgical Mini-System 04:** 👉 [`projects/04-ai-triage-and-mcp-server/SPEC.md`](./projects/04-ai-triage-and-mcp-server/SPEC.md)
  - Build a **Shadow/Suggest/Apply Ticket & Inbox Triage Engine** (`ai.runs` ledger, USD cost tracker, PII masker, golden-dataset Vitest eval runner) + a **Remote OAuth 2.1 MCP Server** exposing scoped read/write tools over RLS-protected Postgres rows.

---

## Phase 4 (Weeks 35–48): Go Systems Concurrency, Flagship Capstone & Mid-Level Launch
*Objective: Break out of single-threaded JS mental models by mastering **Go**, synthesize all 4 phases into one undeniable production Capstone, and sharpen DSA/System Design for Mid-Level interviews.*

### Part 4A (Weeks 35–41) — Go Backend & Concurrency Engineering (`net/http`, Goroutines, `pgx`)
- **Primary Books & Interactive Guides:**
  - **Interactive TDD Book (Free):** *[Learn Go with Tests](https://quii.gitbook.io/learn-go-with-tests)* — Chris James *(Work through Structs/Interfaces, Concurrency, `select`, `sync`, `context`, Property-Based Tests, and HTTP Server chapters in strict TDD)*.
  - **Books:** ***Let’s Go*** and ***Let’s Go Further*** — Alex Edwards *(The gold standard for idiomatic, framework-free Go JSON APIs: `net/http` routing, middleware chains, `slog` structured logging, panic recovery, rate limiting, background goroutine pools, graceful shutdown, and SQL migrations)*.
  - **Postgres in Go:** [`jackc/pgx`](https://github.com/jackc/pgx) + [`sqlc`](https://sqlc.dev/) *(Type-safe Go structs generated directly from raw SQL queries—zero ORM magic, matching your Kysely mindset!)*.
- **Surgical Mini-System 05:** 👉 [`projects/05-go-concurrent-sync-gateway/SPEC.md`](./projects/05-go-concurrent-sync-gateway/SPEC.md)
  - Build a high-throughput **Go Webhook Ingestion & Fan-Out Sync Service** (`net/http` + `pgxpool` + bounded worker pool + `context` timeouts + graceful `SIGTERM` drain), verified clean under `go test -race` and benchmarked with `wrk`/`k6`.

### Part 4B (Weeks 42–48) — Flagship Production Capstone, ADRs & Mid-Level Interview Readiness
- **Design & Interview Craft:**
  - **Book:** *A Philosophy of Software Design (2nd Ed.)* — John Ousterhout *(Deep modules vs shallow pass-through classes, defining errors out of existence, strategic vs tactical programming)*.
  - **DSA Maintenance (2–3 problems/week, Monk Mode):** [NeetCode 75](https://neetcode.io/) solved in **TypeScript or Go** *(Focus on HashMaps, Two Pointers, Sliding Window, Trees, Graphs BFS/DFS, Heap/Priority Queue, and Tries—the 80/20 patterns tested in Mid-Level product company interviews)*.
  - **System Design Practice:** [System Design Primer](https://github.com/donnemartin/system-design-primer) — practice whiteboarding multi-tenant B2B SaaS, webhook delivery pipelines, rate limiters, inbox threading, and AI triage architectures you have *actually built*.
- **Flagship Capstone 06:** 👉 [`projects/06-capstone-beacon-os/SPEC.md`](./projects/06-capstone-beacon-os/SPEC.md)
  - **BeaconOS Multi-Tenant Operations & AI Inbox Engine:** A live, containerized dual-service production backend (**NestJS + Kysely + PostgreSQL 18 RLS** core API & OAuth 2.1 MCP server + **Go** high-throughput webhook/sync worker) deployed to Azure Container Apps / VPS with OpenTelemetry traces, automated Vitest + Go race tests, and **3 formal ADRs**.

---

## 3. Repository Layout

```text
backend-monk-roadmap/
├── index.html                                    # Standalone Interactive Progress Workbook & Monk-Mode Timer
├── README.md                                     # Complete 48-Week Roadmap & Anti-Atrophy Playbook
├── docs/
│   └── adr/
│       └── 000-template.md                       # Architecture Decision Record template for every project
└── projects/
    ├── 01-raw-http-idempotent-api/SPEC.md        # Wks 1–6:   Raw node:http, streams, RFC 9457, idempotency
    ├── 02-postgres-rls-state-ledger/SPEC.md      # Wks 7–12:  Postgres 18 FORCE RLS, Kysely Trx, state cascades
    ├── 03-durable-worker-webhook-hub/SPEC.md     # Wks 13–24: SKIP LOCKED queue, webhooks, Docker, CI, OTel
    ├── 04-ai-triage-and-mcp-server/SPEC.md       # Wks 25–34: Shadow/Suggest/Apply AI ledger + OAuth 2.1 MCP
    ├── 05-go-concurrent-sync-gateway/SPEC.md     # Wks 35–41: Go stdlib net/http, pgxpool, worker pools, -race
    └── 06-capstone-beacon-os/SPEC.md             # Wks 42–48: Flagship TS/NestJS + Go + Postgres 18 RLS system
```
