# Security Policy

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.
Report suspected vulnerabilities privately to the repository maintainers using GitHub Private Vulnerability Reporting or by emailing the project security contact configured for your fork/deployment.

Please include:
- A clear description of the vulnerability and potential impact
- Steps to reproduce or a minimal proof of concept
- Affected endpoints, components, or configuration

## Security Safeguards Implemented

- Server-side secret handling (`process.env`, never exposed to browser JS)
- Optional AES-256-GCM encrypted PostgreSQL storage for GitHub OAuth tokens via `TOKEN_ENCRYPTION_KEY` (with SHA-256 hashed session cookie identifiers)
- Verified bearer authentication and per-user repository ownership checks on all `/api/v1/*` routes
- GitHub OAuth popup flow using single-use browser-bound CSRF state nonces, exact `Origin` checks, and strict same-origin `postMessage` validation
- HMAC-SHA256 webhook signature verification using constant-time comparison, payload validation, and delivery-ID idempotency
- Outbound URL validation blocking cloud metadata and link-local addresses on self-hosted `OLLAMA_BASE_URL`
- Safe parameterized queries via Drizzle ORM, bounded rate limiting, redacted structured logging, and safe error responses
- Prompt-injection boundary tagging for optional external AI summarization with explicit user consent
- Zero automatic issue closing, PR merging, release publishing, or AI shell command execution

See [`docs/SECURITY_REVIEW.md`](docs/SECURITY_REVIEW.md) for the full review and known limitations.
