# MaintainerOS — Architecture Overview

MaintainerOS is designed as a single-service full-stack TypeScript application to keep self-hosting straightforward while preserving clear module boundaries for future expansion (such as additional Git hosting providers or background queues).

## System Architecture

```mermaid
flowchart TB
  Browser["React 19 SPA (Vite 8 / dist)"] -->|"Bearer Firebase ID Token"| API["Express 4 API (/api/v1/*)"]
  Browser -->|"Popup OAuth 2.0"| GHOAuth["GitHub OAuth"]
  GHOAuth -->|"GET /auth/callback"| OAuth["OAuth Callback + CSRF State Check"]
  OAuth --> SessionStore["Session Store (src/server/sessionStore.ts)"]
  SessionStore -->|"AES-256-GCM (when TOKEN_ENCRYPTION_KEY set)"| DB[("PostgreSQL 16 (Drizzle ORM — 14 Tables)")]
  SessionStore -.->|"Fallback if key unset"| Mem["Bounded In-Memory Store"]
  API --> AuthMW["requireAuth (firebase-admin)"]
  API --> RateLimit["Bounded Rate Limiter"]
  API --> Sync["Repository Sync Pipeline (Per-Repo Lock)"]
  GH["GitHub REST API"] <-->|"Retry + Backoff + ETag"| Sync
  GH -->|"POST /api/webhooks/github"| Webhook["HMAC-SHA256 + Delivery Dedupe"]
  Webhook --> DB
  Webhook --> Sync
  Sync --> Intel["Deterministic Intelligence Engines\n(Issues, PRs, Analytics, Automations)"]
  Intel --> DB
  API --> DB
  API -.->|"Explicit User Consent Only"| AI["Optional AI Adapters\n(Gemini / OpenAI / Anthropic / Ollama)"]
```

## Runtime Lifecycle

- **Development (`bun run dev`):** `tsx server.ts` mounts Vite middleware (`middlewareMode: true`) inside Express on port `3000`.
- **Production (`NODE_ENV=production bun run start`):** Express serves the compiled frontend bundle from `dist/` and handles `/api/*`, `/auth/callback`, `/health`, and `/ready`.
- **Health & Readiness:**
  - `GET /health` — liveness probe (always `200` when the event loop is responsive).
  - `GET /ready` — readiness probe executing `SELECT 1` against PostgreSQL (`200` with `sessionStorageMode` when ready, `503` when unreachable).
- **Graceful Shutdown:** `SIGTERM` and `SIGINT` stop accepting new connections, drain active HTTP requests, close the `pg.Pool` cleanly via `closePool()`, and exit with a 10-second force timeout guard.

## Database Schema (14 Normalized Tables)

Defined in `src/db/schema.ts`:

1. `users` — Workspace accounts keyed by Firebase `uid`, notification preferences.
2. `repositories` — Connected GitHub repositories, documentation flags, staleness thresholds, review rules JSON, ETags, recent commits.
3. `repository_syncs` — Per-sync execution log (trigger, status, counts, rate-limit quota, errors).
4. `issues` — Synced issues with deterministic classification, urgency, missing-info flags, duplicate matches, labels, optional AI summary.
5. `pull_requests` — Synced PRs with diff stats, changed filenames, CI status, risk analysis, reviewer suggestions.
6. `contributors` — Per-repository non-bot contributors and activity metrics.
7. `releases` — Synced releases, breaking-change excerpts, readiness checklists, editable draft notes.
8. `automations` — User-configured trigger-action rules (`dry_run` enabled by default).
9. `automation_executions` — Execution logs for dry-run and live runs.
10. `notifications` — Deduplicated alerts keyed by unique `dedupe_key`.
11. `ai_provider_configs` — Selected provider, model, external content consent, usage counters.
12. `audit_logs` — Immutable action trail scoped by `userId`.
13. `webhook_events` — Idempotent GitHub webhook log keyed by `delivery_id` with SHA-256 payload hash.
14. `github_sessions` — Encrypted GitHub OAuth access tokens (`v1:<iv>:<tag>:<ciphertext>`) keyed by SHA-256 hashed cookie token (`session_token_hash`).

## Key Module Boundaries

- `src/server/crypto.ts` — AES-256-GCM encryption/decryption and SHA-256 hashing.
- `src/server/sessionStore.ts` — Encrypted PostgreSQL session persistence with explicit ephemeral fallback.
- `src/server/security.ts` — Auth middleware factory, ownership guard, bounded rate limiter, SSRF validator, webhook JSON parser.
- `src/server/logger.ts` — Structured JSON logging with recursive secret redaction.
- `src/server/github/client.ts` — Timeout, retry/backoff, `Retry-After`, reset timestamp, and `If-None-Match` ETag support.
- `src/server/github/sync.ts` — Sync orchestration with per-repository duplicate-sync lock (`SyncInProgressError`).
- `src/server/intelligence/` — Pure deterministic analysis engines (`issues.ts`, `pullRequests.ts`, `analytics.ts`, `automations.ts`, `ai.ts`).
- `src/lib/releaseNotes.ts` — Shared pure release-note draft generator.

See also [`docs/architecture.md`](architecture.md) for the original ER diagram and [`docs/openapi.yaml`](openapi.yaml) for the starter API specification.
