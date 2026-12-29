import type { RealmId } from '../types/game';

export interface RealmSpecBrief {
  stageLabel: string;
  specPath: string;
  manualSpineBullets: string[];
  aiVelocityBullets: string[];
  workWin: string;
}

export const REALM_SPEC_BRIEFS: Record<RealmId, RealmSpecBrief> = {
  'realm-1-network': {
    stageLabel: 'Stage 1 · BeaconCRM Core & Edge Seam',
    specPath: 'stages/stage-1-work-stack-core/SPEC.md',
    manualSpineBullets: [
      'Hand-write pure TypeScript DTO parsers (Record<string, unknown> → ValidatedInput | FieldError[]).',
      'Harden reverse proxy timeouts, HSTS/CORS headers, and Linux signal traps before deploying.',
    ],
    aiVelocityBullets: [
      'Write a 15-line endpoint contract + RFC 9457 error shape, scaffold controllers with AI, audit every diff against Gates G1–G5.',
    ],
    workWin: 'Fix 1 slow endpoint, timeout bug, or proxy misconfiguration at work with measurable latency proof.',
  },
  'realm-2-data': {
    stageLabel: 'Stage 1–2 · BeaconCRM Schema, Indexes & FORCE RLS',
    specPath: 'stages/stage-2-rls-and-state-cascades/SPEC.md',
    manualSpineBullets: [
      'Hand-write core.organizations, core.persons, partial-unique person_emails, and composite (org_id, created_at DESC, id DESC) cursor indexes.',
      'Configure dual DB roles (migration_owner vs NOBYPASSRLS app_user), FORCE ROW LEVEL SECURITY + SET LOCAL inside withActorTrx.',
      'Write failing scoping.int.test.ts against real Postgres proving Sales User A sees 0 HR rows (404 on PATCH) + SELECT ... FOR UPDATE deal cascade.',
    ],
    aiVelocityBullets: [
      'Generate 4-department seed data & React dev actor-switcher toolbar; audit every route for zero admin-pool leaks.',
    ],
    workWin: 'Paste before/after EXPLAIN (ANALYZE, BUFFERS) ms or tighten a real-DB scoping integration test on a work PR.',
  },
  'realm-3-apis': {
    stageLabel: 'Stage 3 · Durable Outbox Workers, Webhooks & Contracts',
    specPath: 'stages/stage-3-workers-webhooks-and-docker/SPEC.md',
    manualSpineBullets: [
      'Hand-write transactional outbox staging inside the same Kysely Trx + FOR UPDATE SKIP LOCKED claim loop with jittered backoff.',
      'Hand-write constant-time HMAC-SHA256 webhook verification, 5-min replay window, and 40-line Single-Flight OAuth refresh mutex.',
      'Harden React ↔ API seam with URL filter state, AbortController cancellation, and Idempotency-Key double-submit protection.',
    ],
    aiVelocityBullets: [
      'Scaffold OpenAPI contracts, React tables, and structured correlation ID logs (`request_id` → `job.trace_id`).',
    ],
    workWin: 'Own and fix 1 flaky worker sync, webhook retry race, or duplicate-submit bug at work.',
  },
  'realm-5-sre': {
    stageLabel: 'Stage 3 & 6 · Slim Docker, CI/CD, Observability & Cloud Ship',
    specPath: 'stages/stage-6-ship-adrs-and-interview-ready/SPEC.md',
    manualSpineBullets: [
      'Hand-wire graceful SIGTERM drain so in-flight jobs finish before closing Postgres pools.',
      'Budget connection pools across autoscaled API replicas + workers + sidecar (< Postgres max_connections).',
      'Publish 3 crisp 1-page ADRs (`docs/adr/000-template.md`) covering FORCE RLS, SKIP LOCKED Outbox, and AI Confidence Gates.',
    ],
    aiVelocityBullets: [
      'Generate <150 MB non-root multi-stage Dockerfile, GitHub Actions Postgres 18 CI workflow, and Prometheus SLO burn-rate alerts.',
    ],
    workWin: 'Diagnose a CI/container/observability gap or tighten an unbounded timeout/pool limit in production.',
  },
  'realm-6-agents': {
    stageLabel: 'Stage 4 · Shadow/Suggest/Apply AI & OAuth 2.1 Remote MCP',
    specPath: 'stages/stage-4-ai-pipelines-and-mcp/SPEC.md',
    manualSpineBullets: [
      'Hand-design ai.runs ledger + off | shadow | suggest | apply invariants where human edits ALWAYS beat AI writes.',
      'Hand-write unit-tested deterministic pre-egress PII masker before any restricted inbox thread hits an external LLM.',
      'Force every Remote OAuth 2.1 MCP tool through withActorTrx(appUserDb, oauthCaller) under FORCE RLS.',
    ],
    aiVelocityBullets: [
      'Expand 5 hand-written prompt-injection/override edge cases into a 25-case Vitest golden eval harness + React suggestion chips.',
    ],
    workWin: 'Ship 1 production AI guardrail, eval regression test, cost/latency tracker, or MCP scoping check at work.',
  },
  'realm-4-go': {
    stageLabel: 'Stage 5 · Go High-Concurrency Ingest Sidecar',
    specPath: 'stages/stage-5-go-concurrency-sidecar/SPEC.md',
    manualSpineBullets: [
      'Write stdlib net/http + pgxpool/sqlc webhook ingestor into BeaconCRM’s exact same Postgres 18 database.',
      'Hand-write bounded N-worker goroutine pool + buffered channel + HTTP 503 load shedding + sync.WaitGroup SIGTERM drain.',
      'Pass go test -v -race ./... under concurrent burst load with zero data races.',
    ],
    aiVelocityBullets: [
      'Generate <25 MB multi-stage Go Dockerfile and k6 burst load script comparing throughput & RAM vs Node.',
    ],
    workWin: 'Bring Go’s bounded concurrency & explicit context timeout discipline back to audit unbounded Promise.all fan-outs in TypeScript.',
  },
};

export const FIVE_POINT_AUDIT_GATES = [
  'G1 · Same Trx: Multi-table writes & job staging share one Kysely Trx.',
  'G2 · FORCE RLS: Runtime runs as app_user (NOBYPASSRLS) with SET LOCAL.',
  'G3 · Query Cost: Zero N+1 DB loops; WHERE/ORDER BY match composite indexes.',
  'G4 · Concurrency: Double-clicks, retries & cascades guarded by FOR UPDATE / UNIQUE.',
  'G5 · Timeouts & PII: Explicit HTTP/LLM deadlines; logs & prompts scrub secrets/PII.',
];
