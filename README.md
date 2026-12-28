# The AI-Era Backend & T-Shaped Engineer Roadmap (v2: *Manual Spine, AI Velocity*)

> **Profile:** Junior Web & App Developer (7 Months YOE) → **Mid-Level Backend & Product Systems Engineer (18–20 Months YOE)**  
> **Core Work Stack (Months 1–8):** TypeScript · NestJS · Kysely · PostgreSQL 18 (`FORCE RLS`) · React ↔ API Seam · Docker/Azure · Production AI & OAuth 2.1 MCP  
> **Systems Contrast Sidecar (Months 9–11):** Go (`net/http`, Goroutines/Channels, `pgxpool`/`sqlc`)  
> **Interactive Command Center (`SPINEFORGE v3`):** Open [`index.html`](./index.html) locally or on live static deployments to play the **AI PR Diff Saboteur Arena (18 PRs)**, clear **6 Multi-Phase `SEV-1` Boss Raids**, draft **Monk Sprint Modifier Contracts**, balance your **30/70 Equilibrium Reactor**, and auto-export your **Mid-Level Promotion Brag-Doc (`.md`)**.

---

## 1. Philosophy: **"Manual Spine (30%), AI Velocity (70%)"**

Going **100% Vibe-Coder** leaves you helpless when queries stall, webhooks race, or RLS leaks data.  
Going **100% Zero-AI Purist** wastes months hand-typing boilerplate routers and reading 3,000 pages of textbooks while coworkers ship past you.

This roadmap trains the **2026+ High-Leverage Middle Ground**:

| Write & Verify 100% By Hand (**The 30% Manual Spine**) | Accelerate With AI (**The 70% Shipping Flesh**) |
| :--- | :--- |
| **1. Schema, Constraints & State Rules:** Design tables, unique constraints, and legal state transitions *on paper/migrations* before prompting. | Scaffolding NestJS modules, controllers, repetitive CRUD endpoints, and config files. |
| **2. Queries, Transactions & RLS:** Write complex Kysely/SQL joins, `Trx` boundaries, `FORCE RLS` policies, and read `EXPLAIN (ANALYZE, BUFFERS)`. | Generating seed scripts, fixture factories, repetitive React tables/forms, and Dockerfile templates. |
| **3. The "20-Minute First-Pass Debug":** Trace stack traces, logs, and `psql` rows yourself for 20 minutes *before* pasting an error into AI. | Explaining unfamiliar third-party APIs or summarizing legacy modules once you have a hypothesis. |
| **4. Spec + Failing Test + Diff Audit:** Write a crisp 15-line spec + key integration test first, then audit every AI diff with [`docs/ai-diff-audit-checklist.md`](./docs/ai-diff-audit-checklist.md). | Filling in repetitive implementation plumbing once the spec and acceptance test are locked. |

### Burnout-Proof Weekly Rhythm (7–10 Hours / Week)
- **3× Weekday Mornings (45 mins *before* work):** Bite-sized interactive lab (15–30m) + 1 manual work-repo trace or SQL/test drill.
- **1× Friday Morning (20–30 mins):** 1 practical data-structure problem (HashMaps/Sets, Trees/Graphs, Queues, Sliding Window—no obscure DP trivia).
- **1× Weekend Build Block (3.5 hours):** Extend **one evolving flagship app (`BeaconCRM`)** stage by stage—zero repetitive repo-setup churn!

---

## 2. Smooth 6-Stage Progression (1 Evolving Codebase + 1 Go Sidecar)

Instead of 6 disconnected toy projects and 3,300 pages of dense textbooks, every stage layers **one production capability** onto the same working **NestJS + Kysely + Postgres + React** app, using **short interactive playgrounds & visual guides (1–3 hours max before building)**.

```mermaid
flowchart LR
    S1["Stage 1 (Mo 1–2)\nWork-Stack Core,\nSQL & React↔API Seam"]
    S2["Stage 2 (Mo 3–4)\nFORCE RLS, State\nCascades & DB Tests"]
    S3["Stage 3 (Mo 5–6)\nSKIP LOCKED Workers,\nWebhooks & Docker/CI"]
    S4["Stage 4 (Mo 7–8)\nShadow/Suggest/Apply\nAI & OAuth 2.1 MCP"]
    S5["Stage 5 (Mo 9–11)\nGo High-Concurrency\nIngest Sidecar"]
    S6["Stage 6 (Mo 12)\nCloud Ship, 3 ADRs\n& Mid-Level Launch"]

    S1 --> S2 --> S3 --> S4 --> S5 --> S6
```

---

## Stage 1 (Months 1–2): Work-Stack Core, SQL & The React ↔ API Seam
*Goal: Immediate Monday-to-Friday velocity in your exact work stack—clean schemas, Kysely `Trx` writes, cursor pagination, error contracts, and bulletproof frontend-to-API wiring.*

- **Digestible Interactive & Visual Resources (No 500-Page Books):**
  - **Interactive SQL:** [SQLBolt](https://sqlbolt.com/) *(quick warm-up)* → [PostgreSQL Exercises (`pgexercises.com`)](https://pgexercises.com/) *(Joins, Aggregates, Subqueries)*.
  - **Visual Indexing Guide:** [Use The Index, Luke! (Ch. 1–3 & Keyset Pagination)](https://use-the-index-luke.com/) + [PlanetScale Visual Guide to B-Tree Indexes](https://planetscale.com/blog/btrees-and-database-indexes).
  - **TypeScript & Kysely:** [Total TypeScript — Free Essentials/Generics Tutorials](https://www.totaltypescript.com/tutorials) + [Kysely Official Recipes (`Transactions`, `CTEs`, `ExpressionBuilder`)](https://kysely.dev/).
  - **HTTP & API Contracts:** [MDN HTTP Overview & Status Codes](https://developer.mozilla.org/en-US/docs/Web/HTTP) + [RFC 9457 Problem Details Summary](https://www.rfc-editor.org/rfc/rfc9457) *(read §3 JSON shape only—10 mins)*.
- **Work-Repo Trace Drill (20 Mins, No AI):**
  - Trace 1 write endpoint in your work monorepo from React form submit → HTTP payload → explicit DTO parser → Kysely `Trx` write → UI cache invalidation.
- **Build Stage 1 of `BeaconCRM`:** 👉 [`stages/stage-1-work-stack-core/SPEC.md`](./stages/stage-1-work-stack-core/SPEC.md)
- **Monday-to-Friday Career Win:** Fix 1 slow query or missing index at work and paste before/after `EXPLAIN (ANALYZE, BUFFERS)` ms in your PR.

---

## Stage 2 (Months 3–4): Multi-Department `FORCE RLS`, State Cascades & Real-DB Tests
*Goal: Master the two backend areas where AI hallucinates subtle security/data bugs most often: PostgreSQL Row-Level Security and concurrent multi-table state transitions.*

- **Digestible Interactive & Visual Resources:**
  - **Browser Postgres Labs:** [Crunchy Data Interactive Postgres Tutorials](https://www.crunchydata.com/developers/tutorials) *(Transactions, Locks, Indexing, and Row-Level Security right in your browser)*.
  - **Focused Postgres Docs (15 Pages Total):** [Row Security Policies (`ENABLE` vs `FORCE RLS`)](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) & [`EXPLAIN` Basics](https://www.postgresql.org/docs/current/using-explain.html).
  - **Visual Concurrency:** [ByteByteGo / Visual Guide to Database Locks & Lost Updates](https://blog.bytebytego.com/) *(Optimistic locking vs `SELECT ... FOR UPDATE`)*.
  - **Friday 20-Min Practical DSA Begins:** 1 Easy/Medium HashMap, Set, or Two-Pointer problem/week on [NeetCode](https://neetcode.io/) (think: contact email deduplication & fast in-memory lookups).
- **Work-Repo Trace Drills (No AI):**
  1. Run the same query in local `psql` under the **migration owner role** vs the **runtime `app_user` role** and watch how `FORCE RLS` + `SECURITY DEFINER` views behave.
  2. Diagram 1 multi-table state-machine cascade (separating **refusal guards**, **single-transaction writes**, and **post-commit jobs**).
- **Extend `BeaconCRM` (Stage 2):** 👉 [`stages/stage-2-rls-and-state-cascades/SPEC.md`](./stages/stage-2-rls-and-state-cascades/SPEC.md)
- **Monday-to-Friday Career Win:** Write or tighten a real-DB `scoping.int.test.ts` permission test (or catch an RLS/transaction edge case in PR review) at work.

---

## Stage 3 (Months 5–6): Durable Workers, Webhooks & Painless Docker/CI
*Goal: Own everything outside the request-response cycle—Postgres-backed job queues, webhook verification, OAuth token refresh races, and surgical Docker/Azure container skills.*

- **Digestible Visual Essays & Guides:**
  - **2 Short Classic Essays (Brandur Leach — 25 mins total):**
    - *[Transactionally Staged Job Drains in Postgres](https://brandur.org/job-drain)* (Outbox + `FOR UPDATE SKIP LOCKED`)
    - *[Implementing Stripe-like Idempotency Keys in Postgres](https://brandur.org/idempotency-keys)*
  - **Painless Containers:** [Official Docker Multi-Stage Build Guide](https://docs.docker.com/build/building/multi-stage/) + [Azure Container Apps Overview](https://learn.microsoft.com/en-us/azure/container-apps/overview) *(stateless API replicas vs 1-replica stateful workers + Postgres connection pool math)*.
  - **1 Short Book for the Year (~25 pages/week):** *A Philosophy of Software Design* — John Ousterhout *(short, punchy chapters on deep modules & reducing complexity)*.
  - **Friday 20-Min Practical DSA:** 1 Queue / Sliding Window / Stack problem/week (rate limiters, retry windows).
- **Work-Repo Trace Drill (No AI):**
  - Trace 1 scheduled background sync loop: how it claims rows, saves cursor checkpoints, refreshes an external OAuth token once per process without stampeding, and redacts secrets in logs.
- **Extend `BeaconCRM` (Stage 3):** 👉 [`stages/stage-3-workers-webhooks-and-docker/SPEC.md`](./stages/stage-3-workers-webhooks-and-docker/SPEC.md)
- **Monday-to-Friday Career Win:** Own and fix 1 flaky worker sync, webhook retry bug, or CI/container hiccup end-to-end at work.

---

## Stage 4 (Months 7–8): `Shadow / Suggest / Apply` AI Pipelines & OAuth 2.1 MCP
*Goal: Turn AI into your backend specialty—building deterministic guardrails, cost/audit ledgers, regression evals, PII masks, and OAuth 2.1 Remote MCP servers.*

- **Digestible Official Guides & Specs:**
  - **Anthropic Engineering Essay (20 mins):** *[Building Effective Agents](https://www.anthropic.com/research/building-effective-agents)* (composable workflows & structured outputs over brittle autonomous loops).
  - **Structured Outputs & Batching:** [Anthropic API Docs — Tool Use, JSON Schema & Prompt Caching](https://docs.anthropic.com/).
  - **MCP + OAuth 2.1:** [Model Context Protocol Spec (`modelcontextprotocol.io`)](https://modelcontextprotocol.io/specification) *(Streamable HTTP transport + OAuth 2.1 Protected Resource / PKCE authorization)* + [OAuth 2.1 Summary (`oauth.net/2.1`)](https://oauth.net/2.1/).
  - **Friday 20-Min Practical DSA:** 1 Tree / Graph BFS-DFS problem/week (org hierarchies, email conversation thread splitting/merging).
- **Work-Repo Trace Drill (No AI):**
  - Trace how an inbound message stages an `ai.runs` row, masks PII, enforces `off | shadow | suggest | apply` rules so human edits always win, and scopes MCP tools under user RLS.
- **Extend `BeaconCRM` (Stage 4):** 👉 [`stages/stage-4-ai-pipelines-and-mcp/SPEC.md`](./stages/stage-4-ai-pipelines-and-mcp/SPEC.md)
- **Monday-to-Friday Career Win:** Ship an AI workflow safeguard, prompt eval test, cost/latency improvement, or MCP boundary check at work.

---

## Stage 5 (Months 9–11): Go High-Concurrency Sidecar Service
*Goal: Broaden beyond JavaScript's single-threaded mental model by adding **one** fast, compiled Go webhook/ingestion sidecar to `BeaconCRM`—no 900-page textbook grind.*

- **Digestible Hands-On Go Resources:**
  - **Interactive Syntax Sprint (2–3 hrs):** [Go by Example (`gobyexample.com`)](https://gobyexample.com/) *(Structs, Slices, Pointers, Interfaces, Errors, Goroutines, Channels, `select`, `WaitGroups`, Mutexes)*.
  - **5 Targeted TDD Chapters (Free):** *[Learn Go with Tests](https://quii.gitbook.io/learn-go-with-tests)* — Chris James *(Read/code only: Structs/Interfaces, Concurrency, Select, Context, and HTTP Server)*.
  - **Raw SQL in Go:** [`jackc/pgxpool`](https://github.com/jackc/pgx) + [`sqlc`](https://sqlc.dev/) Quickstart *(feels just like Kysely for Go!)*.
- **Extend `BeaconCRM` (Stage 5):** 👉 [`stages/stage-5-go-concurrency-sidecar/SPEC.md`](./stages/stage-5-go-concurrency-sidecar/SPEC.md)
- **Monday-to-Friday Career Win:** Bring explicit timeouts, bounded concurrency, and backpressure awareness back to your TypeScript services (preventing unbounded `Promise.all` spikes).

---

## Stage 6 (Month 12): Cloud Ship, 3 ADRs & Mid-Level Career Launch
*Goal: Deploy your unified `BeaconCRM` platform live, write 3 short Architecture Decision Records, and step into promotion/Mid-Level interviews with real production scars.*

- **Final Execution Guide:** 👉 [`stages/stage-6-ship-adrs-and-interview-ready/SPEC.md`](./stages/stage-6-ship-adrs-and-interview-ready/SPEC.md)
- **System Design Storytelling:** [System Design Primer](https://github.com/donnemartin/system-design-primer) — practice whiteboarding multi-tenant CRMs, webhook queues, RLS, and AI triage pipelines using the system you actually built and deployed.

---

## 3. Repository Layout

```text
backend-monk-roadmap/
├── index.html                                              # SPINEFORGE v3 Flight-Deck Roguelike & Playbook
├── styles/spineforge.css                                   # OKLCH Obsidian Flight-Manual & Studio Light UI
├── scripts/
│   ├── scenarios.js                                        # 6 Stages, 18 Saboteur PR Diffs, 6 Boss Raids, 8 Sprint Cards
│   ├── engine.js                                           # Deterministic 30/70 Reactor, XP/Ranks & Brag-Doc Generator
│   ├── audio.js                                            # Procedural Web Audio Tactical Synthesizer
│   └── ui.js                                               # Interactive Cockpit, Topology Map & Spec Drawer
├── tests/spineforge.test.js                                # Automated Node Unit + E2E UI Verification Suite
├── README.md                                               # Complete Roadmap (Manual Spine, AI Velocity)
├── docs/
│   ├── ai-diff-audit-checklist.md                          # Daily 5-point gate for reviewing AI-generated PRs
│   └── adr/
│       └── 000-template.md                                 # 1-page Architecture Decision Record template
└── stages/
    ├── stage-1-work-stack-core/SPEC.md                     # Mo 1–2:  NestJS, Kysely Trx, SQL Indexes & React Seam
    ├── stage-2-rls-and-state-cascades/SPEC.md              # Mo 3–4:  Postgres 18 FORCE RLS, Cascades & DB Tests
    ├── stage-3-workers-webhooks-and-docker/SPEC.md         # Mo 5–6:  SKIP LOCKED Outbox, Webhooks, Docker & CI
    ├── stage-4-ai-pipelines-and-mcp/SPEC.md                # Mo 7–8:  Shadow/Suggest/Apply AI & OAuth 2.1 MCP
    ├── stage-5-go-concurrency-sidecar/SPEC.md              # Mo 9–11: Go stdlib net/http + pgxpool Ingest Sidecar
    └── stage-6-ship-adrs-and-interview-ready/SPEC.md       # Mo 12:   Cloud Ship, 3 ADRs & Mid-Level Interviews
```
