# Mini-System 02: PostgreSQL 18 `FORCE RLS` & Kysely State-Machine Ledger

- **Timeline:** Phase 1B (Weeks 7–12)
- **Mode:** Strict Zero-AI Monk Mode (PostgreSQL 18 docs + Kysely docs only)
- **Stack:** TypeScript · PostgreSQL 18 (Docker) · Kysely · `pg` · Vitest

## Why Build This?
Multi-department B2B suites live or die on two guarantees: (1) one department or tenant can **never** read/mutate another's restricted rows even if a developer forgets a `WHERE` clause, and (2) multi-table state transitions compose atomically without race-condition corruption.

## Acceptance Criteria Checklist
- [ ] **Dual Database Connections:** Configure `migration_owner` (runs Kysely migrations & seeds) and `app_user` (`NOBYPASSRLS`, zero DDL privileges, used by all runtime queries). Assert at boot that the runtime connection is **not** a superuser or table owner.
- [ ] **Multi-Schema Design (`core`, `crm`, `audit`):** `core` holds canonical organizations, persons, and users; only `packages/core-writes` is permitted (enforced by ESLint `no-restricted-imports`) to mutate `core.*`.
- [ ] **Session-Scoped `FORCE ROW LEVEL SECURITY`:** Write RLS policies using `current_setting('app.current_user_id', true)` and `current_setting('app.current_dept_id', true)` bound inside a Kysely transaction helper (`withActorTrx(db, actor, fn)` using `SET LOCAL`).
- [ ] **`SECURITY DEFINER` + `security_invoker` Audit:** Create one directory view (`core.v_user_directory`) that safely exposes display names across departments without leaking restricted `core.persons` PII columns.
- [ ] **Explicit State-Machine Cascades:** Implement a 5-stage Deal -> Requisition state machine where:
  - Illegal stage jumps return a typed refusal (`409 stage_gate_open`) with zero writes.
  - Signing an agreement atomically advances bundled deals, opens requisitions, closes competing draft deals, and appends an immutable `audit.events` cascade record in **one** `Transaction<DB>`.
- [ ] **Concurrency & Query Tuning Proof:** Prevent lost updates under 20 concurrent stage-move requests (`SELECT ... FOR UPDATE` or optimistic version check), and attach `EXPLAIN (ANALYZE, BUFFERS)` output in `ADR-001.md` proving index usage under RLS.
- [ ] **Scoping Integration Harness:** Write `scoping.int.test.ts` verifying User A (Sales) gets `0` rows—not an unhandled crash—when querying or patching User B's (HR/Support) restricted records.
