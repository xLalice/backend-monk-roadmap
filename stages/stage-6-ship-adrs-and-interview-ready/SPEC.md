# Stage 6 (Month 12): Cloud Ship, 3 ADRs & Mid-Level Career Launch

- **App Repo:** Finalize & Deploy `BeaconCRM` (NestJS/Kysely + React + Go Sidecar + Postgres 18 RLS)
- **Goal:** Package 11 months of compounding work into an undeniable Mid-Level promotion case and external interview portfolio—zero last-minute cramming.

## Final Polish Checklist
- [ ] **Live Cloud Deployment:** Deploy your containerized API, React Console, Go Ingest Sidecar, and managed Postgres (with `app_user` RLS enforced!) to **Azure Container Apps** (or Railway/Fly.io) with `/health` checks.
- [ ] **Publish 3 Crisp 1-Page ADRs (`docs/adr/`):**
  1. `ADR-001`: Dual-Role PostgreSQL 18 `FORCE RLS` & Single-Writer `core` Boundary
  2. `ADR-002`: Postgres `SKIP LOCKED` Transactional Outbox vs External Redis Broker
  3. `ADR-003`: `Shadow -> Suggest -> Apply` AI Confidence Gates & Go Ingestion Sidecar Benchmarks
- [ ] **System Design Storytelling:** Practice walking through `BeaconCRM`'s architecture on a blank Excalidraw canvas in 25 minutes (multi-tenancy, idempotency, worker retries, AI guardrails, scaling bottlenecks).
- [ ] **Calm Interview Readiness:** Review your weekly Friday 20-minute practical DSA notes (HashMaps, Trees/Graphs, Queues, Sliding Window) + quantify your 4 Monday-to-Friday Work Wins on a 1-page engineering resume.
