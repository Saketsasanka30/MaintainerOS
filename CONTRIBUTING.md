# Contributing to MaintainerOS

Thank you for helping make open-source maintenance calmer and more transparent.

## Getting Started

1. Fork `Saketsasanka30/MaintainerOS` and create a feature branch (`git checkout -b feat/short-name`).
2. Copy `.env.example` to `.env` and configure your local PostgreSQL settings (never commit `.env` or real tokens).
3. Install dependencies using the committed lockfile:
   ```bash
   bun install --frozen-lockfile
   ```
4. Push the database schema:
   ```bash
   bunx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
5. Run the development server:
   ```bash
   bun run dev
   ```

## Before Opening a Pull Request

Run all checks locally:

```bash
bun run lint
bun test
bun run test
bun run build
bun audit --audit-level=high
```

## Good Starter Areas

See [`docs/ROADMAP.md`](docs/ROADMAP.md) for real, unimplemented tasks suited for first-time contributors, including:
- Adding Playwright E2E tests for core user journeys
- Adding route-level code splitting in Vite
- Adding ESLint/Prettier configuration
- Expanding `docs/openapi.yaml` to cover all `/api/v1/*` routes
- Wiring conditional `If-None-Match` ETag caching inside `src/server/github/sync.ts`

## Community & Discussions

- **Bug reports & feature requests:** Use the templates in `.github/ISSUE_TEMPLATE/`.
- **Questions & architecture ideas:** Open a thread in GitHub Discussions (if enabled on the repository).
- **Security vulnerabilities:** Follow [`SECURITY.md`](SECURITY.md) — never open public issues for security bugs.
- **Code of Conduct:** All contributors are expected to follow [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
