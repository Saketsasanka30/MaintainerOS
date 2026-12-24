# MaintainerOS — Testing Guide

MaintainerOS keeps intelligence, security, encryption, release-note, and automation logic in pure, modular TypeScript files so tests run quickly without real user credentials, external AI keys, or production databases.

## Running Automated Tests

```bash
# Type checking
bun run lint

# All unit + Express HTTP integration tests (Bun test runner)
bun test

# Same suite via Vitest runner
bun run test

# Production build verification
bun run build

# Dependency security audit (high/critical gate used in CI)
bun audit --audit-level=high
```

## Current Test Suites

### 1. `tests/intelligence.test.ts` (9 tests)
- Issue categorization and rationale (`Security`, `Bug`, etc.)
- Missing reproduction info detection for short bug reports
- Multi-signal duplicate issue detection
- Batch stale and beginner-friendly classification
- Pull request risk flagging (sensitive paths, failing CI, missing tests)
- Health analytics unavailable-vs-zero semantics
- Safe CSV formula/quote escaping
- GitHub repository identifier validation
- Constant-time HMAC-SHA256 webhook signature verification

### 2. `tests/security-and-auth.test.ts` (15 tests)
- Authentication middleware (`401` on missing/non-Bearer/empty/expired token, `200` on valid token)
- Repository ownership authorization helper
- Bounded rate limiter window enforcement, reset, memory cap, and `429` middleware
- GitHub webhook HMAC verification and strict JSON payload parsing
- Single-use browser-bound OAuth state/nonce verification
- Strict `Origin` validation against `APP_URL`
- In-memory GitHub session lifecycle
- Ollama URL SSRF protection (blocking `169.254.0.0/16`, decimal/IPv6-mapped variants, `metadata.google.internal`, `fe80::`, `0.0.0.0`, credentials-in-URL, non-HTTP schemes)
- Drizzle schema table checks and lazy client export

### 3. `tests/reliability-and-api.test.ts` (13 tests)
- `TOKEN_ENCRYPTION_KEY` parsing (base64, hex, unset, invalid length rejection)
- AES-256-GCM encryption/decryption roundtrip, wrong-key failure, ciphertext tampering failure
- SHA-256 cookie token hashing and `github_sessions` table existence
- Mocked GitHub API client: idempotent GET retry on `503`, `If-None-Match` ETag + `304`, non-retry on `POST`, `403` rate-limit reset message, `401`/`404` mapping, `SyncInProgressError` `409` status
- Release notes draft generator (merged PRs, breaking changes, empty state)
- Automation rule evaluator in dry-run and live modes across all triggers
- Structured logger recursive secret redaction
- Ephemeral Express HTTP server integration: security headers, malformed JSON returning `400`, auth enforcement (`401`/`200`), and rate limit returning `429`

## What Is Tested Manually / Not Yet Automated
- **Browser End-to-End (Playwright):** Playwright is not currently installed in this repository. Follow [`docs/DEMO_GUIDE.md`](DEMO_GUIDE.md) to manually verify the 9 core user journeys (open app, sign in, import repo, sync, analyze issues, analyze PRs, view health, generate release notes, execute dry-run automation).
- **Live PostgreSQL Mutation Tests in CI:** CI verifies schema definitions and lazy client boundaries without requiring a live PostgreSQL service. Live database schema push and `/ready` connectivity checks are verified against provisioned deployments.
- **Live GitHub OAuth & Webhook Roundtrips:** Require operator-provided `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `GITHUB_WEBHOOK_SECRET`.
