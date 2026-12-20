# Stage 2 (Months 3–4): Multi-Department `FORCE RLS`, State Cascades & Real-DB Tests

- **App Repo:** Extend `BeaconCRM` (no new repo setup!)
- **Goal:** Master the two things AI gets wrong most often in multi-department SaaS: **PostgreSQL Row-Level Security (`FORCE RLS`)** and **race-free multi-table state machines**.

## The 30 / 70 Split for Stage 2

### Manual Spine — Write 100% By Hand (No AI Codegen)
- [ ] **Dual Database Roles (`migration_owner` vs `app_user`):** Configure `app_user` (`NOBYPASSRLS`, zero DDL privileges) for runtime queries and `migration_owner` for migrations/seeds. Add a boot check refusing to start if `DATABASE_URL` connects as a table owner or superuser.
- [ ] **Session-Scoped `FORCE ROW LEVEL SECURITY`:** Write RLS policies on `core.persons` and `crm.deals` reading `current_setting('app.user_id', true)` and `current_setting('app.dept_id', true)` set via `SET LOCAL` inside `withActorTrx(db, actor, fn)`.
- [ ] **`SECURITY DEFINER` + `security_invoker` Directory View:** Create `core.v_users` exposing colleague display names safely across departments without exposing restricted `core.persons` PII.
- [ ] **Locked State-Machine Cascade:** Hand-write a 5-stage Deal -> Requisition transition where:
  - Illegal stage moves return `409 stage_gate_open` (refusal, zero writes).
  - Winning/signing atomically updates deals, creates a requisition, closes competing drafts, and writes an immutable timeline event under `SELECT ... FOR UPDATE` row locking.
- [ ] **Failing Scoping Integration Test First:** Hand-write `scoping.int.test.ts` in Vitest against real Docker Postgres asserting Sales User A sees `0` rows (and gets `404` on `PATCH`) for HR/Support User B's restricted records.

### AI Velocity — Spec First, Generate Plumbing, Audit the Diff
- [ ] **Seed Generator & Role Switcher UI:** Use AI to generate realistic multi-department seed data (50 companies, 4 departments) and a dev-mode actor switcher toolbar in React so you can visually test RLS scoping in the browser.
- [ ] **Audit AI-Generated Endpoints:** Have AI wire the new stage-transition endpoints and timeline UI, then run the 5-Point Diff Audit to verify no endpoint uses the admin connection or leaks unscoped counts.

## Monday-to-Friday Visible Work Win
- [ ] Volunteer to write or tighten a **real-DB scoping/permission integration test** (or document a state-machine cascade edge case) on a feature your team is shipping at work.
