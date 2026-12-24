import { useEffect, useState } from 'react';
import { ExternalLink, Sparkles } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PullRequestRecord, RepositoryRecord } from '../types.ts';

interface PullRequestsViewProps {
  repositories: RepositoryRecord[];
}

export function PullRequestsView({ repositories }: PullRequestsViewProps) {
  const [prs, setPrs] = useState<PullRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [repoFilter, setRepoFilter] = useState('');
  const [stateFilter, setStateFilter] = useState<'open' | 'merged' | 'closed' | 'all'>('open');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPrs = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ state: stateFilter });
      if (repoFilter) params.set('repositoryId', repoFilter);
      const res = await authFetch(`/api/v1/pull-requests?${params.toString()}`);
      const data = (await res.json()) as { pullRequests?: PullRequestRecord[]; error?: string };
      if (!res.ok) {
        setError(data.error || 'Failed to load pull requests.');
        return;
      }
      setPrs(data.pullRequests ?? []);
    } catch {
      setError('Unable to reach pull requests API.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPrs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoFilter, stateFilter]);

  const handleSummarize = async (pr: PullRequestRecord) => {
    setBusyId(pr.id);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/pull-requests/${pr.id}/summarize`, { method: 'POST' });
      const data = (await res.json()) as { pullRequest?: PullRequestRecord; error?: string };
      if (!res.ok || !data.pullRequest) {
        setError(data.error || 'Failed to summarize PR.');
        return;
      }
      setPrs((prev) => prev.map((item) => (item.id === pr.id ? data.pullRequest! : item)));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-md border border-[#1E2638] bg-[#0F131C] p-1">
          {(['open', 'merged', 'closed', 'all'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStateFilter(st)}
              className={`rounded px-3 py-1.5 text-xs font-medium cursor-pointer ${
                stateFilter === st ? 'bg-[#6366F1] text-white' : 'text-[#93A0B8] hover:text-[#E6EBF5]'
              }`}
            >
              {st[0].toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>

        <select
          value={repoFilter}
          onChange={(e) => setRepoFilter(e.target.value)}
          aria-label="Filter pull requests by repository"
          className="rounded-md border border-[#1E2638] bg-[#0F131C] px-3 py-2 text-xs text-[#E6EBF5]"
        >
          <option value="">All repositories</option>
          {repositories.map((r) => (
            <option key={r.id} value={String(r.id)}>{r.fullName}</option>
          ))}
        </select>
      </div>

      {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-28 rounded-lg border border-[#1E2638] bg-[#0F131C]" />
          ))}
        </div>
      ) : prs.length === 0 ? (
        <div className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-10 text-sm text-[#93A0B8]">
          No pull requests found for the current filter. MaintainerOS never auto-merges or approves
          pull requests on your behalf.
        </div>
      ) : (
        <div className="space-y-4">
          {prs.map((pr) => (
            <article key={pr.id} className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <a
                    href={pr.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-base font-semibold text-[#E6EBF5] hover:text-[#22D3EE]"
                  >
                    <span>{pr.title}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </a>
                  <p className="mt-1 text-xs text-[#93A0B8] tabular-nums">
                    {pr.repoFullName} · #{pr.githubNumber} · {pr.authorLogin} ·{' '}
                    {pr.headBranch} → {pr.baseBranch}
                    {pr.draft ? ' · draft' : ''}
                    {pr.isStale ? ' · stale' : ''}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busyId === pr.id}
                  onClick={() => handleSummarize(pr)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2638] bg-[#141925] px-3 py-1.5 text-xs font-medium text-[#E6EBF5] hover:border-[#22D3EE] disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#22D3EE]" aria-hidden="true" />
                  <span>{busyId === pr.id ? 'Summarizing...' : 'Summarize PR'}</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs tabular-nums">
                <span className="text-[#93A0B8]">
                  CI: <span className={pr.ciStatus === 'failure' ? 'text-rose-400' : pr.ciStatus === 'success' ? 'text-emerald-400' : 'text-[#E6EBF5]'}>{pr.ciStatus}</span>
                </span>
                <span className="text-[#93A0B8]">
                  Risk: <span className={pr.riskLevel === 'high' ? 'text-rose-400' : pr.riskLevel === 'medium' ? 'text-amber-300' : 'text-emerald-400'}>{pr.riskLevel}</span>
                </span>
                <span className="text-[#93A0B8]">
                  Diff: {pr.changedFiles !== null ? `${pr.changedFiles} files (+${pr.additions ?? 0} / -${pr.deletions ?? 0})` : 'Unavailable'}
                </span>
                {pr.mergeableState && pr.mergeableState !== 'unknown' && (
                  <span className="text-[#93A0B8]">Merge state: {pr.mergeableState}</span>
                )}
                {pr.missingTests && <span className="text-amber-300">No test files updated</span>}
                {pr.missingDescription && <span className="text-amber-300">Short/missing description</span>}
              </div>

              {pr.riskReasonsJson.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-[#93A0B8] space-y-0.5">
                  {pr.riskReasonsJson.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              )}

              {pr.recommendedReviewersJson.length > 0 && (
                <p className="text-xs text-[#93A0B8]">
                  Suggested reviewers: {pr.recommendedReviewersJson.map((r) => `@${r}`).join(', ')}
                </p>
              )}

              {(pr.aiSummary || pr.summaryText) && (
                <div className="rounded-md border border-[#1E2638] bg-[#090B10] px-4 py-3 text-xs leading-relaxed text-[#E6EBF5]">
                  <p className="mb-1 text-[11px] text-[#93A0B8]">
                    {pr.aiSummary ? `Summary (${pr.aiProvider})` : 'Deterministic summary'}
                  </p>
                  <p>{pr.aiSummary || pr.summaryText}</p>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
