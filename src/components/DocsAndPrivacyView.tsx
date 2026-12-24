import { ArrowLeft } from 'lucide-react';

interface DocsAndPrivacyViewProps {
  mode: 'docs' | 'privacy';
  onBack?: () => void;
  showBackButton?: boolean;
}

export function DocsAndPrivacyView({ mode, onBack, showBackButton = false }: DocsAndPrivacyViewProps) {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-6 py-8">
      {showBackButton && onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-[#93A0B8] hover:text-[#E6EBF5] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to overview</span>
        </button>
      )}

      {mode === 'docs' ? (
        <div className="space-y-8">
          <header className="border-b border-[#1E2638] pb-6">
            <p className="text-xs text-[#22D3EE]">Documentation · Apache-2.0</p>
            <h1 className="mt-2 font-display text-3xl font-semibold text-[#E6EBF5]">
              MaintainerOS Architecture & Reference
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#93A0B8]">
              Technical overview of the implemented repository intelligence stack, GitHub sync
              pipeline, REST endpoints, and self-hosting steps.
            </p>
          </header>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-[#E6EBF5]">01. System Architecture</h2>
            <p className="text-sm leading-relaxed text-[#93A0B8]">
              The application runs as a full-stack TypeScript service with Express serving REST API
              routes under <code className="font-mono text-[#E6EBF5]">/api/v1</code>, popup-based
              GitHub OAuth callbacks under <code className="font-mono text-[#E6EBF5]">/auth/callback</code>,
              HMAC-verified GitHub webhooks at{' '}
              <code className="font-mono text-[#E6EBF5]">/api/webhooks/github</code>, and the React
              single-page interface backed by PostgreSQL via Drizzle ORM.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-[#E6EBF5]">02. Deterministic Intelligence</h2>
            <p className="text-sm leading-relaxed text-[#93A0B8]">
              Issue categorization, multi-signal duplicate detection (Jaccard title and body token
              overlap plus shared labels), missing reproduction checks, urgency estimation, pull
              request risk flags, and reviewer suggestions run locally with zero external API keys.
              Every recommendation stores its human-readable rationale in PostgreSQL.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-[#E6EBF5]">03. Versioned REST API</h2>
            <div className="overflow-x-auto rounded-lg border border-[#1E2638] bg-[#0F131C]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#1E2638] text-[#93A0B8]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Endpoint</th>
                    <th className="px-4 py-3 font-medium">Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2638] font-mono text-[#E6EBF5]">
                  <tr><td className="px-4 py-2.5">GET /api/v1/overview</td><td className="px-4 py-2.5 font-sans text-[#93A0B8]">Dashboard summary & attention items</td></tr>
                  <tr><td className="px-4 py-2.5">POST /api/v1/repositories</td><td className="px-4 py-2.5 font-sans text-[#93A0B8]">Import and sync a real GitHub repository</td></tr>
                  <tr><td className="px-4 py-2.5">POST /api/v1/repositories/:id/sync</td><td className="px-4 py-2.5 font-sans text-[#93A0B8]">Trigger manual repository sync</td></tr>
                  <tr><td className="px-4 py-2.5">GET /api/v1/issues</td><td className="px-4 py-2.5 font-sans text-[#93A0B8]">List triaged issues with filters</td></tr>
                  <tr><td className="px-4 py-2.5">POST /api/v1/issues/:id/approve-labels</td><td className="px-4 py-2.5 font-sans text-[#93A0B8]">Approve recommended labels (with optional GitHub write)</td></tr>
                  <tr><td className="px-4 py-2.5">GET /api/v1/pull-requests</td><td className="px-4 py-2.5 font-sans text-[#93A0B8]">List PR risk, CI status, and reviewer recommendations</td></tr>
                  <tr><td className="px-4 py-2.5">GET /api/v1/contributors</td><td className="px-4 py-2.5 font-sans text-[#93A0B8]">Contributor activity and beginner-friendly issues</td></tr>
                  <tr><td className="px-4 py-2.5">GET /api/v1/analytics</td><td className="px-4 py-2.5 font-sans text-[#93A0B8]">Documented repository health metrics & CSV export</td></tr>
                  <tr><td className="px-4 py-2.5">GET /api/v1/releases</td><td className="px-4 py-2.5 font-sans text-[#93A0B8]">Release history, checklists, and editable draft notes</td></tr>
                  <tr><td className="px-4 py-2.5">GET /api/v1/automations</td><td className="px-4 py-2.5 font-sans text-[#93A0B8]">Automation rules and execution history</td></tr>
                  <tr><td className="px-4 py-2.5">POST /api/webhooks/github</td><td className="px-4 py-2.5 font-sans text-[#93A0B8]">HMAC-SHA256 verified idempotent webhook receiver</td></tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-[#E6EBF5]">04. Self-Hosting</h2>
            <p className="text-sm leading-relaxed text-[#93A0B8]">
              MaintainerOS includes <code className="font-mono text-[#E6EBF5]">Dockerfile</code>,{' '}
              <code className="font-mono text-[#E6EBF5]">docker-compose.yml</code>,{' '}
              <code className="font-mono text-[#E6EBF5]">docs/architecture.md</code>, and{' '}
              <code className="font-mono text-[#E6EBF5]">docs/openapi.yaml</code> for reproducible
              self-hosted deployments.
            </p>
          </section>
        </div>
      ) : (
        <div className="space-y-8">
          <header className="border-b border-[#1E2638] pb-6">
            <p className="text-xs text-[#22D3EE]">Privacy & Security Model</p>
            <h1 className="mt-2 font-display text-3xl font-semibold text-[#E6EBF5]">
              Data Governance & Security Commitments
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#93A0B8]">
              MaintainerOS minimizes stored personal data, keeps credentials strictly server-side,
              and never transmits repository content to external AI providers without explicit
              maintainer consent.
            </p>
          </header>

          <div className="overflow-x-auto rounded-lg border border-[#1E2638] bg-[#0F131C]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#1E2638] text-xs text-[#93A0B8]">
                <tr>
                  <th className="px-4 py-3 font-medium">Data Category</th>
                  <th className="px-4 py-3 font-medium">Purpose</th>
                  <th className="px-4 py-3 font-medium">Storage & Retention</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2638] text-xs text-[#E6EBF5]">
                <tr>
                  <td className="px-4 py-3 font-medium">Account identifier & email</td>
                  <td className="px-4 py-3 text-[#93A0B8]">Authenticate workspace ownership and isolate tenant queries</td>
                  <td className="px-4 py-3 text-[#93A0B8]">PostgreSQL until workspace deletion</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium">GitHub OAuth token</td>
                  <td className="px-4 py-3 text-[#93A0B8]">Read authorized repos and apply explicitly approved labels</td>
                  <td className="px-4 py-3 text-[#93A0B8]">Server memory only (never sent to browser JS), expires in 7 days or on disconnect</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium">Synced repo metadata, issues & PRs</td>
                  <td className="px-4 py-3 text-[#93A0B8]">Run triage, duplicate detection, health metrics, and release checklists</td>
                  <td className="px-4 py-3 text-[#93A0B8]">PostgreSQL; removed immediately on repository disconnect</td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium">External AI prompts</td>
                  <td className="px-4 py-3 text-[#93A0B8]">Optional summarization when explicitly enabled in Settings</td>
                  <td className="px-4 py-3 text-[#93A0B8]">Disabled by default; delimited as untrusted input with server-side store: false</td>
                </tr>
              </tbody>
            </table>
          </div>

          <section className="space-y-3 text-sm text-[#93A0B8] leading-relaxed">
            <h2 className="text-lg font-semibold text-[#E6EBF5]">Requested GitHub Permissions</h2>
            <p>
              GitHub OAuth requests <code className="font-mono text-[#E6EBF5]">read:user</code>,{' '}
              <code className="font-mono text-[#E6EBF5]">user:email</code>, and{' '}
              <code className="font-mono text-[#E6EBF5]">public_repo</code> only when you choose to
              connect an account. You may import public repositories with zero GitHub permissions
              granted. MaintainerOS never auto-closes issues, never auto-merges pull requests, and
              never executes AI-generated shell commands.
            </p>
          </section>

          <section className="space-y-3 text-sm text-[#93A0B8] leading-relaxed">
            <h2 className="text-lg font-semibold text-[#E6EBF5]">Account & Data Deletion</h2>
            <p>
              Disconnecting a repository cascades deletion across its synced issues, pull requests,
              contributors, releases, and sync logs. Deleting your workspace in Settings removes your
              user record and all associated data immediately.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
