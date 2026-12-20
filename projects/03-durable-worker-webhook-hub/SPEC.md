# Mini-System 03: Durable Postgres Worker, Webhook Hub & Surgical Docker/CI

- **Timeline:** Phase 2 (Weeks 13–24)
- **Mode:** Strict Zero-AI Monk Mode
- **Stack:** TypeScript · NestJS (or raw Node) · Kysely · PostgreSQL 18 · Docker Multi-Stage · GitHub Actions · OpenTelemetry

## Why Build This?
Replacing tools like Zoho/HubSpot requires rock-solid asynchronous plumbing: transactional outboxes, webhook verification, idempotent retries, single-flight OAuth token refresh, and clean container deployments that don't drop in-flight jobs during restarts.

## Acceptance Criteria Checklist
- [ ] **Transactional Outbox & `SKIP LOCKED` Queue:** Enqueue background jobs inside the **same Postgres transaction** as the business mutation. Worker loops claim batches via `FOR UPDATE SKIP LOCKED` with visibility timeouts/heartbeats.
- [ ] **Exponential Backoff & Dead-Letter Queue (DLQ):** Transient external `429`/`503` errors reschedule with jittered backoff; permanent `4xx` or max-attempt failures move to `failed_permanent` with structured error context and an admin replay endpoint.
- [ ] **Inbound Webhook Fortress:** Verify `HMAC-SHA256` signatures in constant time (`crypto.timingSafeEqual`), enforce a 5-minute timestamp replay window, and deduplicate webhook event IDs idempotently.
- [ ] **Single-Flight OAuth Token Manager:** Simulate a 3rd-party OAuth API (like Microsoft Graph or Zoho) where 25 concurrent worker jobs hit an expired token simultaneously—prove via unit test that **only 1** token-refresh HTTP call fires per process.
- [ ] **Cursor-Checkpointed Delta Sync:** Implement a scheduled sweep that syncs remote records using `(updated_at, id)` high-water checkpoints so restarts resume cleanly without duplicating timeline events.
- [ ] **Surgical Multi-Stage Docker + CI Gate:** Write a non-root multi-stage `Dockerfile` (<150 MB), `docker-compose.yml` with Postgres `healthcheck`, `SIGTERM` graceful worker drain, and a GitHub Actions workflow running lint + typecheck + Postgres integration tests.
- [ ] **OpenTelemetry Trace Propagation:** Propagate `traceparent` / correlation IDs from the incoming HTTP/webhook request into the staged Postgres job row and out to the worker's structured JSON logs.
