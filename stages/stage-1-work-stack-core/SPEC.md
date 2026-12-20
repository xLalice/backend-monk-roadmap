# Stage 1 (Months 1–2): Work-Stack Core & The React ↔ API Seam

- **App Repo:** `BeaconCRM` (Your 1 evolving flagship codebase: **NestJS + Kysely + PostgreSQL + React**)
- **Goal:** Build immediate fluency and shipping speed in your exact daily stack—zero detours into academic textbooks or throwaway frameworks.

## The 30 / 70 Split for Stage 1

### Manual Spine — Write 100% By Hand (No AI Codegen)
- [ ] **Schema & Constraints Migration:** Design `core.organizations`, `core.persons`, `core.person_emails` (`UNIQUE lower(email)` + partial `UNIQUE (person_id) WHERE is_primary`), and `crm.deals` by hand in a Kysely migration.
- [ ] **Explicit Runtime Payload Parser:** Hand-write 2 pure TypeScript DTO parse functions (`Record<string, unknown> -> ValidatedInput | FieldError[]`) without `class-validator` magic so validation and TypeScript narrowing click permanently.
- [ ] **`Trx`-First Repository & Write Boundary:** Implement `withTrx(db, fn)` and pass `Trx` explicitly into a multi-table `createCompanyWithPrimaryContact` mutation.
- [ ] **Keyset (Cursor) Pagination + Index Check:** Write a cursor-paginated `(created_at, id)` Kysely query for deals/contacts, seed 20,000 rows, and run `EXPLAIN (ANALYZE, BUFFERS)` in `psql` before and after adding a composite index.

### AI Velocity — Spec First, Generate Plumbing, Audit the Diff
- [ ] **NestJS Module & Controller Scaffolding:** Write a 15-line endpoint contract (routes, status codes, RFC 9457 error JSON shape), generate the NestJS boilerplate with AI, and audit every line with [`docs/ai-diff-audit-checklist.md`](../../docs/ai-diff-audit-checklist.md).
- [ ] **React ↔ API Seam Screen:** Generate a clean React table/filter view consuming your cursor-paginated API, then manually verify:
  - URL search-param filter state
  - `AbortController` cancellation on rapid search typing (no out-of-order stale responses!)
  - Double-submit protection (`Idempotency-Key` or disabled in-flight mutation + optimistic UI rollback on `4xx`/`5xx`).

## Monday-to-Friday Visible Work Win
- [ ] Find **1 slow query, N+1 loop, or missing index** in your real work repo, verify it in local `psql` with `EXPLAIN (ANALYZE, BUFFERS)`, and include the before/after execution time in your PR description.
