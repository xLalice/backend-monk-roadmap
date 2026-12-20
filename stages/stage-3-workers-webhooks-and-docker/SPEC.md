# Stage 3 (Months 5–6): Durable Workers, Webhooks & Painless Docker/CI

- **App Repo:** Extend `BeaconCRM` (`apps/api`, `apps/web`, plus `apps/worker`)
- **Goal:** Own asynchronous reliability (background queues, webhooks, OAuth syncs) and demystify Docker/CI/Azure containers in minimal time—zero Kubernetes bloat.

## The 30 / 70 Split for Stage 3

### Manual Spine — Write 100% By Hand (No AI Codegen)
- [ ] **Transactional Outbox + `FOR UPDATE SKIP LOCKED` Claim Query:** Hand-write the SQL/Kysely job-staging insert (inside the same `Trx` as your Stage 2 deal cascade) and the worker's `FOR UPDATE SKIP LOCKED` claim loop with jittered exponential backoff and `failed_permanent` dead-letter state.
- [ ] **Constant-Time Webhook Signature & Replay Guard:** Hand-write `HMAC-SHA256` verification (`crypto.timingSafeEqual`), 5-minute timestamp window validation, and `UNIQUE (provider, external_event_id)` deduplication.
- [ ] **Single-Flight OAuth Token Refresh Mutex:** Hand-write a 40-line in-memory promise lock so 20 concurrent sync jobs hitting an expired OAuth token trigger **exactly 1** refresh HTTP call (verified by a unit test).
- [ ] **Graceful `SIGTERM` Drain:** Hand-wire `process.on('SIGTERM', ...)` so container restarts finish the current in-flight job before closing the Postgres pool.

### AI Velocity — Spec First, Generate Plumbing, Audit the Diff
- [ ] **Multi-Stage `Dockerfile` & GitHub Actions CI:** Give AI clear constraints (*Node 22/24, pnpm workspace filter deploy, non-root `node` user, `<150 MB` image, Postgres 18 service container in GitHub Actions running `test:unit` + `test:integration`*), then build, inspect image layers (`docker history`), and verify local parity.
- [ ] **Structured Request/Job Logging:** Use AI to wire correlation/trace IDs (`request_id` -> `job.trace_id`) with automatic secret/token redaction across API and Worker logs.

## Monday-to-Friday Visible Work Win
- [ ] Take ownership of **1 flaky background sync, webhook retry, or CI/Docker container issue** at work—diagnose the root cause using the 20-Minute First-Pass Debug rule before asking AI.
