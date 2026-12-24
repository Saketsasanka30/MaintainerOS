# MaintainerOS — Security Review

**Review Date:** 2026-12-23
**Scope:** Full-stack Express API, React 19 SPA, PostgreSQL persistence, GitHub OAuth & webhooks, AI provider adapters, Docker, and GitHub Actions CI.

## 1. Security Controls Reviewed & Hardened

| # | Area | Status | Details & Evidence |
| --- | --- | --- | --- |
| 1 | GitHub OAuth security | Fixed | Popup flow (`server.ts`) requires both `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, uses 15-second timeout on token exchange, and requests least-needed scopes (`read:user user:email public_repo`). |
| 2 | Session & cookie security | Fixed | Session cookies use `HttpOnly; Secure; SameSite=None` (required for cross-origin iframe previews) with random 32-byte IDs. Raw session IDs are hashed with SHA-256 before PostgreSQL lookup. |
| 3 | OAuth state & CSRF protection | Verified | Single-use cryptographic `state` paired with browser-bound `oauth_state_nonce` cookie validated in constant time (`crypto.timingSafeEqual`). Logout verifies exact `Origin` against `APP_URL`. `postMessage` checks exact same origin and popup window identity. |
| 4 | Persistent encrypted token storage | Fixed | Added `github_sessions` PostgreSQL table and `src/server/crypto.ts` (AES-256-GCM with random 12-byte IV, auth tag verification, versioned `v1:<iv>:<tag>:<ciphertext>` format). Uses `TOKEN_ENCRYPTION_KEY` from environment — never hardcoded. Falls back transparently to bounded in-memory sessions when `TOKEN_ENCRYPTION_KEY` is unset and reports active mode via `/api/auth/status` and Settings UI. |
| 5 | Endpoint authorization | Fixed | Every `/api/v1/*` route enforces Firebase ID token verification via `requireAuth` and scopes queries by `userId`. Fixed `GET /api/v1/settings` so `webhookEventsCount` only counts deliveries matching the authenticated user's connected repositories. |
| 6 | Input validation (Zod) | Verified | Mutation endpoints validate payloads with Zod schemas, numeric ID checks, and `validateRepoFullName()`. Webhook headers enforce non-empty bounded strings and `parseWebhookPayload()` validates JSON object structure and `repository.full_name`. |
| 7 | SQL injection prevention | Verified | All database queries use Drizzle ORM parameterized builders (`eq`, `and`, `inArray`, `count`, `lt`). Zero raw interpolated SQL strings. |
| 8 | XSS & unsafe rendering | Verified | React auto-escapes all user/GitHub content; external links pass through `sanitizeExternalUrl()` (HTTP/HTTPS only); OAuth callback HTML escapes `<` as `\u003c`. |
| 9 | API rate limiting | Fixed | Bounded `createRateLimiter()` (`60 req/min/IP`, `maxBuckets: 5000`) sweeps expired entries and evicts the oldest key to prevent memory exhaustion. |
| 10 | Error handling & info disclosure | Fixed | Added global Express 4-argument error handler returning `400` on malformed JSON bodies (`entity.parse.failed`) and generic `500` responses without stack traces. Structured logger redacts tokens, secrets, cookies, passwords, and auth headers recursively. |
| 11 | CORS configuration | Verified | No permissive wildcard `Access-Control-Allow-Origin: *` is configured. State-changing `/api/auth/logout` strictly enforces `Origin === new URL(APP_URL).origin`. |
| 12 | Security headers | Fixed | Sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `Cross-Origin-Opener-Policy: same-origin-allow-popups` (compatible with OAuth popups and iframe previews). |
| 13 | Secret management | Verified | All credentials stay server-side in `process.env`; `.env.example` holds placeholders only; `.dockerignore` excludes `.env*`; static pattern scan found zero committed secrets. |
| 14 | Account deletion & data cleanup | Verified | `DELETE /api/v1/account` deletes the user row (cascading to repositories, syncs, issues, PRs, contributors, releases, automations, executions, notifications, AI configs, and audit logs), deletes the active GitHub session record, and clears cookies. |
| 15 | Audit logging | Verified | Security-relevant mutations (`repository.import`, `repository.sync`, `repository.delete`, `issue.approve_labels`, `automation.create`, `settings.update`) persist to `audit_logs` scoped by `userId`. |
| 16 | Outbound URL validation (AI adapter) | Fixed | `isSafeOllamaUrl()` blocks cloud metadata (`169.254.169.254`, `169.254.170.2`, `metadata.google.internal`, `metadata.goog`, `metadata.azure.com`, `fd00:ec2::254`), IPv4-mapped IPv6 link-local, `fe80::/10`, `0.0.0.0`, embedded credentials, and non-HTTP schemes while allowing self-hosted localhost/LAN Ollama endpoints. |

## 2. Automated Verification Evidence
- `tests/security-and-auth.test.ts`: Tests auth middleware (`401`/`200`), ownership guard, bounded rate limiter (`429`), HMAC-SHA256 webhook verification, payload parser, single-use OAuth state/nonce, `Origin` check, session lifecycle, Ollama URL SSRF protection, and Drizzle schema invariants.
- `tests/reliability-and-api.test.ts`: Tests AES-256-GCM encryption/decryption/tamper detection, SHA-256 cookie hashing, logger secret redaction, and live Express middleware integration (`400` malformed JSON, `401`, `429`, security headers).
- Static secret scan across tracked source files: **0 matches**.
- `bun audit --audit-level=high`: **0 high/critical vulnerabilities**.

## 3. Remaining Limitations Requiring External Setup or Follow-Up
1. **`TOKEN_ENCRYPTION_KEY` provisioning:** Persistent encrypted GitHub session storage activates automatically only once the operator sets a 32-byte `TOKEN_ENCRYPTION_KEY` in the deployment environment. Without it, sessions safely remain ephemeral in memory.
2. **Transitive dev dependency advisory:** `bun audit` reports 1 moderate advisory in `esbuild@~0.18.20` pulled in transitively by `drizzle-kit@0.31.11` → `@esbuild-kit/core-utils@3.3.2` (migration CLI only, not used by Express or Vite runtime).
3. **Single-instance rate limit & sync locks:** In-memory rate-limit buckets and per-repo sync locks reset on restart; multi-replica deployments should add a shared store or API gateway rate limiting.
4. **Key rotation:** Automated multi-key re-encryption (`v1` → `v2`) is not yet implemented. Rotating `TOKEN_ENCRYPTION_KEY` currently invalidates stored `github_sessions` rows, prompting users to reconnect GitHub cleanly.
5. **External OAuth & webhook credentials:** `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `GITHUB_WEBHOOK_SECRET` must be configured in each deployment's secrets panel.
