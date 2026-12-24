import { useEffect, useState } from 'react';
import { Check, ExternalLink, Search, Sparkles } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { IssueRecord, RepositoryRecord } from '../types.ts';

interface IssuesViewProps {
  repositories: RepositoryRecord[];
}

const CATEGORIES = [
  'all',
  'Bug',
  'Security',
  'Performance',
  'Feature request',
  'Documentation',
  'Enhancement',
  'Maintenance',
  'Question',
];

export function IssuesView({ repositories }: IssuesViewProps) {
  const [issues, setIssues] = useState<IssueRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [repoFilter, setRepoFilter] = useState<string>('');
  const [stateFilter, setStateFilter] = useState<'open' | 'closed' | 'all'>('open');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadIssues = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ state: stateFilter, category: categoryFilter });
      if (repoFilter) params.set('repositoryId', repoFilter);
      if (search.trim()) params.set('q', search.trim());
      const res = await authFetch(`/api/v1/issues?${params.toString()}`);
      const data = (await res.json()) as { issues?: IssueRecord[]; error?: string };
      if (!res.ok) {
        setError(data.error || 'Failed to load issues.');
        return;
      }
      setIssues(data.issues ?? []);
    } catch {
      setError('Unable to reach issues API.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIssues();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoFilter, stateFilter, categoryFilter]);

  const handleApproveLabels = async (issue: IssueRecord) => {
    setBusyId(issue.id);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/v1/issues/${issue.id}/approve-labels`, { method: 'POST' });
      const data = (await res.json()) as {
        issue?: IssueRecord;
        appliedToGitHub?: boolean;
        error?: string;
      };
      if (!res.ok || !data.issue) {
        setFeedback(data.error || 'Failed to approve labels.');
        return;
      }
      setIssues((prev) => prev.map((i) => (i.id === issue.id ? data.issue! : i)));
      setFeedback(
        data.appliedToGitHub
          ? `Approved and applied labels to #${issue.githubNumber} on GitHub.`
          : `Approved recommended labels locally for #${issue.githubNumber} (audit log recorded).`,
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSummarize = async (issue: IssueRecord) => {
    setBusyId(issue.id);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/v1/issues/${issue.id}/summarize`, { method: 'POST' });
      const data = (await res.json()) as {
        issue?: IssueRecord;
        error?: string;
      };
      if (!res.ok || !data.issue) {
        setFeedback(data.error || 'Summary failed.');
        return;
      }
      setIssues((prev) => prev.map((i) => (i.id === issue.id ? data.issue! : i)));
      setSelectedId(issue.id);
    } finally {
      setBusyId(null);
    }
  };

  const selected = issues.find((i) => i.id === selectedId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-[#1E2638] bg-[#0F131C] p-1">
            {(['open', 'closed', 'all'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStateFilter(st)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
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
            aria-label="Filter by repository"
            className="rounded-md border border-[#1E2638] bg-[#0F131C] px-3 py-2 text-xs text-[#E6EBF5]"
          >
            <option value="">All repositories</option>
            {repositories.map((r) => (
              <option key={r.id} value={String(r.id)}>{r.fullName}</option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="rounded-md border border-[#1E2638] bg-[#0F131C] px-3 py-2 text-xs text-[#E6EBF5]"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c === 'all' ? 'All categories' : c}</option>
            ))}
          </select>
        </div>

        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            loadIssues();
          }}
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#93A0B8]" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, #, author..."
              className="w-56 rounded-md border border-[#1E2638] bg-[#0F131C] pl-8 pr-3 py-2 text-xs text-[#E6EBF5] placeholder-[#93A0B8]/60"
            />
          </div>
          <button
            type="submit"
            className="rounded-md border border-[#1E2638] bg-[#141925] px-3 py-2 text-xs text-[#E6EBF5] hover:border-[#6366F1] cursor-pointer"
          >
            Search
          </button>
        </form>
      </div>

      {feedback && <p className="text-xs text-[#22D3EE]">{feedback}</p>}
      {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 rounded-lg border border-[#1E2638] bg-[#0F131C] overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3 animate-pulse">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-14 rounded bg-[#141925]" />
              ))}
            </div>
          ) : issues.length === 0 ? (
            <p className="px-6 py-10 text-sm text-[#93A0B8]">
              No matching issues found. Import or sync a repository to analyze real GitHub issues.
            </p>
          ) : (
            <ul className="divide-y divide-[#1E2638]">
              {issues.map((issue) => (
                <li
                  key={issue.id}
                  onClick={() => setSelectedId(issue.id)}
                  className={`cursor-pointer px-5 py-4 transition-colors hover:bg-[#141925] ${
                    selectedId === issue.id ? 'bg-[#141925]' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[#E6EBF5]">{issue.title}</p>
                      <p className="mt-1 text-xs text-[#93A0B8] tabular-nums">
                        {issue.repoFullName} · #{issue.githubNumber} · {issue.authorLogin} ·{' '}
                        {issue.category} ·{' '}
                        <span
                          className={
                            issue.urgency === 'critical'
                              ? 'text-rose-400'
                              : issue.urgency === 'high'
                                ? 'text-amber-300'
                                : 'text-[#93A0B8]'
                          }
                        >
                          {issue.urgency}
                        </span>
                        {issue.isStale ? ' · stale' : ''}
                        {issue.duplicateOfNumber ? ` · dup #${issue.duplicateOfNumber}` : ''}
                        {issue.isAwaitingRepro ? ' · needs repro' : ''}
                        {issue.isBeginnerFriendly ? ' · beginner friendly' : ''}
                      </p>
                    </div>
                    <a
                      href={issue.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Open issue #${issue.githubNumber} on GitHub`}
                      className="text-[#93A0B8] hover:text-[#22D3EE]"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <aside className="xl:col-span-4 rounded-lg border border-[#1E2638] bg-[#0F131C] p-5 h-fit">
          {!selected ? (
            <p className="text-sm text-[#93A0B8]">
              Select any issue to inspect its transparent classification reasoning, duplicate
              similarity evidence, missing information flags, and label approval controls.
            </p>
          ) : (
            <div className="space-y-4">
              <div>
                <p className="text-xs text-[#22D3EE] tabular-nums">
                  {selected.repoFullName} · #{selected.githubNumber}
                </p>
                <h3 className="mt-1 text-base font-semibold text-[#E6EBF5]">{selected.title}</h3>
              </div>

              <div className="border-t border-[#1E2638] pt-3 space-y-2 text-xs">
                <p className="text-[#93A0B8]">
                  <span className="font-medium text-[#E6EBF5]">Category ({selected.category}):</span>{' '}
                  {selected.categoryReason}
                </p>
                <p className="text-[#93A0B8]">
                  <span className="font-medium text-[#E6EBF5]">Urgency ({selected.urgency}):</span>{' '}
                  {selected.urgencyReason}
                </p>
                {selected.duplicateReason && (
                  <p className="text-amber-300">
                    <span className="font-medium">Duplicate signal ({Math.round((selected.duplicateConfidence ?? 0) * 100)}%):</span>{' '}
                    {selected.duplicateReason}
                  </p>
                )}
                {selected.missingInfoJson.length > 0 && (
                  <div>
                    <p className="font-medium text-[#E6EBF5]">Missing information:</p>
                    <ul className="mt-1 list-disc pl-4 text-[#93A0B8] space-y-0.5">
                      {selected.missingInfoJson.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {selected.recommendedAssignee && (
                  <p className="text-[#93A0B8]">
                    <span className="font-medium text-[#E6EBF5]">Suggested maintainer:</span>{' '}
                    @{selected.recommendedAssignee}
                  </p>
                )}
              </div>

              {selected.recommendedLabelsJson.length > 0 && (
                <div className="border-t border-[#1E2638] pt-3 space-y-2">
                  <p className="text-xs font-medium text-[#E6EBF5]">
                    Recommended labels: {selected.recommendedLabelsJson.join(', ')}
                  </p>
                  <button
                    type="button"
                    disabled={busyId === selected.id || selected.labelsApproved}
                    onClick={() => handleApproveLabels(selected)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] disabled:opacity-55 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {selected.labelsApproved ? 'Labels approved' : 'Approve recommended labels'}
                    </span>
                  </button>
                </div>
              )}

              <div className="border-t border-[#1E2638] pt-3 space-y-2">
                <button
                  type="button"
                  disabled={busyId === selected.id}
                  onClick={() => handleSummarize(selected)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#1E2638] bg-[#141925] px-4 py-2 text-xs font-medium text-[#E6EBF5] hover:border-[#22D3EE] disabled:opacity-55 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#22D3EE]" aria-hidden="true" />
                  <span>{busyId === selected.id ? 'Summarizing...' : 'Generate summary'}</span>
                </button>
                {selected.aiSummary && (
                  <div className="rounded-md border border-[#1E2638] bg-[#090B10] p-3 text-xs leading-relaxed text-[#E6EBF5]">
                    <p className="mb-1 text-[11px] text-[#93A0B8]">
                      Provider: {selected.aiProvider || 'builtin-heuristic'}
                    </p>
                    <p>{selected.aiSummary}</p>
                  </div>
                )}
              </div>

              <a
                href={selected.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-[#22D3EE] hover:underline"
              >
                <span>Open original issue on GitHub</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
