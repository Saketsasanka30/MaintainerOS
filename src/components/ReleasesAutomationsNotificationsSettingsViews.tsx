import { useEffect, useState } from 'react';
import { ExternalLink, Play, Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { generateReleaseNotesDraft } from '../lib/releaseNotes.ts';
import { GitHubConnectButton } from './GitHubConnectButton.tsx';
import type {
  AiProviderStatus,
  AutomationExecutionRecord,
  AutomationRecord,
  GitHubStatus,
  NotificationRecord,
  PullRequestRecord,
  ReleaseRecord,
  RepositoryRecord,
} from '../types.ts';

export function ReleasesView() {
  const [releases, setReleases] = useState<ReleaseRecord[]>([]);
  const [mergedPrs, setMergedPrs] = useState<PullRequestRecord[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftNotes, setDraftNotes] = useState('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/v1/releases');
      if (!res.ok) {
        setErrorMsg('Failed to load releases.');
        return;
      }
      const data = (await res.json()) as { releases?: ReleaseRecord[]; mergedPrs?: PullRequestRecord[] };
      setReleases(data.releases ?? []);
      setMergedPrs(data.mergedPrs ?? []);
    } catch {
      setErrorMsg('Unable to reach releases API.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const generateDraft = (rel: ReleaseRecord) => {
    const repoMerged = mergedPrs.filter((p) => p.repositoryId === rel.repositoryId);
    const draft = generateReleaseNotesDraft({
      name: rel.name,
      tagName: rel.tagName,
      breakingChanges: rel.breakingChangesJson,
      mergedPrs: repoMerged,
      maxPrs: 12,
    });
    setEditingId(rel.id);
    setDraftNotes(draft);
    setSavedMsg(null);
    setErrorMsg(null);
  };

  const saveDraft = async (relId: number) => {
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/v1/releases/${relId}`, {
        method: 'PATCH',
        body: JSON.stringify({ draftNotes }),
      });
      if (res.ok) {
        setSavedMsg('Draft notes saved. MaintainerOS never publishes releases automatically.');
        load();
      } else {
        setErrorMsg('Failed to save draft release notes.');
      }
    } catch {
      setErrorMsg('Unable to save draft release notes.');
    }
  };

  const toggleChecklist = async (rel: ReleaseRecord, itemId: string) => {
    const next = rel.checklistJson.map((c) => (c.id === itemId ? { ...c, checked: !c.checked } : c));
    setReleases((prev) => prev.map((r) => (r.id === rel.id ? { ...r, checklistJson: next } : r)));
    await authFetch(`/api/v1/releases/${rel.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ checklistJson: next }),
    });
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-[#93A0B8]">
        Review synced GitHub releases, track readiness checklists, and prepare editable draft notes
        from merged pull requests. Releases are never published automatically.
      </p>
      {savedMsg && <p className="text-xs text-emerald-400">{savedMsg}</p>}
      {errorMsg && <p role="alert" className="text-xs text-rose-400">{errorMsg}</p>}
      {loading ? (
        <div className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-10 text-sm text-[#93A0B8]">
          Loading releases...
        </div>
      ) : releases.length === 0 ? (
        <div className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-10 text-sm text-[#93A0B8]">
          No GitHub releases found in connected repositories yet.
        </div>
      ) : (
        <div className="space-y-5">
          {releases.map((rel) => (
            <article key={rel.id} className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <a
                    href={rel.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-mono text-base font-semibold text-[#22D3EE] hover:underline"
                  >
                    <span>{rel.tagName}</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                  <p className="text-xs text-[#93A0B8] tabular-nums">
                    {rel.repoFullName} · {rel.name} ·{' '}
                    {rel.publishedAt ? new Date(rel.publishedAt).toLocaleDateString() : 'Draft'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => generateDraft(rel)}
                  className="rounded-md border border-[#1E2638] bg-[#141925] px-3 py-1.5 text-xs font-medium text-[#E6EBF5] hover:border-[#6366F1] cursor-pointer"
                >
                  Generate draft notes
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-[#E6EBF5]">Release readiness checklist</h3>
                  <ul className="space-y-2">
                    {rel.checklistJson.map((item) => (
                      <li key={item.id}>
                        <label className="flex items-center gap-2.5 text-xs text-[#93A0B8] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={item.checked}
                            onChange={() => toggleChecklist(rel, item.id)}
                            className="accent-[#6366F1]"
                          />
                          <span className={item.checked ? 'line-through text-[#93A0B8]/70' : 'text-[#E6EBF5]'}>
                            {item.label}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>

                {editingId === rel.id || rel.draftNotes ? (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-[#E6EBF5]">Editable draft release notes</h3>
                    <textarea
                      rows={6}
                      aria-label={`Draft release notes for ${rel.tagName}`}
                      value={editingId === rel.id ? draftNotes : rel.draftNotes ?? ''}
                      onChange={(e) => {
                        setEditingId(rel.id);
                        setDraftNotes(e.target.value);
                      }}
                      className="w-full rounded-md border border-[#1E2638] bg-[#090B10] p-3 font-mono text-xs text-[#E6EBF5]"
                    />
                    {editingId === rel.id && (
                      <button
                        type="button"
                        onClick={() => saveDraft(rel.id)}
                        className="rounded-md bg-[#6366F1] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#5558E6] cursor-pointer"
                      >
                        Save draft
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-[#93A0B8] line-clamp-5">
                    {rel.body || 'No release body recorded on GitHub.'}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function AutomationsView({ repositories }: { repositories: RepositoryRecord[] }) {
  const [automations, setAutomations] = useState<AutomationRecord[]>([]);
  const [executions, setExecutions] = useState<AutomationExecutionRecord[]>([]);
  const [name, setName] = useState('');
  const [triggerEvent, setTriggerEvent] = useState('issue.label_recommendation');
  const [repoId, setRepoId] = useState('');
  const [dryRun, setDryRun] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const load = async () => {
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/v1/automations');
      if (!res.ok) {
        setErrorMsg('Failed to load automations.');
        return;
      }
      const data = (await res.json()) as {
        automations?: AutomationRecord[];
        executions?: AutomationExecutionRecord[];
      };
      setAutomations(data.automations ?? []);
      setExecutions(data.executions ?? []);
    } catch {
      setErrorMsg('Unable to reach automations API.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setErrorMsg(null);
    setMsg(null);
    try {
      const res = await authFetch('/api/v1/automations', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          triggerEvent,
          actions: ['notify_maintainers'],
          repositoryId: repoId ? Number(repoId) : null,
          dryRun,
          enabled: true,
        }),
      });
      if (res.ok) {
        setName('');
        setMsg('Automation rule created.');
        load();
      } else {
        setErrorMsg('Failed to create automation rule.');
      }
    } catch {
      setErrorMsg('Unable to create automation rule.');
    }
  };

  const toggleField = async (a: AutomationRecord, field: 'enabled' | 'dryRun') => {
    setErrorMsg(null);
    const res = await authFetch(`/api/v1/automations/${a.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ [field]: !a[field] }),
    });
    if (!res.ok) {
      setErrorMsg('Failed to update automation rule.');
      return;
    }
    load();
  };

  const runNow = async (id: number) => {
    setErrorMsg(null);
    const res = await authFetch(`/api/v1/automations/${id}/run`, { method: 'POST' });
    if (!res.ok) {
      setErrorMsg('Failed to execute automation rule.');
      return;
    }
    const data = (await res.json()) as { executionsRecorded?: number };
    setMsg(`Executed automation across synced repositories (${data.executionsRecorded ?? 0} run(s)).`);
    load();
  };

  return (
    <div className="space-y-8">
      <form onSubmit={handleCreate} className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#E6EBF5]">Create automation workflow</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            aria-label="Workflow name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Workflow name"
            className="rounded-md border border-[#1E2638] bg-[#090B10] px-3 py-2 text-xs text-[#E6EBF5]"
          />
          <select
            aria-label="Trigger event"
            value={triggerEvent}
            onChange={(e) => setTriggerEvent(e.target.value)}
            className="rounded-md border border-[#1E2638] bg-[#090B10] px-3 py-2 text-xs text-[#E6EBF5]"
          >
            <option value="issue.label_recommendation">Issue label recommendation</option>
            <option value="issue.stale">Stale issue reminder</option>
            <option value="pr.needs_review">PR needs review</option>
            <option value="pr.risk_alert">High-risk PR alert</option>
            <option value="release.checklist">Release readiness checklist</option>
          </select>
          <select
            aria-label="Target repository"
            value={repoId}
            onChange={(e) => setRepoId(e.target.value)}
            className="rounded-md border border-[#1E2638] bg-[#090B10] px-3 py-2 text-xs text-[#E6EBF5]"
          >
            <option value="">All repositories</option>
            {repositories.map((r) => (
              <option key={r.id} value={String(r.id)}>{r.fullName}</option>
            ))}
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Rule</span>
          </button>
        </div>
        <label className="inline-flex items-center gap-2 text-xs text-[#93A0B8] cursor-pointer">
          <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} className="accent-[#6366F1]" />
          <span>Start in safe dry-run mode (logs matches without emitting notifications)</span>
        </label>
        {msg && <p className="text-xs text-[#22D3EE]">{msg}</p>}
        {errorMsg && <p role="alert" className="text-xs text-rose-400">{errorMsg}</p>}
      </form>

      <section className="rounded-lg border border-[#1E2638] bg-[#0F131C] divide-y divide-[#1E2638]">
        {automations.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#E6EBF5]">{a.name}</p>
              <p className="mt-1 text-xs text-[#93A0B8] tabular-nums">
                Trigger: {a.triggerEvent} · {a.enabled ? 'Enabled' : 'Paused'} ·{' '}
                {a.dryRun ? 'Dry-run mode' : 'Live alerts'} · Runs: {a.runCount}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => toggleField(a, 'dryRun')}
                className="rounded border border-[#1E2638] px-2.5 py-1 text-xs text-[#E6EBF5] hover:border-[#22D3EE] cursor-pointer"
              >
                {a.dryRun ? 'Go Live' : 'Dry Run'}
              </button>
              <button
                type="button"
                onClick={() => toggleField(a, 'enabled')}
                className="rounded border border-[#1E2638] px-2.5 py-1 text-xs text-[#E6EBF5] cursor-pointer"
              >
                {a.enabled ? 'Pause' : 'Enable'}
              </button>
              <button
                type="button"
                onClick={() => runNow(a.id)}
                className="inline-flex items-center gap-1 rounded border border-[#1E2638] bg-[#141925] px-2.5 py-1 text-xs text-[#22D3EE] cursor-pointer"
              >
                <Play className="h-3 w-3" aria-hidden="true" />
                <span>Run</span>
              </button>
              {confirmDeleteId === a.id ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await authFetch(`/api/v1/automations/${a.id}`, { method: 'DELETE' });
                      setConfirmDeleteId(null);
                      if (!res.ok) {
                        setErrorMsg('Failed to delete automation rule.');
                        return;
                      }
                      setMsg(`Deleted rule "${a.name}".`);
                      load();
                    }}
                    className="rounded bg-rose-600 px-2 py-1 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="text-xs text-[#93A0B8] hover:text-[#E6EBF5] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  aria-label={`Delete ${a.name}`}
                  onClick={() => setConfirmDeleteId(a.id)}
                  className="rounded border border-[#1E2638] p-1 text-[#93A0B8] hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-lg border border-[#1E2638] bg-[#0F131C]">
        <div className="border-b border-[#1E2638] px-6 py-4">
          <h3 className="text-sm font-semibold text-[#E6EBF5]">Execution history</h3>
        </div>
        {executions.length === 0 ? (
          <p className="px-6 py-6 text-xs text-[#93A0B8]">No executions recorded yet. Click Run on any rule to test it.</p>
        ) : (
          <ul className="divide-y divide-[#1E2638] text-xs">
            {executions.map((ex) => (
              <li key={ex.id} className="px-6 py-3">
                <p className="text-[#E6EBF5]">{ex.summary}</p>
                <p className="mt-0.5 text-[#93A0B8] tabular-nums">
                  {new Date(ex.executedAt).toLocaleString()} · {ex.dryRun ? 'dry-run' : 'live'} · status: {ex.status}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function NotificationsView({ onCountChange }: { onCountChange: () => void }) {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/v1/notifications');
      if (!res.ok) {
        setErrorMsg('Failed to load notifications.');
        return;
      }
      const data = (await res.json()) as { notifications?: NotificationRecord[] };
      setItems(data.notifications ?? []);
      onCountChange();
    } catch {
      setErrorMsg('Unable to reach notifications API.');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      {errorMsg && <p role="alert" className="text-xs text-rose-400">{errorMsg}</p>}
      <div className="flex items-center justify-between">
        <p className="text-sm text-[#93A0B8]">
          Deduplicated alerts for triage, PR risk, sync errors, and releases.
        </p>
        <button
          type="button"
          onClick={async () => {
            await authFetch('/api/v1/notifications/all/read', { method: 'POST' });
            load();
          }}
          className="rounded-md border border-[#1E2638] bg-[#0F131C] px-3 py-1.5 text-xs text-[#E6EBF5] hover:border-[#6366F1] cursor-pointer"
        >
          Mark all read
        </button>
      </div>

      <div className="rounded-lg border border-[#1E2638] bg-[#0F131C] divide-y divide-[#1E2638]">
        {items.length === 0 ? (
          <p className="px-6 py-10 text-sm text-[#93A0B8]">No notifications yet.</p>
        ) : (
          items.map((n) => (
            <div key={n.id} className="flex items-start justify-between gap-4 px-6 py-4">
              <div>
                <p className={`text-sm font-medium ${n.read ? 'text-[#93A0B8]' : 'text-[#E6EBF5]'}`}>
                  {n.title}
                </p>
                <p className="mt-1 text-xs text-[#93A0B8]">{n.message}</p>
                <p className="mt-1 text-[11px] text-[#93A0B8] tabular-nums">
                  {n.type} · {n.severity} · {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>
              {!n.read && (
                <button
                  type="button"
                  onClick={async () => {
                    await authFetch(`/api/v1/notifications/${n.id}/read`, { method: 'POST' });
                    load();
                  }}
                  className="text-xs text-[#22D3EE] hover:underline shrink-0 cursor-pointer"
                >
                  Mark read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

interface SettingsViewProps {
  githubStatus: GitHubStatus | null;
  onGitHubChange: () => void;
  onAccountDeleted: () => void;
}

export function SettingsView({ githubStatus, onGitHubChange, onAccountDeleted }: SettingsViewProps) {
  const [aiProviders, setAiProviders] = useState<AiProviderStatus[]>([]);
  const [activeProvider, setActiveProvider] = useState<AiProviderStatus['id']>('builtin-heuristic');
  const [model, setModel] = useState('gemini-helium');
  const [allowExternal, setAllowExternal] = useState(false);
  const [usage, setUsage] = useState({ totalRequests: 0, totalTokensEstimated: 0 });
  const [auditLogs, setAuditLogs] = useState<
    Array<{ id: number; action: string; resourceType: string; createdAt: string }>
  >([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = async () => {
    const res = await authFetch('/api/v1/settings');
    const data = (await res.json()) as {
      aiProviders: AiProviderStatus[];
      aiConfig: {
        activeProvider: AiProviderStatus['id'];
        model: string;
        allowExternalContentSend: boolean;
        totalRequests: number;
        totalTokensEstimated: number;
      };
      auditLogs: typeof auditLogs;
    };
    setAiProviders(data.aiProviders ?? []);
    if (data.aiConfig) {
      setActiveProvider(data.aiConfig.activeProvider);
      setModel(data.aiConfig.model);
      setAllowExternal(data.aiConfig.allowExternalContentSend);
      setUsage({
        totalRequests: data.aiConfig.totalRequests,
        totalTokensEstimated: data.aiConfig.totalTokensEstimated,
      });
    }
    setAuditLogs(data.auditLogs ?? []);
  };

  useEffect(() => {
    load();
  }, []);

  const saveAiSettings = async () => {
    setStatusMsg(null);
    const res = await authFetch('/api/v1/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        aiConfig: {
          activeProvider,
          model,
          allowExternalContentSend: allowExternal,
        },
      }),
    });
    if (res.ok) setStatusMsg('AI provider preferences saved.');
  };

  const callbackUrl = `${window.location.origin}/auth/callback`;

  return (
    <div className="space-y-8 max-w-4xl">
      <section className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#E6EBF5]">GitHub OAuth Integration</h2>
        <p className="text-xs leading-relaxed text-[#93A0B8]">
          Connecting GitHub raises your API rate limit from 60 to 5,000 requests/hour, unlocks
          private repositories, and lets you push explicitly approved labels back to GitHub.
          MaintainerOS never auto-closes issues, merges PRs, or publishes releases.
        </p>
        <ul className="text-xs text-[#93A0B8] space-y-1 list-disc pl-5">
          <li><code className="font-mono text-[#E6EBF5]">read:user</code> — reads your GitHub login and avatar.</li>
          <li><code className="font-mono text-[#E6EBF5]">user:email</code> — reads account email metadata.</li>
          <li><code className="font-mono text-[#E6EBF5]">public_repo</code> — reads public repository data and applies labels only when you click Approve.</li>
        </ul>
        <GitHubConnectButton status={githubStatus} onChanged={onGitHubChange} />
        <div className="rounded-md border border-[#1E2638] bg-[#090B10] p-3 text-xs space-y-1">
          <p className="text-[#93A0B8]">
            Session token storage:{' '}
            <span className="font-mono text-[#E6EBF5]">
              {githubStatus?.sessionStorageMode === 'postgres-encrypted'
                ? 'Encrypted in PostgreSQL (AES-256-GCM)'
                : 'In-memory (ephemeral — set TOKEN_ENCRYPTION_KEY for persistent encrypted storage)'}
            </span>
          </p>
          <p className="text-[#93A0B8]">Authorization callback URL for your GitHub OAuth App:</p>
          <p className="font-mono text-[#22D3EE] break-all">{callbackUrl}</p>
        </div>
      </section>

      <section className="rounded-lg border border-[#1E2638] bg-[#0F131C] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#E6EBF5]">Optional AI Assistance Engine</h2>
          <span className="font-mono text-xs text-[#93A0B8] tabular-nums">
            {usage.totalRequests} requests · ~{usage.totalTokensEstimated.toLocaleString()} tokens
          </span>
        </div>
        <p className="text-xs text-[#93A0B8]">
          MaintainerOS runs completely without paid AI APIs using the Built-in Deterministic Engine.
          External providers use server-side environment secrets and require explicit consent before
          any issue or PR content leaves the server.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {aiProviders.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setActiveProvider(p.id);
                setModel(p.defaultModel);
              }}
              className={`rounded-md border p-4 text-left transition-colors cursor-pointer ${
                activeProvider === p.id
                  ? 'border-[#6366F1] bg-[#141925]'
                  : 'border-[#1E2638] bg-[#090B10] hover:border-[#2F3B54]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#E6EBF5]">{p.label}</span>
                <span className={`text-[11px] ${p.configured ? 'text-emerald-400' : 'text-[#93A0B8]'}`}>
                  {p.configured ? 'Ready' : 'Env unset'}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#93A0B8]">{p.description}</p>
            </button>
          ))}
        </div>

        <label className="flex items-start gap-2.5 text-xs text-[#93A0B8] cursor-pointer">
          <input
            type="checkbox"
            checked={allowExternal}
            onChange={(e) => setAllowExternal(e.target.checked)}
            className="mt-0.5 accent-[#6366F1]"
          />
          <span>
            I explicitly consent to sending untrusted repository issue/PR excerpts (wrapped against
            prompt injection) to the selected external provider when I click Generate Summary.
          </span>
        </label>

        <button
          type="button"
          onClick={saveAiSettings}
          className="rounded-md bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#5558E6] cursor-pointer"
        >
          Save AI preferences
        </button>
        {statusMsg && <p className="text-xs text-emerald-400">{statusMsg}</p>}
      </section>

      <section className="rounded-lg border border-[#1E2638] bg-[#0F131C]">
        <div className="border-b border-[#1E2638] px-6 py-4">
          <h2 className="text-sm font-semibold text-[#E6EBF5]">Recent security & audit log</h2>
        </div>
        <ul className="divide-y divide-[#1E2638] text-xs">
          {auditLogs.length === 0 ? (
            <li className="px-6 py-4 text-[#93A0B8]">No audit entries yet.</li>
          ) : (
            auditLogs.map((log) => (
              <li key={log.id} className="flex items-center justify-between px-6 py-3">
                <span className="font-mono text-[#E6EBF5]">
                  {log.action} · {log.resourceType}
                </span>
                <span className="text-[#93A0B8] tabular-nums">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="rounded-lg border border-rose-500/30 bg-[#0F131C] p-6 space-y-3">
        <h2 className="text-sm font-semibold text-rose-300">Delete workspace data</h2>
        <p className="text-xs text-[#93A0B8]">
          Permanently removes your user record, connected repositories, synced issues, PRs,
          automations, notifications, and audit history from PostgreSQL.
        </p>
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="rounded-md border border-rose-500/50 px-4 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/10 cursor-pointer"
          >
            Delete workspace
          </button>
        ) : (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                await authFetch('/api/v1/account', { method: 'DELETE' });
                onAccountDeleted();
              }}
              className="rounded-md bg-rose-600 px-4 py-2 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
            >
              Confirm permanent deletion
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="text-xs text-[#93A0B8] hover:text-[#E6EBF5] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
