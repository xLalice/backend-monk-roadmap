# Mini-System 01: Raw HTTP, Backpressure & Idempotent API

- **Timeline:** Phase 1A (Weeks 1–6)
- **Mode:** Strict Zero-AI Monk Mode (Node.js 22/24 docs & RFCs only)
- **Banned Dependencies:** Express, Fastify, NestJS, Zod, `class-validator`, Prisma/ORMs

## Why Build This?
Frameworks hide socket lifetimes, stream buffering, body parsing, and error serialization. Building one production-shaped HTTP service directly on `node:http` permanently cures blank-page routing and Node async/stream confusion.

## Acceptance Criteria Checklist
- [ ] **Zero-Framework Router (`node:http`):** Implement path + method routing, path param extraction, request timeout (`AbortSignal`), and clean `SIGTERM` socket draining.
- [ ] **Explicit TypeScript Payload Parsers:** Hand-write pure parse functions (`unknown -> Result<T, FieldError[]>`) without decorators or reflection.
- [ ] **RFC 9457 Problem Details:** Every `4xx`/`5xx` response returns `application/problem+json` (`type`, `title`, `status`, `detail`, `instance`, `errors`) and logs a request correlation ID.
- [ ] **Streaming CSV Import with Backpressure:** `POST /imports/contacts` streams a `100,000`-row CSV file via `node:stream/promises` (`pipeline` + async transform generator) into batches while keeping Node RSS memory **under 90 MB**.
- [ ] **Stripe-Style Idempotency Keys:** `POST /ledgers/transfers` requires an `Idempotency-Key` header. Concurrent duplicate requests return `409 Conflict` (in-flight) or replay the stored status/body atomically without double-charging.
- [ ] **Token-Bucket Rate Limiter:** Per-client rate limiting returning `429 Too Many Requests` with `Retry-After` and `RateLimit-*` headers.
- [ ] **Automated Integration Suite (Vitest):** Boot the real HTTP server on an ephemeral port (`0`) and assert all 6 invariants above—including concurrent duplicate `Idempotency-Key` requests via `Promise.all`.
