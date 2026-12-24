# MaintainerOS

**Open Source. Less Maintenance.**

MaintainerOS is an open-source repository intelligence and maintenance platform designed to help GitHub maintainers manage issues, pull requests, contributors, repository health, releases, and repetitive maintenance workflows.

[![MaintainerOS CI](https://github.com/Saketsasanka30/MaintainerOS/actions/workflows/ci.yml/badge.svg)](https://github.com/Saketsasanka30/MaintainerOS/actions/workflows/ci.yml)
![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)
![React 19](https://img.shields.io/badge/React-19.0-61DAFB.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6.svg)
![Vite 8](https://img.shields.io/badge/Vite-8.3-646CFF.svg)
![Express 4](https://img.shields.io/badge/Express-4.21-000000.svg)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1.svg)
![Drizzle ORM](https://img.shields.io/badge/Drizzle_ORM-0.45-C5F74F.svg)
![Bun](https://img.shields.io/badge/Bun-1.4-fbf0df.svg)
![Vitest](https://img.shields.io/badge/Vitest-5.1-6E9F18.svg)

---

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Screenshots](#screenshots)
- [Technology Stack](#technology-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Installation and Setup](#installation-and-setup)
- [Environment Variables](#environment-variables)
- [GitHub Integration](#github-integration)
- [Usage Guide](#usage-guide)
- [Development Guide](#development-guide)
- [Contribution Guidelines](#contribution-guidelines)
- [Roadmap](#roadmap)
- [Security](#security)
- [License](#license)
- [Community](#community)

---

## Overview

Open-source maintainers spend significant time triaging duplicate bug reports, chasing missing reproduction steps, scanning pull requests for risky file changes or missing tests, tracking stale threads, and assembling release notes by hand.

**MaintainerOS** centralizes those maintenance workflows against real GitHub repository data persisted in PostgreSQL. Instead of hiding decisions behind opaque scores or forcing paid AI subscriptions, every triage recommendation runs deterministically inside the server and displays the exact rule, keyword, label, or token-overlap percentage behind it.

### Who Should Use MaintainerOS

- Individual GitHub repository maintainers managing growing issue and PR queues.
- Small open-source teams sharing triage and release-readiness checklists.
- Open-source organizations seeking transparent, documented health metrics across multiple repositories.
- First-time contributor coordinators looking to surface well-scoped `good first issue` candidates.

### Core Design Principles

- **Real data only:** All repository metadata, issues, pull requests, contributors, releases, and commit history are synced from the GitHub REST API. Unavailable metrics are explicitly displayed as `Unavailable` rather than fabricated zeroes.
- **Useful without paid AI APIs:** Deterministic categorization, duplicate detection, PR risk analysis, and summaries work out of the box with no external AI key.
- **Human-in-the-loop by default:** MaintainerOS never automatically closes issues, merges pull requests, approves code, publishes releases, or executes AI-generated shell commands.

---

## Key Features

### Implemented

- **GitHub Repository Management (`src/server/github/`, `src/components/RepositoriesView.tsx`)**
  - Import any public GitHub repository by `owner/repo` or full `github.com` URL without requiring a GitHub OAuth secret.
  - Browse and import personal, collaborator, and organization repositories when connected via GitHub OAuth.
  - Sync metadata, default branch, language, license, stars, forks, open issue/PR counts, recent commits, contributors, releases, and root documentation presence (`README`, `CONTRIBUTING`, `SECURITY.md`, `CODE_OF_CONDUCT`, `LICENSE`).
  - View per-repository sync history (including remaining GitHub API rate-limit quota and error messages), trigger manual re-syncs, configure staleness thresholds, or disconnect repositories (cascading deletion).
- **Intelligent Issue Categorization (`src/server/intelligence/issues.ts`, `src/components/IssuesView.tsx`)**
  - Classifies issues into `Bug`, `Feature request`, `Documentation`, `Security`, `Performance`, `Question`, `Enhancement`, and `Maintenance` with explicit rationale.
  - Detects urgency (`critical`, `high`, `normal`, `low`), missing information (reproduction steps, expected/actual behavior, environment/version, or problem statement), stale open issues, issues awaiting response, issues awaiting reproduction steps, and beginner-friendly issues.
  - Recommends labels and suggested maintainers (cycled across synced top contributors).
  - Supports human-approved label acceptance with audit logging; pushes labels to GitHub when a GitHub OAuth token with write scope is present.
- **Duplicate Issue Detection (`src/server/intelligence/issues.ts`)**
  - Uses multi-signal Jaccard token similarity across issue titles (weighted `0.60`), combined title + body excerpts (weighted `0.35`), and shared labels (up to `+0.15`) to link newer issues against older candidates with confidence scores and human-readable overlap explanations.
- **Pull Request Intelligence (`src/server/intelligence/pullRequests.ts`, `src/components/PullRequestsView.tsx`)**
  - Enriches open pull requests within rate-limit budgets to inspect diff stats (`additions`, `deletions`, `changedFiles`), changed filenames, `mergeable_state`, and GitHub check-run CI status (`success`, `failure`, `pending`, `unknown`).
  - Flags missing/short descriptions, missing test file updates on non-doc PRs, stale open PRs, and risky changes (large diffs, sensitive paths such as `.github/workflows`, `migrations/`, `prisma/`, `auth`, `security`, lockfiles, or failing CI).
  - Generates deterministic structured summaries and recommends reviewers from repository contributor history (excluding the PR author).
- **Contributor Analytics (`src/components/ContributorsAndAnalyticsViews.tsx`)**
  - Lists synced non-bot contributors with transparent activity counts (contributions, merged PRs, issues, open PRs, and first-time contributor flag based on `contributionsCount <= 1`).
  - Highlights open beginner-friendly issues with explicit onboarding reasons.
- **Repository Health Analytics (`src/server/intelligence/analytics.ts`, `src/components/ContributorsAndAnalyticsViews.tsx`)**
  - Computes 8 documented metrics with visible formulas: stale issue rate, stale PR rate, average issue resolution time, average PR merge time, documentation completeness, CI reliability, release cadence (last 90 days), and new contributor share.
  - Renders weekly issue/PR activity line charts and issue category bar charts with Recharts.
  - Supports date-range filters (`30d`, `90d`, `180d`, `365d`), repository filtering, and export to CSV and JSON.
- **Release Management (`src/components/ReleasesAutomationsNotificationsSettingsViews.tsx`)**
  - Tracks synced GitHub releases, tags, dates, prerelease/draft flags, and detected breaking-change lines.
  - Generates editable draft release notes from synced merged pull requests and persists interactive release readiness checklists in PostgreSQL.
- **Automation Workflows (`src/server/intelligence/automations.ts`)**
  - Persists configurable trigger-action rules (`issue.opened`, `issue.label_recommendation`, `issue.stale`, `pr.needs_review`, `pr.risk_alert`, `release.checklist`), scoped globally or per repository.
  - Defaults to safe dry-run mode, runs automatically after repository syncs or manually via **Run**, supports enable/pause toggling, and records every execution in `automation_executions`.
- **Optional AI Assistance (`src/server/intelligence/ai.ts`)**
  - Provider-independent adapter supporting:
    - `builtin-heuristic` (default; zero API keys, no outbound network traffic)
    - `gemini` (server-side `@google/genai` Interactions API using `GEMINI_API_KEY` and `store: false`)
    - `openai` (server-side fetch using `OPENAI_API_KEY`)
    - `anthropic` (server-side fetch using `ANTHROPIC_API_KEY`)
    - `ollama` (self-hosted endpoint via `OLLAMA_BASE_URL`)
  - Tracks request counts and estimated tokens per workspace.
  - External providers are blocked until the user explicitly enables content-sharing consent in **Settings**. Untrusted repository text is wrapped inside `<untrusted_repository_content>` tags with prompt-injection-resistant system instructions.
- **Notifications, Audit Logging & Governance**
  - Deduplicated in-app notifications (`notifications.dedupe_key` unique constraint) for triage alerts, PR risk warnings, release reminders, and sync errors, with mark-read and mark-all-read actions.
  - Workspace audit log (`audit_logs`) recording repository imports, syncs, disconnects, label approvals, automation creation, and settings updates.
  - Permanent workspace deletion (`DELETE /api/v1/account`) and in-app Documentation and Privacy views.

### Planned / Not Yet Implemented

The following capabilities are **not** currently implemented in this codebase:

- GitHub App installation flow and installation-scoped repository selection (currently uses GitHub OAuth 2.0 + public REST API).
- GraphQL GitHub API client and conditional `If-None-Match` ETag requests (the `etag` column is stored but not yet sent on follow-up requests).
- First-response time metric (time to first maintainer comment) and contributor retention cohort charts.
- Dedicated UI editor for custom PR review rules (`PATCH /api/v1/repositories/:id` supports `reviewRulesJson`, while the UI currently edits `staleIssueDays` and `stalePrDays`).
- Persistent Redis/BullMQ background worker queue (webhook syncs currently run asynchronously inside the Express process).
- Persistent encrypted storage for GitHub OAuth tokens (tokens currently live in server process memory keyed by an `HttpOnly` session cookie).
- Integration and end-to-end test suites (Playwright / React Testing Library), ESLint, and Prettier configurations.
- Support for additional Git hosting providers (GitLab, Gitea, Bitbucket).

---

## Screenshots

> **No application UI screenshots are currently committed to this repository.**
>
> Two decorative brand illustrations exist in `src/assets/images/` for the public landing page (`hero_maintainer_network_1798079941050.jpg` and `workflow_automation_surface_1798079939424.jpg`), which are intentionally not presented here as product screenshots.

### How Maintainers Can Add Screenshots

1. Create a `docs/screenshots/` directory.
2. Run MaintainerOS locally, import a public repository, and capture clean desktop (`1440×900`) and mobile screenshots of key views (for example: `overview.png`, `issues.png`, `pull-requests.png`, `analytics.png`).
3. Ensure no private repository names, personal emails, or tokens are visible in the captures.
4. Embed them in this section using relative repository paths, e.g.:
   `![MaintainerOS Overview](docs/screenshots/overview.png)`

---

## Technology Stack

Only technologies present in `package.json`, source files, and repository configuration are listed below.

| Layer | Technology | Version (from `package.json`) |
| --- | --- | --- |
| UI Framework | React | `^19.0.1` |
| Language | TypeScript | `^7.0.2` |
| Styling | Tailwind CSS (`@tailwindcss/vite`) | `^4.3.3` |
| Icons | `lucide-react` | `^0.546.0` |
| Charts | Recharts | `^3.11.3` |
| Bundler / Dev Middleware | Vite (`@vitejs/plugin-react`) | `^8.3.0` |
| Backend Runtime & API | Express + `tsx` + `cookie-parser` | `^4.21.2` / `^4.21.0` / `^1.4.7` |
| Validation | Zod | `^4.6.7` |
| Database | PostgreSQL (`pg`) | `^8.23.1` |
| ORM & Schema Push | Drizzle ORM + `drizzle-kit` | `^0.45.4` / `^0.31.11` |
| Workspace Auth | Firebase Auth (`firebase`) + Firebase Admin (`firebase-admin`) | `^13.5.1` / `^14.7.0` |
| Optional Gemini AI SDK | `@google/genai` | `^2.4.0` |
| Package Manager | Bun (`bun.lock`) | `1.4.5` |
| Unit Testing | Vitest (`bun test` / `bun run test`) | `^5.1.2` |
| Containerization & CI | Docker, Docker Compose, GitHub Actions | `node:22-alpine` + `oven/bun:1-alpine`, `postgres:16-alpine` |

---

## Architecture

MaintainerOS runs as a unified full-stack TypeScript application served by `server.ts` on port `3000`. In development, Express mounts Vite middleware (`middlewareMode: true`); in production (`NODE_ENV=production`), Express serves the built assets from `dist/`.

```mermaid
flowchart LR
  Browser["React 19 SPA (Vite / dist)"] -->|"Bearer Firebase ID Token"| API["Express API (/api/v1/*)"]
  Browser -->|"Popup OAuth Flow"| GHOAuth["GitHub OAuth"]
  GHOAuth -->|"GET /auth/callback"| OAuthRoute["Express OAuth Handler"]
  OAuthRoute -->|"HttpOnly Session Cookie"| MemStore["In-Memory Session & State Store"]
  API --> AuthMW["requireAuth (firebase-admin)"]
  API --> Sync["GitHub Sync & Intelligence Engine"]
  GH["GitHub REST API"] <--> Sync
  GH -->|"POST /api/webhooks/github"| Webhook["HMAC-SHA256 Verifier & Idempotency"]
  Webhook --> DB[("PostgreSQL (Drizzle ORM)")]
  Webhook --> Sync
  Sync --> Intel["Issue, PR, Analytics & Automation Engines"]
  Intel --> DB
  API --> DB
  API -.->|"Explicit Consent Only"| AI["Optional AI Adapters (Gemini / OpenAI / Anthropic / Ollama)"]
```

### Database Schema

`src/db/schema.ts` defines 14 normalized PostgreSQL tables:

- `users` — Authenticated workspace accounts (keyed by Firebase `uid`), notification preferences, and GitHub profile metadata.
- `repositories` — Connected GitHub repositories, sync state, root documentation checks, staleness thresholds, review rules JSON, and recent commits.
- `repository_syncs` — Per-sync audit log capturing trigger type, status, synced entity counts, remaining GitHub rate-limit quota, and errors.
- `issues` — Synced issues with deterministic category, urgency, rationale, missing-info flags, duplicate match details, label recommendations, and optional AI summaries.
- `pull_requests` — Synced pull requests with diff stats, changed filenames, CI status, risk level/reasons, suggested reviewers, and summaries.
- `contributors` — Per-repository non-bot contributor counts and onboarding status.
- `releases` — Synced releases, breaking-change excerpts, editable draft notes, and release readiness checklists.
- `automations` & `automation_executions` — Configured trigger-action rules and execution logs.
- `notifications` — Deduplicated in-app alerts keyed by unique `dedupe_key`.
- `ai_provider_configs` — Active AI provider, model, external consent flag, timeout, and cumulative token/request counters.
- `audit_logs` — Security and maintainer action trail.
- `webhook_events` — Delivery-ID deduplicated webhook log with payload SHA-256 hash.
- `github_sessions` — Encrypted GitHub OAuth access tokens (`AES-256-GCM`) keyed by SHA-256 hashed cookie tokens (active when `TOKEN_ENCRYPTION_KEY` is configured).

Additional documentation: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/TECHNICAL_AUDIT.md`](docs/TECHNICAL_AUDIT.md), [`docs/SECURITY_REVIEW.md`](docs/SECURITY_REVIEW.md), [`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md), [`docs/TESTING.md`](docs/TESTING.md), [`docs/ROADMAP.md`](docs/ROADMAP.md), and [`docs/IMPLEMENTATION_REPORT.md`](docs/IMPLEMENTATION_REPORT.md).

---

## Project Structure

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.md            # Bug report template
│   │   ├── feature_request.md       # Feature request template
│   │   └── good_first_issue.md      # Starter contributor task template
│   ├── PULL_REQUEST_TEMPLATE.md     # PR verification checklist
│   └── workflows/
│       └── ci.yml                   # GitHub Actions CI (lint, test, build, audit, docker)
├── docs/
│   ├── ARCHITECTURE.md              # System architecture & 14-table overview
│   ├── architecture.md              # Original ER Mermaid diagram
│   ├── DEMO_GUIDE.md                # Step-by-step evaluation demo walkthrough
│   ├── IMPLEMENTATION_REPORT.md     # Audit changes, test results & limitations
│   ├── openapi.yaml                 # OpenAPI 3.1 API specification (partial)
│   ├── ROADMAP.md                   # Completed, near-term & planned work
│   ├── SECURITY_REVIEW.md           # Security controls, evidence & limitations
│   ├── TECHNICAL_AUDIT.md           # Subsystem readiness classification
│   └── TESTING.md                   # Test commands, coverage & manual checks
├── src/
│   ├── assets/images/               # Generated landing page illustrations (not screenshots)
│   ├── components/
│   │   ├── ContributorsAndAnalyticsViews.tsx
│   │   ├── DocsAndPrivacyView.tsx
│   │   ├── GitHubConnectButton.tsx
│   │   ├── IssuesView.tsx
│   │   ├── LandingPage.tsx
│   │   ├── OverviewView.tsx
│   │   ├── PullRequestsView.tsx
│   │   ├── ReleasesAutomationsNotificationsSettingsViews.tsx
│   │   └── RepositoriesView.tsx
│   ├── db/
│   │   ├── drizzle.config.ts        # Drizzle Kit PostgreSQL config
│   │   ├── index.ts                 # Lazy pg.Pool, health check & graceful close
│   │   ├── repository.ts            # User upsert, starter automations, audit logging
│   │   └── schema.ts                # Normalized 14-table PostgreSQL schema
│   ├── lib/
│   │   ├── firebase.ts              # Client Firebase Auth + authFetch helper
│   │   ├── firebase-admin.ts        # Server Firebase ID token verifier
│   │   ├── oauthOrigin.ts           # Strict same-origin postMessage check
│   │   └── releaseNotes.ts          # Shared pure release notes generator
│   ├── middleware/
│   │   └── auth.ts                  # Express requireAuth Bearer middleware
│   ├── server/
│   │   ├── crypto.ts                # AES-256-GCM encryption & SHA-256 token hashing
│   │   ├── github/
│   │   │   ├── client.ts            # Retry/backoff/ETag GitHub REST client
│   │   │   └── sync.ts              # Locked repository sync pipeline
│   │   ├── intelligence/
│   │   │   ├── ai.ts                # Optional AI provider adapter & injection guard
│   │   │   ├── analytics.ts         # Documented health metric formulas & CSV serializer
│   │   │   ├── automations.ts       # Pure evaluator & deduplicated notification emitter
│   │   │   ├── issues.ts            # Categorization, duplicate & missing-info engine
│   │   │   └── pullRequests.ts      # PR risk, missing test/desc & reviewer engine
│   │   ├── logger.ts                # Structured JSON logger with secret redaction
│   │   ├── oauthHelpers.ts          # OAuth state/nonce, memory fallback & HMAC verifier
│   │   ├── security.ts              # Rate limiter, ownership, SSRF & webhook parsers
│   │   └── sessionStore.ts          # Encrypted PostgreSQL session store + fallback
│   ├── App.tsx                      # Auth gate, responsive shell, sidebar routing
│   ├── index.css                    # Tailwind CSS v4 tokens & typography
│   ├── main.tsx                     # React root mount
│   └── types.ts                     # Shared frontend TypeScript interfaces
├── tests/
│   ├── intelligence.test.ts         # Issue, PR, analytics & webhook tests (9)
│   ├── reliability-and-api.test.ts  # Crypto, retries, releases, automations & API (13)
│   └── security-and-auth.test.ts    # Auth, ownership, SSRF, OAuth & schema tests (15)
├── .dockerignore                    # Excludes .env, node_modules, dist, .git
├── .env.example                     # Complete environment variable placeholder template
├── bun.lock                         # Committed Bun lockfile (sole lockfile)
├── CHANGELOG.md                     # Release history
├── CODE_OF_CONDUCT.md               # Community code of conduct
├── CONTRIBUTING.md                  # Contribution guidelines
├── docker-compose.yml               # Local PostgreSQL + app composition
├── Dockerfile                       # Multi-stage Node 22 Alpine container image
├── firebase-applet-config.json      # Public Firebase Web SDK project config
├── index.html                       # Vite HTML entry point
├── LICENSE                          # Apache License 2.0
├── metadata.json                    # App metadata manifest
├── package.json                     # Dependencies and scripts
├── README.md                        # Project documentation (this file)
├── SECURITY.md                      # Vulnerability reporting policy
├── server.ts                        # Express server, OAuth, webhooks & /api/v1 routes
├── tsconfig.json                    # TypeScript compiler configuration
└── vite.config.ts                   # Vite plugins, aliases, and HMR config
```

---

## Installation and Setup

### Prerequisites

- **Bun 1.4.5+** (standard package manager matching `bun.lock`) and **Node.js 22+** (runtime for `server.ts` / `tsx`)
- **PostgreSQL 16+** (or Docker / Docker Compose)
- A **Firebase project** with Google Sign-In enabled (configured in `firebase-applet-config.json`)

### 1. Clone the Repository

```bash
git clone https://github.com/Saketsasanka30/MaintainerOS.git
cd MaintainerOS
```

### 2. Install Dependencies

MaintainerOS standardizes on **Bun** with the committed `bun.lock` lockfile across local development, Docker builds, and GitHub Actions CI:

```bash
bun install --frozen-lockfile
```

### 3. Configure Environment Variables

Copy the complete template and populate your PostgreSQL and optional GitHub/AI settings:

```bash
cp .env.example .env
```

All runtime, database, GitHub, and optional AI variables are documented in `.env.example` and in [Environment Variables](#environment-variables) below. Never commit `.env` or real credentials.

### 4. Start PostgreSQL

Start your local PostgreSQL instance, or launch only the database service via Docker Compose:

```bash
docker compose up -d postgres
```

> **Note:** When running the full stack via `docker compose up --build`, provide a strong `SQL_PASSWORD` in `.env` (or your environment) before starting any non-local deployment.

### 5. Push the Database Schema

`src/db/drizzle.config.ts` uses `drizzle-kit` with `SQL_HOST`, `SQL_DB_NAME`, and `SQL_ADMIN_USER`/`SQL_ADMIN_PASSWORD` (falling back to `SQL_USER`/`SQL_PASSWORD` for single-role local setups):

```bash
bunx drizzle-kit push --config=src/db/drizzle.config.ts
```

Note that `src/db/drizzle.config.ts` sets `ssl: false`. For managed remote PostgreSQL databases requiring TLS, configure SSL appropriately before pushing.

### 6. Start the Development Server

```bash
bun run dev
```

This runs `tsx server.ts`, starting Express with Vite middleware on `http://localhost:3000`. Verify liveness at:

- `http://localhost:3000/health` → `{"status":"ok","service":"MaintainerOS"}`
- `http://localhost:3000/ready` → `{"status":"ready","service":"MaintainerOS"}`

### 7. Run Tests

```bash
bun test
```

You can also run the Vitest runner directly with `bun run test`. The test suite covers issue intelligence, PR risk analysis, analytics formulas, CSV escaping, repository validation, authentication middleware, authorization, rate limiting, OAuth state/CSRF, webhook validation, SSRF protection, and Drizzle schema invariants.

### 8. Create a Production Build

```bash
bun run build
NODE_ENV=production bun run start
```

`bun run build` outputs the frontend bundle to `dist/`, and `bun run start` executes `tsx server.ts` serving both `/api/v1/*` and the compiled SPA.

---

## Environment Variables

See [`.env.example`](.env.example) for the starter template. Variables below are verified directly against `process.env` reads in `server.ts`, `src/db/*`, `src/server/*`, and `vite.config.ts`.

### Application & Runtime

| Variable | Purpose | Required | Example Value |
| --- | --- | --- | --- |
| `PORT` | HTTP listen port for Express (`server.ts`) | Optional (default `3000`) | `3000` |
| `NODE_ENV` | Set to `production` to serve built `dist/` assets | Optional | `production` |
| `APP_URL` | Public base URL used to construct the GitHub OAuth `redirect_uri` and strict `Origin` check | Required for OAuth / CSRF checks (defaults to `http://localhost:3000`) | `https://your-domain.example.com` |
| `DISABLE_HMR` | Disables Vite HMR and file watching when set to `true` (`vite.config.ts`) | Optional | `false` |

### PostgreSQL Database

| Variable | Purpose | Required | Example Value |
| --- | --- | --- | --- |
| `SQL_HOST` | PostgreSQL hostname or Unix socket directory | Required | `localhost` |
| `SQL_DB_NAME` | PostgreSQL database name | Required | `maintaineros` |
| `SQL_USER` | Runtime database user (`src/db/index.ts`) | Required | `maintaineros` |
| `SQL_PASSWORD` | Runtime database password (`src/db/index.ts`) | Required | `your_db_password_here` |
| `SQL_ADMIN_USER` | Schema migration user (`src/db/drizzle.config.ts`; falls back to `SQL_USER`) | Optional | `postgres` |
| `SQL_ADMIN_PASSWORD` | Schema migration password (`src/db/drizzle.config.ts`; falls back to `SQL_PASSWORD`) | Optional | `your_admin_password_here` |

### GitHub Integration

| Variable | Purpose | Required | Example Value |
| --- | --- | --- | --- |
| `GITHUB_CLIENT_ID` | GitHub OAuth App Client ID | Optional (required for GitHub OAuth) | `Iv1.0000000000000000` |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth App Client Secret | Optional (required for GitHub OAuth) | `your_github_client_secret` |
| `GITHUB_WEBHOOK_SECRET` | HMAC-SHA256 secret verifying `X-Hub-Signature-256` on `/api/webhooks/github` | Optional (endpoint returns `501` if unset) | `your_webhook_secret` |
| `GITHUB_TOKEN` | Server-side fallback GitHub token for higher public REST API rate limits (never sent to browsers) | Optional | `ghp_placeholder_token` |
| `TOKEN_ENCRYPTION_KEY` | 32-byte key (base64 or 64-char hex) enabling AES-256-GCM encrypted PostgreSQL storage for GitHub OAuth tokens (`openssl rand -base64 32`). Falls back to ephemeral memory storage when unset. | Recommended for production | `<32-byte-base64-key>` |

### Optional AI Providers (Server-Side Only)

| Variable | Purpose | Required | Example Value |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Enables the `gemini` adapter via `@google/genai` Interactions API | Optional | `your_gemini_api_key` |
| `OPENAI_API_KEY` | Enables the `openai` adapter | Optional | `your_openai_api_key` |
| `ANTHROPIC_API_KEY` | Enables the `anthropic` adapter | Optional | `your_anthropic_api_key` |
| `OLLAMA_BASE_URL` | Base URL for a self-hosted Ollama instance (`ollama` adapter) | Optional | `http://ollama:11434` |

> **Firebase Configuration:** Client and server Firebase initialization read `firebase-applet-config.json` directly via static JSON import (`src/lib/firebase.ts` and `src/lib/firebase-admin.ts`). Replace this file with your own Firebase project's web configuration when self-hosting.

---

## GitHub Integration

MaintainerOS supports three ways to interact with GitHub:

1. **Unauthenticated Public Sync (No setup required):** Import any public repository as `owner/repo`. Uses GitHub's public REST API limit (60 requests/hour per IP, or higher if `GITHUB_TOKEN` is set server-side).
2. **GitHub OAuth 2.0 (Implemented):** Enables browsing personal/org/private repositories, raises rate limits to 5,000 requests/hour, and allows pushing explicitly approved labels back to GitHub.
3. **GitHub Webhooks (Implemented):** Triggers automatic background repository syncs on push, issue, PR, release, or check events.

> **GitHub App Setup:** A GitHub App installation flow is **not** currently implemented; MaintainerOS currently uses a standard GitHub OAuth App.

### Setting Up a GitHub OAuth App

1. Open [GitHub Developer Settings](https://github.com/settings/developers) and create a new **OAuth App**.
2. Set the **Authorization callback URL** to:
   `<APP_URL>/auth/callback`
   (For local development: `http://localhost:3000/auth/callback`). The exact callback URL for the running deployment is also displayed inside **Settings** in the app.
3. Copy the generated Client ID and Client Secret into `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.
4. Requested OAuth scopes (`server.ts`):
   - `read:user` — Read GitHub username and avatar.
   - `user:email` — Read account email.
   - `public_repo` — Access public repository data and apply explicitly approved labels.

Reference: [Authorizing OAuth apps — GitHub Docs](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps).

### Configuring Webhooks

1. In your GitHub repository or organization, navigate to **Settings → Webhooks → Add webhook**.
2. Set **Payload URL** to `<APP_URL>/api/webhooks/github`.
3. Set **Content type** to `application/json`.
4. Generate a random secret and set it both in GitHub and in the server's `GITHUB_WEBHOOK_SECRET` environment variable.
5. Select relevant events (for example: `issues`, `pull_request`, `release`, `push`, `check_run`, `workflow_run`).

Every incoming delivery is validated with constant-time HMAC-SHA256 verification over the raw request body (`verifyGitHubWebhookSignature`) and deduplicated by `X-GitHub-Delivery` inside the `webhook_events` table.

Reference: [Validating webhook deliveries — GitHub Docs](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries).

---

## Usage Guide

1. **Sign In:** Open the application landing page and click **Open Workspace** (or **Sign in to Workspace**) to authenticate via Google Sign-In (Firebase Auth). Public **Docs** and **Privacy** views are accessible before signing in.
2. **Import Repositories:** Open **Repositories**, enter a public repository such as `vitejs/vite`, `expressjs/express`, or `drizzle-team/drizzle-orm` (or click **Connect GitHub** in **Settings** first to browse your own repositories), and click **Import Repository**.
3. **View Repository Activity:** Visit **Overview** for connected repository counts, open issues needing attention, pending PR reviews, documentation completeness, and recent sync history. Click any repository name to open **Repository Details**, inspect recent commits and root docs status, or adjust `staleIssueDays` and `stalePrDays`.
4. **Manage Issues:** Open **Issues**, filter by state (`Open`, `Closed`, `All`), repository, category, or search term. Select an issue to inspect its classification rationale, duplicate confidence signals, missing information, and suggested maintainer. Click **Approve recommended labels** (audit-logged; applies to GitHub if OAuth is connected with write permission) or **Generate summary**.
5. **Inspect Pull Requests:** Open **Pull Requests** to review open, merged, or closed PRs alongside CI status, diff stats, risk reasons, missing test/description flags, and suggested reviewers. Click **Summarize PR** for a deterministic or opt-in AI summary.
6. **Review Contributors & Analytics:** Open **Contributors** to view activity counts and beginner-friendly issues. Open **Analytics** to inspect formula-backed health metrics, switch date ranges (`30d`–`365d`), filter by repository, and download **CSV** or **JSON** exports.
7. **Manage Releases:** Open **Releases** to track synced tags, toggle release readiness checklist items, and generate/edit draft release notes from merged PRs.
8. **Configure Automations & Notifications:** Open **Automations** to create, pause/enable, toggle **Dry Run / Go Live**, or manually execute workflow rules and inspect execution logs. Open **Notifications** to review and mark alerts read.
9. **Manage Settings & AI Consent:** Open **Settings** to connect/disconnect GitHub OAuth, select the AI provider (defaulting to the local deterministic engine), grant or revoke external content-sharing consent, review audit logs, or permanently delete workspace data.

---

## Development Guide

### Available Scripts (`package.json`)

| Command | Action |
| --- | --- |
| `bun run dev` | Starts Express + Vite dev middleware via `tsx server.ts` on port `3000` |
| `bun run build` | Builds the React SPA into `dist/` via `vite build` |
| `bun run start` | Runs the server via `tsx server.ts` |
| `bun run preview` | Serves the Vite production build preview (`vite preview`) |
| `bun run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `bun test` / `bun run test` | Runs unit tests (Bun test runner or Vitest) |
| `bun run clean` | Removes `dist/` and `server.js` |

### Code Organization & Formatting

- Server API routes live in `server.ts`, mounted under `/api/v1` with Zod input validation and `requireAuth`.
- Pure intelligence modules live in `src/server/intelligence/` and security helpers in `src/server/security.ts` so they can be unit tested directly without a database or network.
- Database schema and query helpers live in `src/db/`.
- React components live in `src/components/` with shared types in `src/types.ts`.
- **Linting & Formatting:** `bun run lint` currently executes TypeScript type checking (`tsc --noEmit`). ESLint and Prettier are not currently installed or configured in this repository; please match existing TypeScript and Tailwind conventions.

### API Documentation

A starter OpenAPI 3.1 specification is located at [`docs/openapi.yaml`](docs/openapi.yaml), and architecture/ER diagrams are located at [`docs/architecture.md`](docs/architecture.md).

---

## Contribution Guidelines

Contributions are welcome. Please review [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) before opening a pull request.

1. **Fork** the repository on GitHub.
2. **Create a feature branch:**
   ```bash
   git checkout -b feat/your-feature-name
   ```
3. **Make focused changes**, adding unit tests in `tests/` for any new intelligence rules, analytics formulas, or security helpers.
4. **Verify before pushing:**
   ```bash
   bun run lint
   bun test
   bun run build
   ```
5. **Update documentation** (`README.md`, `docs/openapi.yaml`, or `docs/architecture.md`) when adding endpoints, env vars, or behavior.
6. **Open a Pull Request** using [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md).

Issues labeled `good first issue`, `help wanted`, and `documentation` are recommended starting points for new contributors.

---

## Roadmap

### Completed

- Full-stack Express + React 19 + TypeScript + Vite 8 application with health/readiness endpoints (`/health`, `/ready`).
- Normalized 13-table PostgreSQL schema with Drizzle ORM and atomic user sync.
- Firebase Authentication (Google Sign-In) with server-side ID token verification and tenant-isolated `/api/v1/*` routes.
- Popup-based GitHub OAuth 2.0 flow with browser-bound CSRF state verification and unauthenticated public repo import.
- Rate-limit-aware GitHub repository sync pipeline and HMAC-SHA256 idempotent webhook receiver.
- Deterministic Issue Intelligence, Duplicate Detection, Pull Request Risk Analysis, Contributor Onboarding, Health Analytics (with CSV/JSON export), Release Checklists/Drafts, Dry-Run Automations, Deduplicated Notifications, and Audit Logging.
- Provider-independent optional AI adapter (local deterministic default + consent-gated Gemini, OpenAI, Anthropic, and Ollama adapters).
- Unit test suites (`tests/intelligence.test.ts` and `tests/security-and-auth.test.ts`), non-root Bun-enabled Dockerfile, aligned `docker-compose.yml`, least-privilege GitHub Actions CI workflow (typecheck, tests, build, dependency audit, and secret scan), and community templates.

### In Progress

- Expanding `docs/openapi.yaml` to cover all implemented `/api/v1/*`, OAuth, and repository sub-routes.
- Adding real application UI screenshots under `docs/screenshots/`.

### Planned

- GitHub App installation flow with granular least-privilege repository selection.
- Persistent encrypted storage for GitHub OAuth tokens and distributed rate limiting.
- Background job queue (e.g., BullMQ + Redis) for webhook-triggered syncs and scheduled digests.
- GraphQL GitHub API support and conditional ETag request caching.
- First-response time and contributor retention cohort analytics.
- In-app UI for editing per-repository `reviewRulesJson`.
- Integration and end-to-end test suites (Playwright / React Testing Library), ESLint, and Prettier.
- Support for additional Git hosting providers beyond GitHub.

---

## Security

Please review [`SECURITY.md`](SECURITY.md) for the full vulnerability disclosure policy.

- **Responsible Disclosure:** Do not open public GitHub issues for security vulnerabilities. Report suspected issues privately through GitHub Private Vulnerability Reporting or your deployment's designated security contact.
- **Secret Management:** All OAuth secrets, webhook secrets, database credentials, and AI API keys stay strictly server-side in `process.env`. Never commit `.env` files or real tokens.
- **Authentication & Authorization:** Every `/api/v1/*` endpoint verifies a Firebase ID token via `firebase-admin` and scopes database reads/writes strictly to the authenticated user.
- **Webhook & OAuth Protection:** Webhooks validate `X-Hub-Signature-256` with `crypto.timingSafeEqual` and deduplicate by `X-GitHub-Delivery`. OAuth popups use single-use browser-bound CSRF state nonces, `HttpOnly; Secure; SameSite=None` cookies, exact `Origin` checks on logout, and strict same-origin `postMessage` validation.
- **Data Handling & AI Safety:** Queries use Drizzle ORM parameterization. External AI summarization is opt-in only, wraps repository text inside `<untrusted_repository_content>` tags, and sends `store: false` on Gemini Interactions API requests. Users can disconnect repositories or permanently delete their workspace data at any time.
- **Known Self-Hosting Caveats:** When `TOKEN_ENCRYPTION_KEY` is unset, GitHub OAuth sessions fall back to bounded in-memory storage (reset on server restart). Mutation rate-limit buckets and per-repository sync locks are also in-process. An upstream moderate advisory in `drizzle-kit` → `@esbuild-kit/core-utils` → `esbuild@~0.18.20` affects only the migration dev CLI, not the runtime server. Browser E2E tests (Playwright) are not yet installed.

---

## License

MaintainerOS is licensed under the **Apache License 2.0**. See [`LICENSE`](LICENSE) for the full license text.

---

## Community

- **Repository:** [`Saketsasanka30/MaintainerOS`](https://github.com/Saketsasanka30/MaintainerOS)
- **Issues & Bug Reports:** [GitHub Issues](https://github.com/Saketsasanka30/MaintainerOS/issues)
- **Pull Requests:** [GitHub Pull Requests](https://github.com/Saketsasanka30/MaintainerOS/pulls)
- **Discussions:** [GitHub Discussions](https://github.com/Saketsasanka30/MaintainerOS/discussions) *(if enabled on the repository)*
- **Contribution Guidelines:** [`CONTRIBUTING.md`](CONTRIBUTING.md)
- **Code of Conduct:** [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- **Security Policy:** [`SECURITY.md`](SECURITY.md)
- **Changelog:** [`CHANGELOG.md`](CHANGELOG.md)

MaintainerOS is an independent open-source project and is not affiliated with or endorsed by OpenAI, GitHub, or any third-party AI provider.
