# Mini-System 04: `Shadow/Suggest/Apply` AI Triage Pipeline & OAuth 2.1 MCP Server

- **Timeline:** Phase 3 (Weeks 25–34)
- **Mode:** Strict Zero-AI Monk Mode (Anthropic API docs + MCP Specification + OAuth 2.1 spec only)
- **Stack:** TypeScript · Anthropic SDK (Structured Outputs) · PostgreSQL 18 RLS · Vitest Eval Suite

## Why Build This?
Amateur AI features let an LLM overwrite user records directly inside a synchronous controller. Production AI backend engineering wraps models in **transactional run ledgers, PII masks, confidence state machines, cost budgets, regression evals, and OAuth 2.1 scoped MCP boundaries**.

## Acceptance Criteria Checklist
- [ ] **`ai.runs` Audit & Cost Ledger:** Every model invocation records `prompt_id`, `prompt_version`, `subject_id`, `mode`, `tokens_in`, `tokens_out`, `cost_usd`, `latency_ms`, `confidence`, and validated JSON output.
- [ ] **Department Mode State Machine (`off | shadow | suggest | apply`):**
  - `off`: Queues nothing.
  - `shadow`: Runs out-of-band in the worker and records `ai.runs` for accuracy/cost analysis without showing or applying changes.
  - `suggest`: Stores proposed triage (category, urgency, follow-up date, thread merge/split) for one-click human confirmation.
  - `apply`: Mutates as the `ai` system actor **only** when confidence meets threshold **and** no human has manually set that field (*human edits always win*).
- [ ] **Deterministic PII Masking:** Redact emails, phone numbers, and government IDs (`[REDACTED_EMAIL_1]`) before sending restricted messages to the LLM, and verify no raw PII leaves the boundary in tests.
- [ ] **Golden-Dataset Eval Harness:** Build a 30-case Vitest evaluation script scoring schema validity, classification accuracy, and "human-override safety" before any prompt version bump.
- [ ] **Remote MCP Server with OAuth 2.1 + PKCE:** Implement an HTTP/SSE MCP server (`/.well-known/oauth-protected-resource`, Authorization Code + PKCE token verification, per-user feature kill-switches) where every MCP tool executes under the authenticated user's Postgres RLS session.
