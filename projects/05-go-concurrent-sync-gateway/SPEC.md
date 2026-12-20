# Mini-System 05: Go High-Concurrency Webhook & Sync Gateway

- **Timeline:** Phase 4A (Weeks 35–41)
- **Mode:** Strict Zero-AI Monk Mode (`pkg.go.dev`, *Learn Go with Tests*, *Let's Go Further*)
- **Stack:** Go 1.23+ · `net/http` (stdlib) · `jackc/pgx/v5` (`pgxpool`) · `sqlc` · `log/slog`

## Why Build This?
Writing a concurrent backend service in compiled, framework-free Go forces explicit error handling, memory/pointer awareness, bounded concurrency, and `context.Context` lifecycle discipline that JavaScript hides behind a single-threaded event loop.

## Acceptance Criteria Checklist
- [ ] **Idiomatically Framework-Free (`net/http`):** Use Go 1.22+ `http.ServeMux` method/path patterns, composable middleware (request ID, `slog` structured logging, panic recovery, per-IP token-bucket rate limiter), and strict `http.Server` read/write/idle timeouts.
- [ ] **Type-Safe Raw SQL (`sqlc` + `pgxpool`):** Zero ORM. Generate Go query structs with `sqlc`, tune `pgxpool` max/min connections, and enforce per-query `context.WithTimeout`.
- [ ] **Bounded Worker Pool & Backpressure:** Ingest bursty webhook/activity payloads over HTTP and dispatch sync fan-out across a bounded pool of `N` worker goroutines using buffered channels + `errgroup` (returning `503 Service Unavailable` cleanly if queue capacity saturates instead of spawning unbounded goroutines and OOMing).
- [ ] **Graceful Shutdown (`SIGTERM`/`SIGINT`):** Stop accepting new HTTP requests, cancel long-running polling contexts, wait for in-flight worker goroutines via `sync.WaitGroup` up to a deadline, and close `pgxpool` cleanly.
- [ ] **Race-Free Proof & Load Benchmark:** Pass `go test -v -race ./...` with **zero data races** under concurrent load tests, and record `p50`/`p99` latency + memory footprint under `k6` or `hey` in `ADR-002.md`.
