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
- Verified bearer authentication and per-user repository ownership checks on all `/api/v1/*` routes
- GitHub OAuth popup flow using single-use browser-bound CSRF state nonces and strict same-origin `postMessage` validation
- HMAC-SHA256 webhook signature verification using constant-time comparison and delivery-ID idempotency
- Safe parameterized queries via Drizzle ORM
- Prompt-injection boundary tagging for optional external AI summarization with explicit user consent
- Zero automatic issue closing, PR merging, release publishing, or AI shell command execution
