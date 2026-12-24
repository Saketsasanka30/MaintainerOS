export type NavPage =
  | 'overview'
  | 'repositories'
  | 'repository-detail'
  | 'issues'
  | 'pull-requests'
  | 'contributors'
  | 'analytics'
  | 'releases'
  | 'automations'
  | 'notifications'
  | 'settings'
  | 'docs'
  | 'privacy';

export interface RepositoryRecord {
  id: number;
  owner: string;
  name: string;
  fullName: string;
  description: string | null;
  defaultBranch: string;
  language: string | null;
  licenseSpdx: string | null;
  starsCount: number;
  forksCount: number;
  watchersCount: number;
  openIssuesCount: number;
  openPrsCount: number;
  htmlUrl: string;
  isPrivate: boolean;
  isArchived: boolean;
  latestReleaseTag: string | null;
  latestReleaseDate: string | null;
  syncStatus: string;
  syncError: string | null;
  lastSyncedAt: string | null;
  readmePresent: boolean;
  contributingPresent: boolean;
  securityMdPresent: boolean;
  codeOfConductPresent: boolean;
  licensePresent: boolean;
  staleIssueDays: number;
  stalePrDays: number;
  recentCommitsJson: Array<{
    sha: string;
    message: string;
    author: string;
    date: string;
    url: string;
  }>;
  reviewRulesJson: {
    requireDescription: boolean;
    requireTests: boolean;
    maxFilesBeforeRisk: number;
    maxLinesBeforeRisk: number;
    riskyPaths: string[];
  };
}

export interface IssueRecord {
  id: number;
  repositoryId: number;
  repoFullName: string;
  githubNumber: number;
  title: string;
  body: string | null;
  state: string;
  authorLogin: string;
  authorAvatar: string | null;
  htmlUrl: string;
  commentsCount: number;
  reactionsCount: number;
  labelsJson: string[];
  category: string;
  categoryReason: string | null;
  urgency: string;
  urgencyReason: string | null;
  missingInfoJson: string[];
  recommendedLabelsJson: string[];
  recommendedAssignee: string | null;
  duplicateOfNumber: number | null;
  duplicateConfidence: number | null;
  duplicateReason: string | null;
  isAwaitingResponse: boolean;
  isAwaitingRepro: boolean;
  isStale: boolean;
  isBeginnerFriendly: boolean;
  beginnerReason: string | null;
  labelsApproved: boolean;
  aiSummary: string | null;
  aiProvider: string | null;
  createdAtGithub: string;
  updatedAtGithub: string;
}

export interface PullRequestRecord {
  id: number;
  repositoryId: number;
  repoFullName: string;
  githubNumber: number;
  title: string;
  body: string | null;
  state: string;
  authorLogin: string;
  authorAvatar: string | null;
  htmlUrl: string;
  headBranch: string | null;
  baseBranch: string | null;
  draft: boolean;
  mergeableState: string | null;
  ciStatus: string;
  additions: number | null;
  deletions: number | null;
  changedFiles: number | null;
  changedFilenamesJson: string[];
  reviewStatus: string;
  isStale: boolean;
  missingDescription: boolean;
  missingTests: boolean;
  riskLevel: string;
  riskReasonsJson: string[];
  recommendedReviewersJson: string[];
  summaryText: string | null;
  aiSummary: string | null;
  aiProvider: string | null;
  labelsJson: string[];
  createdAtGithub: string;
  updatedAtGithub: string;
  mergedAtGithub: string | null;
}

export interface ContributorRecord {
  id: number;
  repositoryId: number;
  repoFullName: string;
  login: string;
  avatarUrl: string | null;
  htmlUrl: string;
  contributionsCount: number;
  mergedPrsCount: number;
  issuesCount: number;
  openPrsCount: number;
  isFirstTime: boolean;
}

export interface ReleaseRecord {
  id: number;
  repositoryId: number;
  repoFullName: string;
  tagName: string;
  name: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  htmlUrl: string;
  publishedAt: string | null;
  draftNotes: string | null;
  checklistJson: Array<{ id: string; label: string; checked: boolean }>;
  breakingChangesJson: string[];
}

export interface AutomationRecord {
  id: number;
  repositoryId: number | null;
  name: string;
  description: string | null;
  triggerEvent: string;
  actionsJson: string[];
  enabled: boolean;
  dryRun: boolean;
  lastRunAt: string | null;
  runCount: number;
}

export interface AutomationExecutionRecord {
  id: number;
  automationId: number;
  status: string;
  dryRun: boolean;
  summary: string;
  matchedCount: number;
  executedAt: string;
}

export interface NotificationRecord {
  id: number;
  repositoryId: number | null;
  type: string;
  severity: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface GitHubStatus {
  connected: boolean;
  oauthConfigured: boolean;
  webhookConfigured: boolean;
  login: string | null;
  avatarUrl: string | null;
  scope: string | null;
  redirectUri: string;
  sessionStorageMode?: 'postgres-encrypted' | 'memory-ephemeral';
}

export interface AiProviderStatus {
  id: 'builtin-heuristic' | 'gemini' | 'openai' | 'anthropic' | 'ollama';
  label: string;
  configured: boolean;
  external: boolean;
  defaultModel: string;
  description: string;
}
