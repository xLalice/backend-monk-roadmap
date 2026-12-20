# Flagship Capstone 06: BeaconOS — Multi-Department Operations & AI Inbox Engine

- **Timeline:** Phase 4B (Weeks 42–48)
- **Mode:** Strict Zero-AI Monk Mode (Portfolio & Mid-Level Architecture Showcase)
- **Stack:** TypeScript (NestJS + Kysely) · Go (`net/http` + `pgx`) · PostgreSQL 18 (`FORCE RLS`) · React/Vite Minimal Console · Docker · Azure Container Apps · OpenTelemetry

## Why Build This?
This capstone combines every muscle from Phases 1–4 into **one cohesive, live-deployed system** that proves you can design, secure, deploy, and observe a Mid-to-Senior level multi-tenant B2B platform from a blank repository without AI crutches.

## System Architecture & Acceptance Criteria
- [ ] **Single Source-of-Truth PostgreSQL 18 Spine:** Multi-schema database (`core`, `inbox`, `workflows`, `ai`) with `FORCE ROW LEVEL SECURITY`, separate `app_user` vs `migration_owner` roles, and a single `packages/core` write boundary.
- [ ] **NestJS + Kysely Core API:** Explicit runtime DTO parsers, `Trx`-passing repositories, documented state-machine cascades (Company -> Deal -> SLA Inbox Conversation -> Task Board), and RFC 9457 error contracts.
- [ ] **Go High-Throughput Ingestion & Sync Worker:** Handles inbound signed webhooks, external mail/ticket delta syncs, and `SKIP LOCKED` delivery drains with bounded goroutine pools and `go test -race` verification.
- [ ] **Auditable AI Triage + OAuth 2.1 MCP Door:** `off | shadow | suggest | apply` SLA inbox triage backed by `ai.runs` cost/confidence tracking, PII masking, Vitest golden evals, and an OAuth 2.1 + PKCE MCP endpoint respecting user RLS.
- [ ] **Thin T-Shaped React Operations Console:** Focused Vite + React dashboard showing SLA Needs-Attention queues, AI suggestion chips, optimistic state updates, and live run telemetry.
- [ ] **Production Deployment & Observability:** Multi-stage Docker containers deployed via GitHub Actions CI/CD to **Azure Container Apps** (or Linux VPS) with `/health` checks, OpenTelemetry trace correlation across NestJS <-> Postgres <-> Go Worker, and **3 published ADRs** in `docs/adr/`.
