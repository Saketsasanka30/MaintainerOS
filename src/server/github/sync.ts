import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  contributors,
  issues,
  notifications,
  pullRequests,
  releases,
  repositories,
  repositorySyncs,
} from '../../db/schema.ts';
import { analyzeIssuesBatch, type RawIssueInput } from '../intelligence/issues.ts';
import { analyzePullRequest, type ReviewRulesConfig } from '../intelligence/pullRequests.ts';
import { runAutomationsForRepository } from '../intelligence/automations.ts';
import { GitHubApiError, githubFetch, sanitizeExternalUrl } from './client.ts';

interface GhRepo {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  description: string | null;
  default_branch: string;
  language: string | null;
  license: { spdx_id?: string | null } | null;
  stargazers_count: number;
  forks_count: number;
  watchers_count: number;
  open_issues_count: number;
  html_url: string;
  private: boolean;
  archived: boolean;
}

interface GhIssueItem {
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed';
  user: { login: string; avatar_url: string } | null;
  html_url: string;
  comments: number;
  reactions?: { total_count?: number };
  labels: Array<{ name: string }>;
  pull_request?: unknown;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

interface GhPullItem {
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed';
  user: { login: string; avatar_url: string } | null;
  html_url: string;
  head: { ref: string; sha: string };
  base: { ref: string };
  draft: boolean;
  labels: Array<{ name: string }>;
  created_at: string;
  updated_at: string;
  merged_at: string | null;
}

interface GhPullDetail {
  additions: number;
  deletions: number;
  changed_files: number;
  mergeable_state?: string;
}

interface GhPullFile {
  filename: string;
}

interface GhContributor {
  login: string;
  avatar_url: string;
  html_url: string;
  contributions: number;
  type?: string;
}

interface GhRelease {
  id: number;
  tag_name: string;
  name: string | null;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  html_url: string;
  published_at: string | null;
}

interface GhCommit {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: { name: string; date: string } | null;
  };
  author: { login: string } | null;
}

interface GhContentItem {
  name: string;
  type: string;
}

interface GhCheckRunsResponse {
  check_runs: Array<{ conclusion: string | null; status: string }>;
}

const DEFAULT_REVIEW_RULES: ReviewRulesConfig = {
  requireDescription: true,
  requireTests: true,
  maxFilesBeforeRisk: 15,
  maxLinesBeforeRisk: 500,
  riskyPaths: ['.github/workflows', 'migrations/', 'prisma/', 'auth', 'security', 'package-lock.json', 'bun.lock'],
};

export class SyncInProgressError extends Error {
  status = 409;
  constructor(repoId: number) {
    super(`A synchronization is already running for repository #${repoId}.`);
    this.name = 'SyncInProgressError';
  }
}

const activeRepoSyncs = new Set<number>();

export async function syncRepositoryFromGitHub(
  repoId: number,
  userId: number,
  token: string | null,
  triggerType: 'manual' | 'import' | 'webhook' = 'manual',
) {
  if (activeRepoSyncs.has(repoId)) {
    throw new SyncInProgressError(repoId);
  }
  activeRepoSyncs.add(repoId);
  try {
    return await executeRepositorySync(repoId, userId, token, triggerType);
  } finally {
    activeRepoSyncs.delete(repoId);
  }
}

async function executeRepositorySync(
  repoId: number,
  userId: number,
  token: string | null,
  triggerType: 'manual' | 'import' | 'webhook' = 'manual',
) {
  const [repo] = await db
    .select()
    .from(repositories)
    .where(and(eq(repositories.id, repoId), eq(repositories.userId, userId)));

  if (!repo) {
    throw new Error('Repository not found.');
  }

  const [syncLog] = await db
    .insert(repositorySyncs)
    .values({ repositoryId: repo.id, triggerType, status: 'running' })
    .returning();

  await db
    .update(repositories)
    .set({ syncStatus: 'syncing', syncError: null, updatedAt: new Date() })
    .where(eq(repositories.id, repo.id));

  let rateLimitRemaining: number | null = null;
  const ownerEnc = encodeURIComponent(repo.owner);
  const nameEnc = encodeURIComponent(repo.name);
  const basePath = `/repos/${ownerEnc}/${nameEnc}`;

  try {
    const repoResp = await githubFetch<GhRepo>(basePath, { token });
    rateLimitRemaining = repoResp.rateLimitRemaining;
    const ghRepo = repoResp.data;

    // Parallel light fetches respecting rate limit budgets
    const [contentsRes, issuesRes, prsRes, contribRes, releasesRes, commitsRes] =
      await Promise.allSettled([
        githubFetch<GhContentItem[]>(`${basePath}/contents`, { token }),
        githubFetch<GhIssueItem[]>(`${basePath}/issues?state=all&per_page=50&sort=updated`, { token }),
        githubFetch<GhPullItem[]>(`${basePath}/pulls?state=all&per_page=40&sort=updated`, { token }),
        githubFetch<GhContributor[]>(`${basePath}/contributors?per_page=40`, { token }),
        githubFetch<GhRelease[]>(`${basePath}/releases?per_page=20`, { token }),
        githubFetch<GhCommit[]>(`${basePath}/commits?per_page=15`, { token }),
      ]);

    // Documentation completeness check from root contents
    let readmePresent = false;
    let contributingPresent = false;
    let securityMdPresent = false;
    let codeOfConductPresent = false;
    let licensePresent = Boolean(ghRepo.license?.spdx_id);

    if (contentsRes.status === 'fulfilled' && Array.isArray(contentsRes.value.data)) {
      const names = new Set(contentsRes.value.data.map((i) => i.name.toLowerCase()));
      readmePresent = [...names].some((n) => n.startsWith('readme'));
      contributingPresent = [...names].some((n) => n.startsWith('contributing'));
      securityMdPresent = [...names].some((n) => n.startsWith('security'));
      codeOfConductPresent = [...names].some((n) => n.startsWith('code_of_conduct'));
      licensePresent = licensePresent || [...names].some((n) => n.startsWith('license'));
    }

    // Contributors
    const contributorRows =
      contribRes.status === 'fulfilled' && Array.isArray(contribRes.value.data)
        ? contribRes.value.data.filter((c) => c.type !== 'Bot')
        : [];
    const topLogins = contributorRows.slice(0, 10).map((c) => c.login);

    // Issues (filter out PRs which GitHub returns inside /issues)
    const ghIssues =
      issuesRes.status === 'fulfilled' && Array.isArray(issuesRes.value.data)
        ? issuesRes.value.data.filter((i) => !i.pull_request)
        : [];

    const rawIssues: RawIssueInput[] = ghIssues.map((i) => ({
      githubNumber: i.number,
      title: i.title,
      body: i.body ?? '',
      state: i.state,
      labels: i.labels.map((l) => l.name),
      commentsCount: i.comments ?? 0,
      reactionsCount: i.reactions?.total_count ?? 0,
      createdAt: new Date(i.created_at),
      updatedAt: new Date(i.updated_at),
    }));

    const issueIntelMap = analyzeIssuesBatch(rawIssues, repo.staleIssueDays, topLogins);

    for (const issue of ghIssues) {
      const intel = issueIntelMap.get(issue.number)!;
      await db
        .insert(issues)
        .values({
          repositoryId: repo.id,
          githubNumber: issue.number,
          title: issue.title,
          body: issue.body ?? '',
          state: issue.state,
          authorLogin: issue.user?.login ?? 'ghost',
          authorAvatar: sanitizeExternalUrl(issue.user?.avatar_url),
          htmlUrl: sanitizeExternalUrl(issue.html_url),
          commentsCount: issue.comments ?? 0,
          reactionsCount: issue.reactions?.total_count ?? 0,
          labelsJson: issue.labels.map((l) => l.name),
          category: intel.category,
          categoryReason: intel.categoryReason,
          urgency: intel.urgency,
          urgencyReason: intel.urgencyReason,
          missingInfoJson: intel.missingInfo,
          recommendedLabelsJson: intel.recommendedLabels,
          recommendedAssignee: intel.recommendedAssignee,
          duplicateOfNumber: intel.duplicateOfNumber,
          duplicateConfidence: intel.duplicateConfidence,
          duplicateReason: intel.duplicateReason,
          isAwaitingResponse: intel.isAwaitingResponse,
          isAwaitingRepro: intel.isAwaitingRepro,
          isStale: intel.isStale,
          isBeginnerFriendly: intel.isBeginnerFriendly,
          beginnerReason: intel.beginnerReason,
          createdAtGithub: new Date(issue.created_at),
          updatedAtGithub: new Date(issue.updated_at),
          closedAtGithub: issue.closed_at ? new Date(issue.closed_at) : null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [issues.repositoryId, issues.githubNumber],
          set: {
            title: issue.title,
            body: issue.body ?? '',
            state: issue.state,
            commentsCount: issue.comments ?? 0,
            reactionsCount: issue.reactions?.total_count ?? 0,
            labelsJson: issue.labels.map((l) => l.name),
            category: intel.category,
            categoryReason: intel.categoryReason,
            urgency: intel.urgency,
            urgencyReason: intel.urgencyReason,
            missingInfoJson: intel.missingInfo,
            recommendedLabelsJson: intel.recommendedLabels,
            recommendedAssignee: intel.recommendedAssignee,
            duplicateOfNumber: intel.duplicateOfNumber,
            duplicateConfidence: intel.duplicateConfidence,
            duplicateReason: intel.duplicateReason,
            isAwaitingResponse: intel.isAwaitingResponse,
            isAwaitingRepro: intel.isAwaitingRepro,
            isStale: intel.isStale,
            isBeginnerFriendly: intel.isBeginnerFriendly,
            beginnerReason: intel.beginnerReason,
            updatedAtGithub: new Date(issue.updated_at),
            closedAtGithub: issue.closed_at ? new Date(issue.closed_at) : null,
            updatedAt: new Date(),
          },
        });
    }

    // Pull Requests (enrich up to 6 open PRs with detailed file/CI data to respect rate limits)
    const ghPrs =
      prsRes.status === 'fulfilled' && Array.isArray(prsRes.value.data) ? prsRes.value.data : [];
    const rules = repo.reviewRulesJson ?? DEFAULT_REVIEW_RULES;

    const enrichBudget = token ? 10 : 4;
    let enrichedCount = 0;

    for (const pr of ghPrs) {
      let additions: number | null = null;
      let deletions: number | null = null;
      let changedFiles: number | null = null;
      let changedFilenames: string[] = [];
      let mergeableState = 'unknown';
      let ciStatus = 'unknown';

      if (pr.state === 'open' && enrichedCount < enrichBudget) {
        enrichedCount += 1;
        const [detailRes, filesRes, checksRes] = await Promise.allSettled([
          githubFetch<GhPullDetail>(`${basePath}/pulls/${pr.number}`, { token }),
          githubFetch<GhPullFile[]>(`${basePath}/pulls/${pr.number}/files?per_page=30`, { token }),
          githubFetch<GhCheckRunsResponse>(
            `${basePath}/commits/${encodeURIComponent(pr.head.sha)}/check-runs`,
            { token },
          ),
        ]);
        if (detailRes.status === 'fulfilled') {
          additions = detailRes.value.data.additions;
          deletions = detailRes.value.data.deletions;
          changedFiles = detailRes.value.data.changed_files;
          mergeableState = detailRes.value.data.mergeable_state ?? 'unknown';
          rateLimitRemaining = detailRes.value.rateLimitRemaining ?? rateLimitRemaining;
        }
        if (filesRes.status === 'fulfilled' && Array.isArray(filesRes.value.data)) {
          changedFilenames = filesRes.value.data.map((f) => f.filename);
        }
        if (checksRes.status === 'fulfilled' && Array.isArray(checksRes.value.data.check_runs)) {
          const runs = checksRes.value.data.check_runs;
          if (runs.length > 0) {
            if (runs.some((r) => r.conclusion === 'failure' || r.conclusion === 'timed_out')) {
              ciStatus = 'failure';
            } else if (runs.some((r) => r.status !== 'completed')) {
              ciStatus = 'pending';
            } else if (runs.every((r) => r.conclusion === 'success' || r.conclusion === 'skipped' || r.conclusion === 'neutral')) {
              ciStatus = 'success';
            }
          }
        }
      }

      const normalizedState: 'open' | 'closed' | 'merged' = pr.merged_at
        ? 'merged'
        : pr.state === 'open'
          ? 'open'
          : 'closed';

      const intel = analyzePullRequest(
        {
          githubNumber: pr.number,
          title: pr.title,
          body: pr.body ?? '',
          state: normalizedState,
          authorLogin: pr.user?.login ?? 'ghost',
          draft: Boolean(pr.draft),
          labels: pr.labels.map((l) => l.name),
          additions,
          deletions,
          changedFiles,
          changedFilenames,
          ciStatus,
          createdAt: new Date(pr.created_at),
          updatedAt: new Date(pr.updated_at),
        },
        rules,
        repo.stalePrDays,
        topLogins,
      );

      await db
        .insert(pullRequests)
        .values({
          repositoryId: repo.id,
          githubNumber: pr.number,
          title: pr.title,
          body: pr.body ?? '',
          state: normalizedState,
          authorLogin: pr.user?.login ?? 'ghost',
          authorAvatar: sanitizeExternalUrl(pr.user?.avatar_url),
          htmlUrl: sanitizeExternalUrl(pr.html_url),
          headBranch: pr.head?.ref ?? '',
          baseBranch: pr.base?.ref ?? 'main',
          draft: Boolean(pr.draft),
          mergeableState,
          ciStatus,
          additions,
          deletions,
          changedFiles,
          changedFilenamesJson: changedFilenames,
          reviewStatus: pr.draft ? 'draft' : normalizedState === 'open' ? 'pending' : normalizedState,
          isStale: intel.isStale,
          missingDescription: intel.missingDescription,
          missingTests: intel.missingTests,
          riskLevel: intel.riskLevel,
          riskReasonsJson: intel.riskReasons,
          recommendedReviewersJson: intel.recommendedReviewers,
          summaryText: intel.summaryText,
          labelsJson: pr.labels.map((l) => l.name),
          createdAtGithub: new Date(pr.created_at),
          updatedAtGithub: new Date(pr.updated_at),
          mergedAtGithub: pr.merged_at ? new Date(pr.merged_at) : null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [pullRequests.repositoryId, pullRequests.githubNumber],
          set: {
            title: pr.title,
            body: pr.body ?? '',
            state: normalizedState,
            draft: Boolean(pr.draft),
            mergeableState,
            ciStatus,
            additions: additions ?? undefined,
            deletions: deletions ?? undefined,
            changedFiles: changedFiles ?? undefined,
            changedFilenamesJson: changedFilenames.length > 0 ? changedFilenames : undefined,
            reviewStatus: pr.draft ? 'draft' : normalizedState === 'open' ? 'pending' : normalizedState,
            isStale: intel.isStale,
            missingDescription: intel.missingDescription,
            missingTests: intel.missingTests,
            riskLevel: intel.riskLevel,
            riskReasonsJson: intel.riskReasons,
            recommendedReviewersJson: intel.recommendedReviewers,
            summaryText: intel.summaryText,
            labelsJson: pr.labels.map((l) => l.name),
            updatedAtGithub: new Date(pr.updated_at),
            mergedAtGithub: pr.merged_at ? new Date(pr.merged_at) : null,
            updatedAt: new Date(),
          },
        });
    }

    // Aggregate contributor metrics transparently from synced issues/PRs + GitHub contributions
    const mergedByLogin = new Map<string, number>();
    const openPrsByLogin = new Map<string, number>();
    const issuesByLogin = new Map<string, number>();

    for (const pr of ghPrs) {
      const login = pr.user?.login ?? 'ghost';
      if (pr.merged_at) mergedByLogin.set(login, (mergedByLogin.get(login) ?? 0) + 1);
      if (pr.state === 'open') openPrsByLogin.set(login, (openPrsByLogin.get(login) ?? 0) + 1);
    }
    for (const issue of ghIssues) {
      const login = issue.user?.login ?? 'ghost';
      issuesByLogin.set(login, (issuesByLogin.get(login) ?? 0) + 1);
    }

    for (const c of contributorRows) {
      await db
        .insert(contributors)
        .values({
          repositoryId: repo.id,
          login: c.login,
          avatarUrl: sanitizeExternalUrl(c.avatar_url),
          htmlUrl: sanitizeExternalUrl(c.html_url),
          contributionsCount: c.contributions,
          mergedPrsCount: mergedByLogin.get(c.login) ?? 0,
          issuesCount: issuesByLogin.get(c.login) ?? 0,
          openPrsCount: openPrsByLogin.get(c.login) ?? 0,
          isFirstTime: c.contributions <= 1,
          lastActiveAt: new Date(),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [contributors.repositoryId, contributors.login],
          set: {
            avatarUrl: sanitizeExternalUrl(c.avatar_url),
            contributionsCount: c.contributions,
            mergedPrsCount: mergedByLogin.get(c.login) ?? 0,
            issuesCount: issuesByLogin.get(c.login) ?? 0,
            openPrsCount: openPrsByLogin.get(c.login) ?? 0,
            isFirstTime: c.contributions <= 1,
            updatedAt: new Date(),
          },
        });
    }

    // Releases
    const ghReleases =
      releasesRes.status === 'fulfilled' && Array.isArray(releasesRes.value.data)
        ? releasesRes.value.data
        : [];
    for (const rel of ghReleases) {
      const breakingMatches = (rel.body || '')
        .split('\n')
        .filter((line) => /breaking/i.test(line))
        .slice(0, 6);
      await db
        .insert(releases)
        .values({
          repositoryId: repo.id,
          githubId: rel.id,
          tagName: rel.tag_name,
          name: rel.name || rel.tag_name,
          body: rel.body ?? '',
          draft: rel.draft,
          prerelease: rel.prerelease,
          htmlUrl: sanitizeExternalUrl(rel.html_url),
          publishedAt: rel.published_at ? new Date(rel.published_at) : null,
          breakingChangesJson: breakingMatches,
          checklistJson: [
            { id: 'ci', label: 'All required CI checks passing on default branch', checked: false },
            { id: 'docs', label: 'CHANGELOG and docs updated for public changes', checked: false },
            { id: 'sec', label: 'Security advisories reviewed', checked: false },
            { id: 'notes', label: 'Draft release notes reviewed by maintainer', checked: false },
          ],
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [releases.repositoryId, releases.tagName],
          set: {
            name: rel.name || rel.tag_name,
            body: rel.body ?? '',
            draft: rel.draft,
            prerelease: rel.prerelease,
            publishedAt: rel.published_at ? new Date(rel.published_at) : null,
            breakingChangesJson: breakingMatches,
            updatedAt: new Date(),
          },
        });
    }

    // Recent commits
    const recentCommits =
      commitsRes.status === 'fulfilled' && Array.isArray(commitsRes.value.data)
        ? commitsRes.value.data.map((cm) => ({
            sha: cm.sha.slice(0, 7),
            message: cm.commit.message.split('\n')[0].slice(0, 140),
            author: cm.author?.login ?? cm.commit.author?.name ?? 'unknown',
            date: cm.commit.author?.date ?? new Date().toISOString(),
            url: sanitizeExternalUrl(cm.html_url),
          }))
        : [];

    const openPrsCount = ghPrs.filter((p) => p.state === 'open').length;
    const latestRel = ghReleases.find((r) => !r.draft) ?? ghReleases[0] ?? null;

    await db
      .update(repositories)
      .set({
        githubId: ghRepo.id,
        description: ghRepo.description ?? '',
        defaultBranch: ghRepo.default_branch,
        language: ghRepo.language,
        licenseSpdx: ghRepo.license?.spdx_id ?? null,
        starsCount: ghRepo.stargazers_count,
        forksCount: ghRepo.forks_count,
        watchersCount: ghRepo.watchers_count,
        openIssuesCount: Math.max(0, ghRepo.open_issues_count - openPrsCount),
        openPrsCount,
        htmlUrl: sanitizeExternalUrl(ghRepo.html_url),
        isPrivate: ghRepo.private,
        isArchived: ghRepo.archived,
        latestReleaseTag: latestRel?.tag_name ?? null,
        latestReleaseDate: latestRel?.published_at ? new Date(latestRel.published_at) : null,
        readmePresent,
        contributingPresent,
        securityMdPresent,
        codeOfConductPresent,
        licensePresent,
        recentCommitsJson: recentCommits,
        syncStatus: 'synced',
        syncError: null,
        lastSyncedAt: new Date(),
        etag: repoResp.etag,
        updatedAt: new Date(),
      })
      .where(eq(repositories.id, repo.id));

    await db
      .update(repositorySyncs)
      .set({
        status: 'completed',
        issuesSynced: ghIssues.length,
        prsSynced: ghPrs.length,
        contributorsSynced: contributorRows.length,
        releasesSynced: ghReleases.length,
        rateLimitRemaining,
        completedAt: new Date(),
      })
      .where(eq(repositorySyncs.id, syncLog.id));

    await runAutomationsForRepository(userId, repo.id, repo.fullName);

    return {
      ok: true,
      issuesSynced: ghIssues.length,
      prsSynced: ghPrs.length,
      contributorsSynced: contributorRows.length,
      releasesSynced: ghReleases.length,
      rateLimitRemaining,
    };
  } catch (err) {
    const message =
      err instanceof GitHubApiError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'Failed to synchronize repository from GitHub.';

    await db
      .update(repositories)
      .set({ syncStatus: 'error', syncError: message, updatedAt: new Date() })
      .where(eq(repositories.id, repo.id));

    await db
      .update(repositorySyncs)
      .set({
        status: 'failed',
        errorMessage: message,
        rateLimitRemaining,
        completedAt: new Date(),
      })
      .where(eq(repositorySyncs.id, syncLog.id));

    const dedupeKey = `sync-err-${repo.id}-${new Date().toISOString().slice(0, 13)}`;
    await db
      .insert(notifications)
      .values({
        userId,
        repositoryId: repo.id,
        type: 'sync',
        severity: 'error',
        title: `Sync failed for ${repo.fullName}`,
        message,
        dedupeKey,
      })
      .onConflictDoNothing({ target: notifications.dedupeKey });

    throw err;
  }
}
