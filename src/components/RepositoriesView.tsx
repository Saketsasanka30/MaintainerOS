import { useState } from 'react';
import { ArrowLeft, ExternalLink, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { ContributorRecord, GitHubStatus, ReleaseRecord, RepositoryRecord } from '../types.ts';

interface RepositoriesViewProps {
  repositories: RepositoryRecord[];
  githubStatus: GitHubStatus | null;
  onRefresh: () => void;
  onSelectRepo: (repoId: number) => void;
  onSyncRepo: (repoId: number) => Promise<void>;
}

const SUGGESTED_PUBLIC_REPOS = [
  'vitejs/vite',
  'expressjs/express',
  'drizzle-team/drizzle-orm',
  'lucide-icons/lucide',
];

export function RepositoriesView({
  repositories,
  githubStatus,
  onRefresh,
  onSelectRepo,
  onSyncRepo,
}: RepositoriesViewProps) {
  const [input, setInput] = useState('');
  const [importing, setImporting] = useState(false);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmDisconnectId, setConfirmDisconnectId] = useState<number | null>(null);
  const [ghBrowseList, setGhBrowseList] = useState<
    Array<{ id: number; fullName: string; description: string; language: string | null; starsCount: number; isPrivate: boolean }>
  >([]);
  const [loadingBrowse, setLoadingBrowse] = useState(false);

  const importRepo = async (fullName: string) => {
    setError(null);
    setMessage(null);
    setImporting(true);
    try {
      const res = await authFetch('/api/v1/repositories', {
        method: 'POST',
        body: JSON.stringify({ fullName }),
      });
      const data = (await res.json()) as {
        repository?: RepositoryRecord;
        sync?: { issuesSynced: number; prsSynced: number; rateLimitRemaining: number | null };
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Failed to import repository.');
        return;
      }
      setInput('');
      setMessage(
        `Imported ${data.repository?.fullName} (${data.sync?.issuesSynced ?? 0} issues, ${data.sync?.prsSynced ?? 0} PRs synced).`,
      );
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import repository.');
    } finally {
      setImporting(false);
    }
  };

  const handleLoadGitHubRepos = async () => {
    setError(null);
    setLoadingBrowse(true);
    try {
      const res = await authFetch('/api/v1/github/repos');
      const data = (await res.json()) as {
        repositories?: typeof ghBrowseList;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Unable to load GitHub repositories.');
        return;
      }
      setGhBrowseList(data.repositories ?? []);
    } catch {
      setError('Unable to reach GitHub repositories endpoint.');
    } finally {
      setLoadingBrowse(false);
    }
  };

  const handleDisconnect = async (id: number, fullName: string) => {
    setError(null);
    try {
      const res = await authFetch(`/api/v1/repositories/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        setError(`Failed to disconnect ${fullName}.`);
        return;
      }
      setMessage(`Disconnected ${fullName}.`);
      onRefresh();
    } catch {
      setError(`Failed to disconnect ${fullName}.`);
    }
  };

  return (
    <div className="space-y-8">
      <section className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6">
        <h2 className="text-base font-semibold text-[#E6EBF5]">Import a GitHub repository</h2>
        <p className="mt-1 text-sm text-[#93A0B8]">
          Enter any public repository as <span className="font-mono text-[#E6EBF5]">owner/repo</span>{' '}
          or paste a github.com URL. Connect GitHub OAuth in Settings for private repositories and
          higher API rate limits.
        </p>

        <form
          className="mt-4 flex flex-col sm:flex-row gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim()) importRepo(input.trim());
          }}
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. vitejs/vite or https://github.com/expressjs/express"
            aria-label="GitHub repository path"
            className="flex-1 rounded-md border border-[#1E2638] bg-[#090B10] px-4 py-2.5 text-sm text-[#E6EBF5] placeholder-[#93A0B8]/60 focus:border-[#6366F1] focus:outline-none"
          />
          <button
            type="submit"
            disabled={importing || !input.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[#6366F1] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#5558E6] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{importing ? 'Syncing...' : 'Import Repository'}</span>
          </button>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-[#93A0B8]">
          <span>Public examples:</span>
          {SUGGESTED_PUBLIC_REPOS.map((repo) => (
            <button
              key={repo}
              type="button"
              disabled={importing}
              onClick={() => importRepo(repo)}
              className="font-mono text-[#22D3EE] hover:underline disabled:opacity-50 cursor-pointer"
            >
              {repo}
            </button>
          ))}
        </div>

        {githubStatus?.connected && (
          <div className="mt-5 border-t border-[#1E2638] pt-4">
            <button
              type="button"
              onClick={handleLoadGitHubRepos}
              disabled={loadingBrowse}
              className="rounded-md border border-[#1E2638] bg-[#141925] px-4 py-2 text-xs font-medium text-[#E6EBF5] hover:border-[#6366F1] cursor-pointer"
            >
              {loadingBrowse ? 'Loading GitHub repositories...' : `Browse repositories for @${githubStatus.login}`}
            </button>
            {ghBrowseList.length > 0 && (
              <div className="mt-4 max-h-60 overflow-y-auto rounded-md border border-[#1E2638] divide-y divide-[#1E2638]">
                {ghBrowseList.map((repo) => (
                  <div key={repo.id} className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono text-[#E6EBF5] truncate">
                        {repo.fullName} {repo.isPrivate ? '· private' : ''}
                      </p>
                      <p className="text-[#93A0B8] truncate">{repo.description || 'No description'}</p>
                    </div>
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() => importRepo(repo.fullName)}
                      className="rounded border border-[#1E2638] px-3 py-1 text-[#22D3EE] hover:border-[#22D3EE] shrink-0 cursor-pointer"
                    >
                      Import
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {error && <p role="alert" className="mt-4 text-sm text-rose-400">{error}</p>}
        {message && <p className="mt-4 text-sm text-emerald-400">{message}</p>}
      </section>

      <section className="rounded-lg border border-[#1E2638] bg-[#0F131C]">
        <div className="border-b border-[#1E2638] px-6 py-4">
          <h2 className="text-base font-semibold text-[#E6EBF5]">
            Connected repositories ({repositories.length})
          </h2>
        </div>

        {repositories.length === 0 ? (
          <p className="px-6 py-10 text-sm text-[#93A0B8]">
            No repositories imported yet. Use the form above to connect a real GitHub repository.
          </p>
        ) : (
          <div className="divide-y divide-[#1E2638]">
            {repositories.map((repo) => (
              <div
                key={repo.id}
                className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-6 py-5 hover:bg-[#141925]/60 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectRepo(repo.id)}
                      className="font-display text-base font-semibold text-[#E6EBF5] hover:text-[#22D3EE] cursor-pointer"
                    >
                      {repo.fullName}
                    </button>
                    <a
                      href={repo.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${repo.fullName} on GitHub`}
                      className="text-[#93A0B8] hover:text-[#E6EBF5]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                  <p className="text-sm text-[#93A0B8] line-clamp-1">
                    {repo.description || 'No description provided on GitHub.'}
                  </p>
                  <p className="text-xs text-[#93A0B8] tabular-nums">
                    {repo.language || 'Unknown language'} · Branch: {repo.defaultBranch} ·{' '}
                    {repo.starsCount.toLocaleString()} stars · {repo.forksCount.toLocaleString()} forks ·{' '}
                    {repo.openIssuesCount} open issues · {repo.openPrsCount} open PRs
                    {repo.latestReleaseTag ? ` · Latest release ${repo.latestReleaseTag}` : ''}
                  </p>
                  {repo.syncError && (
                    <p className="text-xs text-rose-400">Sync error: {repo.syncError}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectRepo(repo.id)}
                    className="rounded-md border border-[#1E2638] px-3 py-1.5 text-xs font-medium text-[#E6EBF5] hover:border-[#2F3B54] cursor-pointer"
                  >
                    Details
                  </button>
                  <button
                    type="button"
                    disabled={syncingId === repo.id}
                    onClick={async () => {
                      setSyncingId(repo.id);
                      await onSyncRepo(repo.id);
                      setSyncingId(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#1E2638] bg-[#141925] px-3 py-1.5 text-xs font-medium text-[#E6EBF5] hover:border-[#6366F1] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncingId === repo.id ? 'animate-spin' : ''}`} aria-hidden="true" />
                    <span>{syncingId === repo.id ? 'Syncing' : 'Sync'}</span>
                  </button>
                  {confirmDisconnectId === repo.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          setConfirmDisconnectId(null);
                          await handleDisconnect(repo.id, repo.fullName);
                        }}
                        className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                      >
                        Disconnect
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnectId(null)}
                        className="text-xs text-[#93A0B8] hover:text-[#E6EBF5] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnectId(repo.id)}
                      aria-label={`Disconnect ${repo.fullName}`}
                      className="rounded-md border border-[#1E2638] p-1.5 text-[#93A0B8] hover:border-rose-500/50 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

interface RepositoryDetailViewProps {
  repository: RepositoryRecord;
  syncs: Array<{
    id: number;
    triggerType: string;
    status: string;
    issuesSynced: number;
    prsSynced: number;
    contributorsSynced: number;
    releasesSynced: number;
    rateLimitRemaining: number | null;
    errorMessage: string | null;
    startedAt: string;
  }>;
  contributors: ContributorRecord[];
  releases: ReleaseRecord[];
  onBack: () => void;
  onSync: () => Promise<void>;
}

export function RepositoryDetailView({
  repository,
  syncs,
  contributors,
  releases,
  onBack,
  onSync,
}: RepositoryDetailViewProps) {
  const [staleIssueDays, setStaleIssueDays] = useState(repository.staleIssueDays);
  const [stalePrDays, setStalePrDays] = useState(repository.stalePrDays);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const docs = [
    { label: 'README', ok: repository.readmePresent },
    { label: 'CONTRIBUTING', ok: repository.contributingPresent },
    { label: 'SECURITY.md', ok: repository.securityMdPresent },
    { label: 'CODE_OF_CONDUCT', ok: repository.codeOfConductPresent },
    { label: 'LICENSE', ok: repository.licensePresent },
  ];

  const handleSaveThresholds = async () => {
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await authFetch(`/api/v1/repositories/${repository.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ staleIssueDays, stalePrDays }),
      });
      if (res.ok) setSavedMsg('Thresholds saved. Re-sync to recalculate stale flags.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-[#93A0B8] hover:text-[#E6EBF5] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Repositories</span>
        </button>
        <button
          type="button"
          onClick={onSync}
          className="inline-flex items-center gap-2 rounded-md bg-[#6366F1] px-4 py-2 text-sm font-medium text-white hover:bg-[#5558E6] cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Sync Now</span>
        </button>
      </div>

      <section className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-2xl font-semibold text-[#E6EBF5]">
            {repository.fullName}
          </h2>
          <a
            href={repository.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-[#22D3EE] hover:underline inline-flex items-center gap-1"
          >
            <span>Open on GitHub</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
        <p className="mt-2 text-sm text-[#93A0B8]">{repository.description || 'No description.'}</p>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-[#93A0B8] tabular-nums">
          <span>Language: {repository.language || 'Unknown'}</span>
          <span>Default branch: {repository.defaultBranch}</span>
          <span>License: {repository.licenseSpdx || 'Unspecified'}</span>
          <span>Stars: {repository.starsCount.toLocaleString()}</span>
          <span>Forks: {repository.forksCount.toLocaleString()}</span>
          <span>Last synced: {repository.lastSyncedAt ? new Date(repository.lastSyncedAt).toLocaleString() : 'Never'}</span>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6">
          <h3 className="text-sm font-semibold text-[#E6EBF5]">Documentation completeness</h3>
          <ul className="mt-4 divide-y divide-[#1E2638] text-sm">
            {docs.map((doc) => (
              <li key={doc.label} className="flex items-center justify-between py-2.5">
                <span className="font-mono text-xs text-[#E6EBF5]">{doc.label}</span>
                <span className={`text-xs ${doc.ok ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {doc.ok ? 'Present' : 'Missing'}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6">
          <h3 className="text-sm font-semibold text-[#E6EBF5]">Staleness thresholds</h3>
          <div className="mt-4 grid grid-cols-2 gap-4">
            <label className="space-y-1 text-xs text-[#93A0B8]">
              <span>Stale issue days</span>
              <input
                type="number"
                min={7}
                max={365}
                value={staleIssueDays}
                onChange={(e) => setStaleIssueDays(Number(e.target.value))}
                className="w-full rounded-md border border-[#1E2638] bg-[#090B10] px-3 py-2 font-mono text-sm text-[#E6EBF5]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#93A0B8]">
              <span>Stale PR days</span>
              <input
                type="number"
                min={3}
                max={180}
                value={stalePrDays}
                onChange={(e) => setStalePrDays(Number(e.target.value))}
                className="w-full rounded-md border border-[#1E2638] bg-[#090B10] px-3 py-2 font-mono text-sm text-[#E6EBF5]"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveThresholds}
            className="mt-4 rounded-md border border-[#1E2638] bg-[#141925] px-4 py-2 text-xs font-medium text-[#E6EBF5] hover:border-[#6366F1] cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save thresholds'}
          </button>
          {savedMsg && <p className="mt-2 text-xs text-emerald-400">{savedMsg}</p>}
        </section>
      </div>

      <section className="rounded-lg border border-[#1E2638] bg-[#0F131C]">
        <div className="border-b border-[#1E2638] px-6 py-4">
          <h3 className="text-sm font-semibold text-[#E6EBF5]">Recent commits</h3>
        </div>
        {(repository.recentCommitsJson?.length ?? 0) === 0 ? (
          <p className="px-6 py-6 text-sm text-[#93A0B8]">No commit history synced yet.</p>
        ) : (
          <ul className="divide-y divide-[#1E2638]">
            {repository.recentCommitsJson.slice(0, 10).map((commit) => (
              <li key={commit.sha} className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 text-xs">
                <div className="min-w-0 flex items-center gap-3">
                  <a
                    href={commit.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-[#22D3EE] hover:underline shrink-0"
                  >
                    {commit.sha}
                  </a>
                  <span className="text-[#E6EBF5] truncate">{commit.message}</span>
                </div>
                <span className="text-[#93A0B8] tabular-nums shrink-0">
                  {commit.author} · {new Date(commit.date).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-[#1E2638] bg-[#0F131C]">
          <div className="border-b border-[#1E2638] px-6 py-4">
            <h3 className="text-sm font-semibold text-[#E6EBF5]">Sync history</h3>
          </div>
          <ul className="divide-y divide-[#1E2638] text-xs">
            {syncs.map((s) => (
              <li key={s.id} className="px-6 py-3">
                <div className="flex justify-between">
                  <span className="text-[#E6EBF5]">{s.triggerType} sync</span>
                  <span className={s.status === 'failed' ? 'text-rose-400' : 'text-emerald-400'}>{s.status}</span>
                </div>
                <p className="mt-1 text-[#93A0B8] tabular-nums">
                  {new Date(s.startedAt).toLocaleString()} · {s.issuesSynced} issues · {s.prsSynced} PRs
                  {s.rateLimitRemaining !== null ? ` · GitHub quota left: ${s.rateLimitRemaining}` : ''}
                </p>
                {s.errorMessage && <p className="mt-1 text-rose-400">{s.errorMessage}</p>}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#E6EBF5]">Top contributors & latest releases</h3>
          <div className="text-xs text-[#93A0B8]">
            {contributors.slice(0, 6).map((c) => c.login).join(' · ') || 'No contributors synced yet.'}
          </div>
          <div className="border-t border-[#1E2638] pt-3 space-y-2">
            {releases.length === 0 ? (
              <p className="text-xs text-[#93A0B8]">No releases published yet.</p>
            ) : (
              releases.map((r) => (
                <div key={r.id} className="flex items-center justify-between text-xs">
                  <a href={r.htmlUrl} target="_blank" rel="noopener noreferrer" className="font-mono text-[#22D3EE] hover:underline">
                    {r.tagName}
                  </a>
                  <span className="text-[#93A0B8] tabular-nums">
                    {r.publishedAt ? new Date(r.publishedAt).toLocaleDateString() : 'Draft'}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
