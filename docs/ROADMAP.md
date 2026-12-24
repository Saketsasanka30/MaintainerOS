# MaintainerOS — Roadmap

MaintainerOS prioritizes correctness, security, and usefulness without mandatory paid AI APIs.

## Completed (`v0.1.0`)
- Full-stack Express + React 19 + TypeScript + Vite 8 + PostgreSQL (Drizzle ORM, 14 normalized tables).
- Firebase Authentication with tenant-isolated `/api/v1/*` routes.
- Popup-based GitHub OAuth 2.0 flow with single-use browser-bound CSRF state nonces and optional AES-256-GCM encrypted PostgreSQL session storage (`TOKEN_ENCRYPTION_KEY`).
- Public repository import without requiring OAuth secrets.
- GitHub REST client with timeouts, idempotent GET retries/backoff, `Retry-After` handling, reset timestamps, and conditional `If-None-Match` ETag header support.
- Per-repository concurrent sync lock preventing duplicate simultaneous sync jobs.
- HMAC-SHA256 idempotent webhook receiver (`POST /api/webhooks/github`) with payload validation and failure tracking.
- Deterministic issue categorization, missing-info prompts, duplicate detection, PR risk analysis, contributor onboarding, 8 formula-backed health metrics with CSV/JSON exports, editable release drafts + checklists, dry-run automations, deduplicated notifications, and audit logging.
- Live PostgreSQL readiness check (`/ready`), graceful `SIGTERM`/`SIGINT` shutdown, redacted structured logging, and safe error middleware.
- Unit and Express HTTP integration test suite (`bun test` / `bun run test`).
- Non-root Bun-based Dockerfile, `.dockerignore`, aligned `docker-compose.yml`, and least-privilege GitHub Actions CI.

## Near-Term (Good First Issues & Contributor Opportunities)
- **Automated Playwright E2E tests** covering landing → sign-in stub → repo import → triage → dry-run automation.
- **Route-level code splitting** in Vite to reduce the main bundle below 500 kB.
- **ESLint & Prettier setup** alongside `tsc --noEmit`.
- **Expanded `docs/openapi.yaml`** covering every `/api/v1/*` endpoint and response schema.
- **UI editor for `reviewRulesJson`** (backend `PATCH /api/v1/repositories/:id` already supports it).
- **Wire ETag caching in `sync.ts`** so unchanged repositories skip full list refetches (client already accepts `etag` and handles `304`).
- **Real application screenshots** captured under `docs/screenshots/`.
- **Clean `vite.config.ts` warning** (`__dirname` → `import.meta.dirname`).

## Medium-Term
- **GitHub App installation flow** for granular least-privilege organization repository selection.
- **First-response time metric** (time to first maintainer comment) and contributor retention cohorts.
- **Key rotation support** for `TOKEN_ENCRYPTION_KEY` (versioned decryption keys allowing zero-downtime re-encryption).
- **Optional distributed rate limiting & sync locking** for multi-replica deployments.
- **Optional background job queue** for high-volume webhook installations.

## Long-Term
- **Provider abstraction for additional Git hosts** (GitLab, Gitea, Forgejo, Bitbucket).
- **Configurable webhook notification sinks** (Slack/Discord/Matrix opt-in).
- **Upgrade `drizzle-kit`** once upstream removes `@esbuild-kit/core-utils` / `esbuild@~0.18.20`.
