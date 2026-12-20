# Stage 4 (Months 7–8): `Shadow / Suggest / Apply` AI Pipelines & OAuth 2.1 MCP

- **App Repo:** Extend `BeaconCRM` (`packages/ai` + `apps/mcp`)
- **Goal:** Build production-safe AI backend features (not fragile prompt demos!) with cost ledgers, confidence state machines, PII masking, regression evals, and a Remote OAuth 2.1 MCP door.

## The 30 / 70 Split for Stage 4

### Manual Spine — Write 100% By Hand (No AI Codegen)
- [ ] **`ai.runs` Schema & Confidence Invariants:** Hand-design `ai.runs` (`prompt_version`, `subject_id`, `mode`, `tokens_in`, `tokens_out`, `cost_usd`, `latency_ms`, `confidence`, `output_json`) and enforce the **`off | shadow | suggest | apply`** state rules:
  - `shadow` logs only; `suggest` shows UI chips; `apply` writes as the `ai` actor **only** above threshold and **never** overwrites a field edited by a human.
- [ ] **Deterministic PII Masker:** Hand-write and unit-test a scrubber masking emails, phone numbers, and government IDs before any restricted inbox thread reaches an external LLM API.
- [ ] **RLS-Scoped MCP Tool Execution:** Ensure every MCP tool handler executes inside `withActorTrx(db, authenticatedOAuthUser, ...)` under `app_user` RLS—never a god-mode service connection.

### AI Velocity — Spec First, Generate Plumbing, Audit the Diff
- [ ] **Golden-Set Eval Runner (25 Test Cases):** Define 5 tricky edge cases by hand (ambiguous threads, human-overridden urgency, prompt-injection text), let AI expand to 25 realistic CRM inbox fixtures + a Vitest eval scoring table, and gate prompt updates on passing score thresholds.
- [ ] **OAuth 2.1 + PKCE MCP Boilerplate & Suggestion Chips UI:** Use AI to scaffold the MCP Streamable HTTP transport + PKCE token middleware and React "Accept / Dismiss AI Suggestion" chips, then audit every auth & feature-switch check by hand.

## Monday-to-Friday Visible Work Win
- [ ] Contribute a **concrete AI feature improvement, prompt eval case, cost/error safeguard, or MCP boundary test** in your work codebase.
