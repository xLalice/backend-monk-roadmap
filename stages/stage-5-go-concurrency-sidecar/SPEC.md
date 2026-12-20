# Stage 5 (Months 9–11): Go High-Concurrency Sidecar Service

- **App Repo:** Add `services/go-ingest/` inside `BeaconCRM` (talks to the **exact same** PostgreSQL 18 database!)
- **Goal:** Break out of single-threaded JavaScript blind spots with **one** fun, focused, framework-free Go service—no 900-page textbook slog.

## The 30 / 70 Split for Stage 5

### Manual Spine — Write 100% By Hand (No AI Codegen for Your First 3 Weeks of Go!)
- [ ] **Core Go Idioms via TDD:** Work through *Go by Example* and 5 chapters of *Learn Go with Tests* (Structs/Interfaces, Errors, Concurrency, `select`, `context`) typing every line yourself so Go pointers, slices, and explicit `if err != nil` become natural.
- [ ] **Stdlib `net/http` + `pgxpool` Webhook Ingestor:** Hand-write an HTTP ingestion server using Go's built-in `http.ServeMux`, `slog` structured logs, request timeouts, and `sqlc`/`pgxpool` inserts into `BeaconCRM`'s Postgres outbox/events table.
- [ ] **Bounded Worker Pool + Backpressure:** Hand-write a fixed pool of `N` worker goroutines consuming a buffered channel with `context.Context` cancellation and clean `503` load-shedding when full (no unbounded goroutine leaks!).
- [ ] **Race Detector Proof:** Pass `go test -v -race ./...` under concurrent burst tests and handle `SIGTERM` graceful drain via `sync.WaitGroup`.

### AI Velocity — After Your Manual Core Passes `go test -race`
- [ ] **Multi-Stage Distroless/Alpine Go Dockerfile (<25 MB) & `k6` Load Script:** Let AI generate a `k6` burst benchmark comparing throughput/memory footprint and add the Go sidecar to `docker-compose.yml` + CI.

## Monday-to-Friday Visible Work Win
- [ ] Apply Go's explicit timeout, backpressure, and cancellation mindset back to your TypeScript/Node services at work (spotting unbounded `Promise.all` fan-outs or missing external HTTP timeouts).
