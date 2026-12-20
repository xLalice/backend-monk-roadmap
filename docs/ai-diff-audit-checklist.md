# The 5-Point AI PR Diff Audit Checklist

Keep this open during your workday whenever an AI agent generates or modifies backend/frontend code. **Never merge a diff you cannot explain against these 5 gates:**

1. **Transaction & Partial-Failure Boundary (`Trx`)**
   - If this operation touches 2+ tables (or writes a row + stages a background job), are all writes using the **exact same Kysely `Trx`**?
   - What state is left behind in Postgres if step 3 of 4 throws an error?

2. **Row-Level Security (RLS) & Actor Scoping**
   - Which database role and actor identity does this run under (`app_user` session vs `system` actor vs `owner`)?
   - If User A guesses User B's UUID in a `PATCH`, `DELETE`, or filtered `GET`, does RLS + permission logic return `0 rows / 404 / 403`—and is there an integration test proving it?

3. **Query Cost, Indexes & N+1 Loops**
   - Did the AI put a database query inside a `.map()` / `for (... of ...)` loop?
   - Does every `WHERE`, `JOIN`, and `ORDER BY` column on large tables match an existing composite/partial index? *(Verify suspicious queries with `EXPLAIN (ANALYZE, BUFFERS)`).*

4. **Idempotency & Concurrency Safety**
   - What happens if a user double-clicks "Submit", a mobile client retries on flaky Wi-Fi, or a webhook delivers the exact same payload twice 10ms apart?
   - Can two concurrent requests read the same stale status and both pass a stage guard without `FOR UPDATE` locking or a `UNIQUE` constraint?

5. **External Timeouts, Nulls & Secret Hygiene**
   - If this code calls an external HTTP/LLM API, does it have an explicit timeout, safe retry rule, and clean fallback?
   - Do logs or error responses accidentally leak tokens, PII, or raw database internals?
