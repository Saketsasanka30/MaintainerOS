import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, ExternalLink } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { ContributorRecord, IssueRecord, RepositoryRecord } from '../types.ts';

export function ContributorsView({ repositories }: { repositories: RepositoryRecord[] }) {
  const [contributors, setContributors] = useState<ContributorRecord[]>([]);
  const [beginnerIssues, setBeginnerIssues] = useState<IssueRecord[]>([]);
  const [repoFilter, setRepoFilter] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const params = repoFilter ? `?repositoryId=${repoFilter}` : '';
        const res = await authFetch(`/api/v1/contributors${params}`);
        const data = (await res.json()) as {
          contributors?: ContributorRecord[];
          beginnerIssues?: IssueRecord[];
        };
        setContributors(data.contributors ?? []);
        setBeginnerIssues(data.beginnerIssues ?? []);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [repoFilter]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-[#93A0B8]">
          Transparent activity counts sourced from GitHub—no opaque productivity scores.
        </p>
        <select
          value={repoFilter}
          onChange={(e) => setRepoFilter(e.target.value)}
          aria-label="Filter contributors by repository"
          className="rounded-md border border-[#1E2638] bg-[#0F131C] px-3 py-2 text-xs text-[#E6EBF5]"
        >
          <option value="">All repositories</option>
          {repositories.map((r) => (
            <option key={r.id} value={String(r.id)}>{r.fullName}</option>
          ))}
        </select>
      </div>

      <section className="rounded-lg border border-[#1E2638] bg-[#0F131C] overflow-hidden">
        <div className="border-b border-[#1E2638] px-6 py-4">
          <h2 className="text-sm font-semibold text-[#E6EBF5]">
            Contributor directory ({contributors.length})
          </h2>
        </div>
        {loading ? (
          <div className="h-40 animate-pulse bg-[#141925]/40" />
        ) : contributors.length === 0 ? (
          <p className="px-6 py-8 text-sm text-[#93A0B8]">No contributors synced yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#1E2638] text-[#93A0B8]">
                <tr>
                  <th className="px-6 py-3 font-medium">Contributor</th>
                  <th className="px-4 py-3 font-medium">Repository</th>
                  <th className="px-4 py-3 font-medium text-right">Contributions</th>
                  <th className="px-4 py-3 font-medium text-right">Merged PRs</th>
                  <th className="px-4 py-3 font-medium text-right">Issues</th>
                  <th className="px-4 py-3 font-medium">Onboarding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2638]">
                {contributors.map((c) => (
                  <tr key={c.id} className="hover:bg-[#141925]/60">
                    <td className="px-6 py-3">
                      <a
                        href={c.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 font-medium text-[#E6EBF5] hover:text-[#22D3EE]"
                      >
                        {c.avatarUrl && (
                          <img
                            src={c.avatarUrl}
                            alt={c.login}
                            referrerPolicy="no-referrer"
                            className="h-6 w-6 rounded-full"
                          />
                        )}
                        <span>{c.login}</span>
                      </a>
                    </td>
                    <td className="px-4 py-3 text-[#93A0B8]">{c.repoFullName}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#E6EBF5]">
                      {c.contributionsCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#E6EBF5]">
                      {c.mergedPrsCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#E6EBF5]">
                      {c.issuesCount}
                    </td>
                    <td className="px-4 py-3 text-[#93A0B8]">
                      {c.isFirstTime ? 'First-time contributor' : 'Returning'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-[#1E2638] bg-[#0F131C]">
        <div className="border-b border-[#1E2638] px-6 py-4">
          <h2 className="text-sm font-semibold text-[#E6EBF5]">
            Beginner-friendly issues for onboarding ({beginnerIssues.length})
          </h2>
        </div>
        {beginnerIssues.length === 0 ? (
          <p className="px-6 py-8 text-sm text-[#93A0B8]">
            No open beginner-friendly issues detected in synced repositories.
          </p>
        ) : (
          <ul className="divide-y divide-[#1E2638]">
            {beginnerIssues.map((issue) => (
              <li key={issue.id} className="px-6 py-3.5 text-xs">
                <a
                  href={issue.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#E6EBF5] hover:text-[#22D3EE]"
                >
                  <span>{issue.title}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
                <p className="mt-1 text-[#93A0B8]">
                  {issue.repoFullName} · #{issue.githubNumber} · {issue.beginnerReason}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

interface AnalyticsPayload {
  collectionDays: number;
  definitions: Array<{ key: string; label: string; formula: string; unit: string }>;
  metrics: Record<string, number | null>;
  weeklyActivity: Array<{ week: string; issuesOpened: number; prsOpened: number; prsMerged: number }>;
  categoryBreakdown: Array<{ name: string; count: number }>;
  contributorTop: Array<{ login: string; contributions: number }>;
  releaseHistory: Array<{ tagName: string; publishedAt: string; prerelease: boolean }>;
}

export function AnalyticsView({ repositories }: { repositories: RepositoryRecord[] }) {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [days, setDays] = useState(90);
  const [repoFilter, setRepoFilter] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ days: String(days) });
        if (repoFilter) params.set('repositoryId', repoFilter);
        const res = await authFetch(`/api/v1/analytics?${params.toString()}`);
        const json = (await res.json()) as AnalyticsPayload;
        setData(json);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [days, repoFilter]);

  const exportFile = async (format: 'csv' | 'json') => {
    if (!data) return;
    if (format === 'json') {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maintaineros-analytics-${days}d.json`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const params = new URLSearchParams({ days: String(days), export: 'csv' });
    if (repoFilter) params.set('repositoryId', repoFilter);
    const res = await authFetch(`/api/v1/analytics?${params.toString()}`);
    const csv = await res.text();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `maintaineros-analytics-${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-md border border-[#1E2638] bg-[#0F131C] p-1">
            {[30, 90, 180, 365].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  days === d ? 'bg-[#6366F1] text-white' : 'text-[#93A0B8] hover:text-[#E6EBF5]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
          <select
            value={repoFilter}
            onChange={(e) => setRepoFilter(e.target.value)}
            aria-label="Filter analytics by repository"
            className="rounded-md border border-[#1E2638] bg-[#0F131C] px-3 py-2 text-xs text-[#E6EBF5]"
          >
            <option value="">All repositories</option>
            {repositories.map((r) => (
              <option key={r.id} value={String(r.id)}>{r.fullName}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportFile('csv')}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2638] bg-[#0F131C] px-3 py-2 text-xs text-[#E6EBF5] hover:border-[#6366F1] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => exportFile('json')}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2638] bg-[#0F131C] px-3 py-2 text-xs text-[#E6EBF5] hover:border-[#6366F1] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="h-64 animate-pulse rounded-lg border border-[#1E2638] bg-[#0F131C]" />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {data.definitions.map((def) => {
              const val = data.metrics[def.key];
              return (
                <div key={def.key} className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-5">
                  <p className="text-xs text-[#93A0B8]">{def.label}</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#E6EBF5] tabular-nums">
                    {val === null || val === undefined ? 'Unavailable' : `${val}${def.unit === '%' ? '%' : ` ${def.unit}`}`}
                  </p>
                  <p className="mt-2 text-[11px] leading-snug text-[#93A0B8]">{def.formula}</p>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-5">
              <h2 className="text-sm font-semibold text-[#E6EBF5]">
                Weekly issue & PR activity (last {data.collectionDays} days)
              </h2>
              {data.weeklyActivity.length === 0 ? (
                <p className="py-16 text-center text-xs text-[#93A0B8]">
                  No synced activity in the selected window.
                </p>
              ) : (
                <div className="mt-4 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.weeklyActivity}>
                      <CartesianGrid stroke="#1E2638" strokeDasharray="3 3" />
                      <XAxis dataKey="week" stroke="#93A0B8" fontSize={11} />
                      <YAxis stroke="#93A0B8" fontSize={11} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{ background: '#0F131C', border: '1px solid #1E2638', fontSize: 12 }}
                      />
                      <Line type="monotone" dataKey="issuesOpened" name="Issues opened" stroke="#6366F1" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="prsOpened" name="PRs opened" stroke="#22D3EE" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="prsMerged" name="PRs merged" stroke="#16A34A" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-5">
              <h2 className="text-sm font-semibold text-[#E6EBF5]">Issue category distribution</h2>
              {data.categoryBreakdown.length === 0 ? (
                <p className="py-16 text-center text-xs text-[#93A0B8]">No issue data synced yet.</p>
              ) : (
                <div className="mt-4 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.categoryBreakdown}>
                      <CartesianGrid stroke="#1E2638" strokeDasharray="3 3" />
                      <XAxis dataKey="name" stroke="#93A0B8" fontSize={11} />
                      <YAxis stroke="#93A0B8" fontSize={11} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{ background: '#0F131C', border: '1px solid #1E2638', fontSize: 12 }}
                      />
                      <Bar dataKey="count" fill="#6366F1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
