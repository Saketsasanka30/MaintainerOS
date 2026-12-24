# MaintainerOS — Demo Guide

This guide walks evaluators and first-time maintainers through a complete real-data demonstration of MaintainerOS in under 10 minutes — without requiring paid AI keys or GitHub OAuth secrets.

## Prerequisites
- Running MaintainerOS instance (local via `bun run dev` or Docker Compose, or the hosted preview).
- A Google account for workspace sign-in (Firebase Auth).
- Internet access for real GitHub public REST API calls.

## Step-by-Step Walkthrough

### 1. Public Landing, Docs & Privacy (Unauthenticated)
1. Open the application root URL.
2. Verify the landing page clearly explains MaintainerOS's mission, deterministic-first approach, and safety boundaries.
3. Click **Docs** and **Privacy** to confirm documentation and privacy disclosures are publicly accessible before sign-in.

### 2. Sign In to Workspace
1. Click **Open Workspace** and complete Google Sign-In.
2. Confirm navigation renders **Overview**, **Repositories**, **Issues**, **Pull Requests**, **Contributors**, **Analytics**, **Releases**, **Automations**, **Notifications**, **Settings**, **Docs**, and **Privacy**.

### 3. Import a Real Public GitHub Repository
1. Open **Repositories**.
2. Enter a real public repository (for example `vitejs/vite` or `expressjs/express` or `Saketsasanka30/MaintainerOS`) and click **Import Repository**.
3. Wait for sync completion and inspect the confirmation message showing real synced issue and PR counts.
4. Click **Details** to verify root documentation presence (`README`, `CONTRIBUTING`, `SECURITY`, `CODE_OF_CONDUCT`, `LICENSE`), recent commits, and sync log with remaining GitHub API rate limit.

### 4. Inspect Issue Intelligence & Duplicate Detection
1. Open **Issues**.
2. Filter by state (`Open`), repository, or category (`Bug`, `Security`, `Documentation`, etc.).
3. Select an issue to inspect:
   - Category classification and explicit rationale.
   - Urgency level and missing information prompts (repro steps, environment, expected/actual behavior).
   - Duplicate candidate matches with token-overlap confidence.
   - Recommended labels and suggested maintainer.
4. Click **Approve recommended labels** (audit-logged locally; also pushed to GitHub if OAuth is connected with write permission).
5. Click **Generate summary** using the default **Built-in Deterministic Engine** (zero API cost, zero outbound network call).

### 5. Review Pull Request Intelligence
1. Open **Pull Requests**.
2. Select an open PR to view diff stats (or `Unavailable` when rate-limit budget skips deep enrichment), CI check-run status, risk level with exact reasons, missing description/test flags, and suggested reviewers.

### 6. Explore Contributors & Health Analytics
1. Open **Contributors** to view synced non-bot contributors, merged PRs, issues, and open beginner-friendly issues.
2. Open **Analytics** to inspect the 8 formula-backed metrics, date-range selector (`30d`–`365d`), Recharts visualizations, and download **CSV** or **JSON** exports.

### 7. Prepare Release Notes (Human-in-the-Loop)
1. Open **Releases**.
2. Check off items on the release readiness checklist (persisted to PostgreSQL).
3. Click **Generate draft notes**, edit the generated markdown, and click **Save draft**. Verify MaintainerOS reminds you that releases are never published automatically.

### 8. Execute an Automation in Safe Dry-Run Mode
1. Open **Automations**.
2. Create a rule (e.g., *Triage unlabeled bugs*, trigger `issue.label_recommendation`) with **Start in safe dry-run mode** checked.
3. Click **Run** and verify an execution log appears prefixed with `[Dry run]` without generating noisy notifications.

### 9. Inspect Security & Governance Settings
1. Open **Settings**.
2. Review GitHub OAuth permission explanations (`read:user`, `user:email`, `public_repo`), the exact callback URL, and **Session token storage** mode (`Encrypted in PostgreSQL` vs. `In-memory (ephemeral)`).
3. Confirm external AI consent is disabled by default.
4. Scroll to **Recent security & audit log** to verify every import, sync, label approval, and automation change was recorded.

## Screenshots to Capture Manually for Evaluations
Because headless browsers are not installed in this container, capture these real desktop (`1440×900`) and mobile screenshots manually after importing a public repository:
1. `docs/screenshots/overview.png` — Dashboard overview with synced repo KPIs and recent sync history.
2. `docs/screenshots/issues.png` — Issue detail pane displaying category rationale, duplicate signal, and missing info.
3. `docs/screenshots/pull-requests.png` — PR risk flags, CI status, and suggested reviewers.
4. `docs/screenshots/analytics.png` — Formula-backed health metrics and charts.
5. `docs/screenshots/automations.png` — Dry-run execution history.
6. `docs/screenshots/settings.png` — OAuth permission breakdown, storage mode, AI consent, and audit log.
