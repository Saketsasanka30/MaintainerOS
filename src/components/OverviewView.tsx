import { ArrowRight, ExternalLink, RefreshCw } from 'lucide-react';
import type { IssueRecord, NavPage, PullRequestRecord, RepositoryRecord } from '../types.ts';

interface OverviewData {
  connectedRepos: number;
  openIssues: number;
  openPrs: number;
  issuesNeedingAttention: number;
  pendingReviews: number;
  staleIssues: number;
  docsCompletenessAvg: number | null;
  repositories: RepositoryRecord[];
  attentionIssues: IssueRecord[];
  pendingPrs: PullRequestRecord[];
  recentSyncs: Array<{
    id: number;
    repoFullName: string;
    triggerType: string;
    status: string;
    issuesSynced: number;
    prsSynced: number;
    startedAt: string;
  }>;
}

interface OverviewViewProps {
  data: OverviewData | null;
  loading: boolean;
  error: string | null;
  onNavigate: (page: NavPage) => void;
  onSelectRepo: (repoId: number) => void;
  onSyncRepo: (repoId: number) => void;
}

function formatRelative(iso: string | null): string {
  if (!iso) return 'Never';
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function OverviewView({
  data,
  loading,
  error,
  onNavigate,
  onSelectRepo,
  onSyncRepo,
}: OverviewViewProps) {
  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-lg border border-[#1E2638] bg-[#0F131C]" />
          ))}
        </div>
        <div className="h-64 rounded-lg border border-[#1E2638] bg-[#0F131C]" />
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="rounded-lg border border-rose-500/30 bg-[#0F131C] p-6 text-sm text-rose-300">
        {error}
      </div>
    );
  }

  if (!data || data.connectedRepos === 0) {
    return (
      <div className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-10 text-center">
        <h2 className="font-display text-xl font-semibold text-[#E6EBF5]">
          No repositories connected yet
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-[#93A0B8]">
          Import any public GitHub repository—or connect GitHub OAuth for private repositories—to
          start syncing real issues, pull requests, contributors, releases, and health metrics.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('repositories')}
          className="mt-6 inline-flex items-center gap-2 rounded-md bg-[#6366F1] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#5558E6] transition-colors cursor-pointer"
        >
          <span>Import First Repository</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-5">
          <p className="text-xs text-[#93A0B8]">Connected Repositories</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#E6EBF5] tabular-nums">
            {data.connectedRepos}
          </p>
        </div>
        <div className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-5">
          <p className="text-xs text-[#93A0B8]">Open Issues</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#E6EBF5] tabular-nums">
            {data.openIssues}
          </p>
          <p className="mt-1 text-xs text-[#93A0B8] tabular-nums">
            {data.issuesNeedingAttention} needing attention · {data.staleIssues} stale
          </p>
        </div>
        <div className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-5">
          <p className="text-xs text-[#93A0B8]">Pending PR Reviews</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#E6EBF5] tabular-nums">
            {data.pendingReviews}
          </p>
          <p className="mt-1 text-xs text-[#93A0B8] tabular-nums">{data.openPrs} total open PRs</p>
        </div>
        <div className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-5">
          <p className="text-xs text-[#93A0B8]">Documentation Health</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#22D3EE] tabular-nums">
            {data.docsCompletenessAvg !== null ? `${data.docsCompletenessAvg}%` : 'Unavailable'}
          </p>
          <p className="mt-1 text-xs text-[#93A0B8]">Across 5 standard root files</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-[#1E2638] bg-[#0F131C]">
          <div className="flex items-center justify-between border-b border-[#1E2638] px-5 py-4">
            <h2 className="text-sm font-semibold text-[#E6EBF5]">Issues needing attention</h2>
            <button
              type="button"
              onClick={() => onNavigate('issues')}
              className="text-xs text-[#22D3EE] hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          {data.attentionIssues.length === 0 ? (
            <p className="px-5 py-8 text-sm text-[#93A0B8]">
              No high-urgency or duplicate issues flagged in synced open issues.
            </p>
          ) : (
            <ul className="divide-y divide-[#1E2638]">
              {data.attentionIssues.map((issue) => (
                <li key={issue.id} className="px-5 py-3.5 hover:bg-[#141925]/70 transition-colors">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <a
                        href={issue.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#E6EBF5] hover:text-[#22D3EE] transition-colors"
                      >
                        <span className="truncate">{issue.title}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                      <p className="mt-1 text-xs text-[#93A0B8] tabular-nums">
                        {issue.repoFullName} · #{issue.githubNumber} · {issue.category} ·{' '}
                        <span className={issue.urgency === 'critical' ? 'text-rose-400' : issue.urgency === 'high' ? 'text-amber-300' : 'text-[#93A0B8]'}>
                          {issue.urgency} urgency
                        </span>
                        {issue.duplicateOfNumber ? ` · possible duplicate of #${issue.duplicateOfNumber}` : ''}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-[#1E2638] bg-[#0F131C]">
          <div className="flex items-center justify-between border-b border-[#1E2638] px-5 py-4">
            <h2 className="text-sm font-semibold text-[#E6EBF5]">Pull requests awaiting review</h2>
            <button
              type="button"
              onClick={() => onNavigate('pull-requests')}
              className="text-xs text-[#22D3EE] hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          {data.pendingPrs.length === 0 ? (
            <p className="px-5 py-8 text-sm text-[#93A0B8]">No open non-draft pull requests synced.</p>
          ) : (
            <ul className="divide-y divide-[#1E2638]">
              {data.pendingPrs.map((pr) => (
                <li key={pr.id} className="px-5 py-3.5 hover:bg-[#141925]/70 transition-colors">
                  <a
                    href={pr.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#E6EBF5] hover:text-[#22D3EE] transition-colors"
                  >
                    <span className="truncate">{pr.title}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </a>
                  <p className="mt-1 text-xs text-[#93A0B8] tabular-nums">
                    {pr.repoFullName} · #{pr.githubNumber} · {pr.authorLogin} · CI: {pr.ciStatus} · Risk:{' '}
                    <span className={pr.riskLevel === 'high' ? 'text-rose-400' : pr.riskLevel === 'medium' ? 'text-amber-300' : 'text-emerald-400'}>
                      {pr.riskLevel}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-lg border border-[#1E2638] bg-[#0F131C]">
          <div className="flex items-center justify-between border-b border-[#1E2638] px-5 py-4">
            <h2 className="text-sm font-semibold text-[#E6EBF5]">Connected repositories</h2>
            <button
              type="button"
              onClick={() => onNavigate('repositories')}
              className="text-xs text-[#22D3EE] hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#1E2638] text-[#93A0B8]">
                <tr>
                  <th className="px-5 py-3 font-medium">Repository</th>
                  <th className="px-4 py-3 font-medium text-right">Issues</th>
                  <th className="px-4 py-3 font-medium text-right">PRs</th>
                  <th className="px-4 py-3 font-medium">Last Sync</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2638]">
                {data.repositories.map((repo) => (
                  <tr key={repo.id} className="hover:bg-[#141925]/70 transition-colors">
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={() => onSelectRepo(repo.id)}
                        className="font-medium text-[#E6EBF5] hover:text-[#22D3EE] cursor-pointer"
                      >
                        {repo.fullName}
                      </button>
                      <p className="text-[11px] text-[#93A0B8]">
                        {repo.language || 'Unknown'} · {repo.defaultBranch}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#E6EBF5]">
                      {repo.openIssuesCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#E6EBF5]">
                      {repo.openPrsCount}
                    </td>
                    <td className="px-4 py-3 text-[#93A0B8] tabular-nums">
                      {formatRelative(repo.lastSyncedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSyncRepo(repo.id)}
                        className="inline-flex items-center gap-1 rounded border border-[#1E2638] px-2.5 py-1 text-[11px] text-[#E6EBF5] hover:border-[#6366F1] cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        <span>Sync</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-5 rounded-lg border border-[#1E2638] bg-[#0F131C]">
          <div className="border-b border-[#1E2638] px-5 py-4">
            <h2 className="text-sm font-semibold text-[#E6EBF5]">Recent sync activity</h2>
          </div>
          <ul className="divide-y divide-[#1E2638]">
            {data.recentSyncs.map((s) => (
              <li key={s.id} className="px-5 py-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[#E6EBF5] truncate">{s.repoFullName}</span>
                  <span className={s.status === 'failed' ? 'text-rose-400' : 'text-emerald-400'}>
                    {s.status}
                  </span>
                </div>
                <p className="mt-1 text-[#93A0B8] tabular-nums">
                  {s.triggerType} · {s.issuesSynced} issues · {s.prsSynced} PRs · {formatRelative(s.startedAt)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
