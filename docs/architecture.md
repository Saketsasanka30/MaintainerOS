# MaintainerOS Architecture

## System Overview

```mermaid
flowchart LR
  Browser[React SPA] -->|Bearer Token| API[Express API /api/v1]
  Browser -->|Popup OAuth| GHAuth[GitHub OAuth]
  GHAuth -->|/auth/callback| API
  GH[GitHub REST API] <--> Sync[Sync & Intelligence Engine]
  GH -->|POST /api/webhooks/github| Webhook[HMAC Verifier]
  Webhook --> DB[(PostgreSQL)]
  API --> Sync
  Sync --> DB
  API --> DB
  API -.->|Opt-in Consent| AI[Optional AI Providers]
```

## Database Entity Relationships

```mermaid
erDiagram
  users ||--o{ repositories : owns
  users ||--o{ automations : defines
  users ||--o{ notifications : receives
  users ||--o{ audit_logs : records
  repositories ||--o{ repository_syncs : logs
  repositories ||--o{ issues : tracks
  repositories ||--o{ pull_requests : tracks
  repositories ||--o{ contributors : indexes
  repositories ||--o{ releases : tracks
  automations ||--o{ automation_executions : produces
```

## GitHub Sync & Webhook Lifecycle

1. Manual import, manual sync, or verified HMAC-SHA256 webhook triggers `syncRepositoryFromGitHub`.
2. Repository metadata, root docs presence, issues, pull requests, contributors, releases, and recent commits are fetched with bounded enrichment budgets to respect GitHub rate limits.
3. Deterministic engines classify issues, compute duplicate similarity, flag missing information, evaluate PR risk against review rules, and record human-readable explanations.
4. Enabled automations run safely (defaulting to dry-run mode) and create deduplicated in-app notifications when live alerts are enabled.
