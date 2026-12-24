import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  Bell,
  BookOpen,
  FolderGit2,
  GitPullRequest,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareWarning,
  Settings,
  Shield,
  Tag,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { DocsAndPrivacyView } from './components/DocsAndPrivacyView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { RepositoriesView, RepositoryDetailView } from './components/RepositoriesView.tsx';
import { IssuesView } from './components/IssuesView.tsx';
import { PullRequestsView } from './components/PullRequestsView.tsx';
import { AnalyticsView, ContributorsView } from './components/ContributorsAndAnalyticsViews.tsx';
import {
  AutomationsView,
  NotificationsView,
  ReleasesView,
  SettingsView,
} from './components/ReleasesAutomationsNotificationsSettingsViews.tsx';
import type {
  ContributorRecord,
  GitHubStatus,
  NavPage,
  ReleaseRecord,
  RepositoryRecord,
} from './types.ts';

interface NavItem {
  id: NavPage;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'repositories', label: 'Repositories', icon: FolderGit2 },
  { id: 'issues', label: 'Issues', icon: MessageSquareWarning },
  { id: 'pull-requests', label: 'Pull Requests', icon: GitPullRequest },
  { id: 'contributors', label: 'Contributors', icon: Users },
  { id: 'analytics', label: 'Analytics', icon: Activity },
  { id: 'releases', label: 'Releases', icon: Tag },
  { id: 'automations', label: 'Automations', icon: Workflow },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'docs', label: 'Docs', icon: BookOpen },
  { id: 'privacy', label: 'Privacy', icon: Shield },
];

const PAGE_TITLES: Record<NavPage, string> = {
  overview: 'Overview',
  repositories: 'Repositories',
  'repository-detail': 'Repository Details',
  issues: 'Issue Intelligence',
  'pull-requests': 'Pull Request Intelligence',
  contributors: 'Contributors',
  analytics: 'Health Analytics',
  releases: 'Release Management',
  automations: 'Automations',
  notifications: 'Notifications',
  settings: 'Settings & Integrations',
  docs: 'Documentation',
  privacy: 'Privacy & Security',
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [publicPage, setPublicPage] = useState<'landing' | 'docs' | 'privacy'>('landing');

  const [page, setPage] = useState<NavPage>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [githubStatus, setGithubStatus] = useState<GitHubStatus | null>(null);
  const [overview, setOverview] = useState<any>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [repositories, setRepositories] = useState<RepositoryRecord[]>([]);
  const [selectedRepoDetail, setSelectedRepoDetail] = useState<{
    repository: RepositoryRecord;
    syncs: any[];
    contributors: ContributorRecord[];
    releases: ReleaseRecord[];
  } | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (current) => {
      setUser(current);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!auth.currentUser) return;
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const [meRes, ovRes] = await Promise.all([
        authFetch('/api/v1/me'),
        authFetch('/api/v1/overview'),
      ]);
      if (meRes.ok) {
        const me = (await meRes.json()) as { github: GitHubStatus };
        setGithubStatus(me.github);
      }
      if (ovRes.ok) {
        const ov = await ovRes.json();
        setOverview(ov);
        setRepositories(ov.repositories ?? []);
        setUnreadCount(ov.unreadNotifications ?? 0);
      } else {
        const errBody = (await ovRes.json()) as { error?: string };
        setOverviewError(errBody.error || 'Failed to load workspace overview.');
      }
    } catch {
      setOverviewError('Unable to reach MaintainerOS API.');
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  const handleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setOverview(null);
    setRepositories([]);
    setPublicPage('landing');
    setPage('overview');
  };

  const handleSelectRepo = async (repoId: number) => {
    setActionError(null);
    try {
      const res = await authFetch(`/api/v1/repositories/${repoId}`);
      if (res.ok) {
        const detail = await res.json();
        setSelectedRepoDetail(detail);
        setPage('repository-detail');
      } else {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(body.error || 'Failed to load repository details.');
      }
    } catch {
      setActionError('Unable to reach MaintainerOS API.');
    }
  };

  const handleSyncRepo = async (repoId: number) => {
    setActionError(null);
    try {
      const res = await authFetch(`/api/v1/repositories/${repoId}/sync`, { method: 'POST' });
      if (res.ok) {
        await loadWorkspaceData();
        if (page === 'repository-detail' && selectedRepoDetail?.repository.id === repoId) {
          await handleSelectRepo(repoId);
        }
      } else {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(body.error || 'Repository sync failed.');
      }
    } catch {
      setActionError('Unable to reach MaintainerOS API during sync.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#090B10] flex items-center justify-center text-sm text-[#93A0B8]">
        Loading MaintainerOS...
      </div>
    );
  }

  if (!user) {
    if (publicPage === 'docs' || publicPage === 'privacy') {
      return (
        <div className="min-h-screen bg-[#090B10] text-[#E6EBF5]">
          <DocsAndPrivacyView
            mode={publicPage}
            showBackButton
            onBack={() => setPublicPage('landing')}
          />
        </div>
      );
    }
    return (
      <LandingPage
        onSignIn={handleSignIn}
        signingIn={signingIn}
        authError={authError}
        onOpenPublicPage={(target) => {
          if (target === 'docs' || target === 'privacy') setPublicPage(target);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#090B10] text-[#E6EBF5] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col border-r border-[#1E2638] bg-[#0F131C] shrink-0">
        <div className="px-5 py-5 border-b border-[#1E2638]">
          <button
            type="button"
            onClick={() => setPage('overview')}
            className="font-display text-lg font-bold tracking-tight text-[#E6EBF5] cursor-pointer"
          >
            MaintainerOS
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id || (item.id === 'repositories' && page === 'repository-detail');
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setPage(item.id)}
                className={`flex w-full items-center justify-between gap-2.5 rounded-md px-3 py-2 text-sm transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#141925] text-[#E6EBF5] font-medium'
                    : 'text-[#93A0B8] hover:bg-[#141925]/60 hover:text-[#E6EBF5]'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span className="font-mono text-xs text-[#22D3EE] tabular-nums">{unreadCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#1E2638] p-4 space-y-3">
          <div className="text-xs min-w-0">
            <p className="font-medium text-[#E6EBF5] truncate">{user.displayName || 'Maintainer'}</p>
            <p className="text-[#93A0B8] truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex w-full items-center gap-2 rounded-md border border-[#1E2638] px-3 py-1.5 text-xs text-[#93A0B8] hover:text-[#E6EBF5] hover:border-[#2F3B54] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 flex w-64 flex-col bg-[#0F131C] border-r border-[#1E2638]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#1E2638]">
              <span className="font-display text-lg font-bold text-[#E6EBF5]">MaintainerOS</span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileMenuOpen(false)}
                className="text-[#93A0B8] hover:text-[#E6EBF5]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPage(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm ${
                      page === item.id ? 'bg-[#141925] text-[#E6EBF5]' : 'text-[#93A0B8]'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-[#1E2638] bg-[#090B10]/95 px-6 py-4 backdrop-blur">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden text-[#93A0B8] hover:text-[#E6EBF5]"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <h1 className="font-display text-lg font-semibold text-[#E6EBF5] truncate">
              {PAGE_TITLES[page]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setPage('repositories')}
              className="rounded-md bg-[#6366F1] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#5558E6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Import Repository
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {actionError && (
            <div
              role="alert"
              className="mb-6 flex items-center justify-between gap-4 rounded-md border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="text-rose-200 hover:text-white cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          {page === 'overview' && (
            <OverviewView
              data={overview}
              loading={overviewLoading}
              error={overviewError}
              onNavigate={setPage}
              onSelectRepo={handleSelectRepo}
              onSyncRepo={handleSyncRepo}
            />
          )}

          {page === 'repositories' && (
            <RepositoriesView
              repositories={repositories}
              githubStatus={githubStatus}
              onRefresh={loadWorkspaceData}
              onSelectRepo={handleSelectRepo}
              onSyncRepo={handleSyncRepo}
            />
          )}

          {page === 'repository-detail' && selectedRepoDetail && (
            <RepositoryDetailView
              repository={selectedRepoDetail.repository}
              syncs={selectedRepoDetail.syncs}
              contributors={selectedRepoDetail.contributors}
              releases={selectedRepoDetail.releases}
              onBack={() => setPage('repositories')}
              onSync={() => handleSyncRepo(selectedRepoDetail.repository.id)}
            />
          )}

          {page === 'issues' && <IssuesView repositories={repositories} />}
          {page === 'pull-requests' && <PullRequestsView repositories={repositories} />}
          {page === 'contributors' && <ContributorsView repositories={repositories} />}
          {page === 'analytics' && <AnalyticsView repositories={repositories} />}
          {page === 'releases' && <ReleasesView />}
          {page === 'automations' && <AutomationsView repositories={repositories} />}
          {page === 'notifications' && <NotificationsView onCountChange={loadWorkspaceData} />}
          {page === 'settings' && (
            <SettingsView
              githubStatus={githubStatus}
              onGitHubChange={loadWorkspaceData}
              onAccountDeleted={handleSignOut}
            />
          )}
          {page === 'docs' && <DocsAndPrivacyView mode="docs" />}
          {page === 'privacy' && <DocsAndPrivacyView mode="privacy" />}
        </main>
      </div>
    </div>
  );
}
