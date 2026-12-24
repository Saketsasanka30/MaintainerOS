import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  role: text('role').notNull().default('maintainer'),
  githubLogin: text('github_login'),
  githubAvatarUrl: text('github_avatar_url'),
  githubConnected: boolean('github_connected').notNull().default(false),
  notificationPrefs: jsonb('notification_prefs').$type<{
    issueTriage: boolean;
    prReviews: boolean;
    staleWarnings: boolean;
    syncErrors: boolean;
    releaseReminders: boolean;
  }>().default({
    issueTriage: true,
    prReviews: true,
    staleWarnings: true,
    syncErrors: true,
    releaseReminders: true,
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const repositories = pgTable(
  'repositories',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    githubId: integer('github_id'),
    owner: text('owner').notNull(),
    name: text('name').notNull(),
    fullName: text('full_name').notNull(),
    description: text('description').default(''),
    defaultBranch: text('default_branch').notNull().default('main'),
    language: text('language'),
    licenseSpdx: text('license_spdx'),
    starsCount: integer('stars_count').notNull().default(0),
    forksCount: integer('forks_count').notNull().default(0),
    watchersCount: integer('watchers_count').notNull().default(0),
    openIssuesCount: integer('open_issues_count').notNull().default(0),
    openPrsCount: integer('open_prs_count').notNull().default(0),
    htmlUrl: text('html_url').notNull(),
    isPrivate: boolean('is_private').notNull().default(false),
    isArchived: boolean('is_archived').notNull().default(false),
    latestReleaseTag: text('latest_release_tag'),
    latestReleaseDate: timestamp('latest_release_date'),
    syncStatus: text('sync_status').notNull().default('idle'),
    syncError: text('sync_error'),
    lastSyncedAt: timestamp('last_synced_at'),
    etag: text('etag'),
    readmePresent: boolean('readme_present').notNull().default(false),
    contributingPresent: boolean('contributing_present').notNull().default(false),
    securityMdPresent: boolean('security_md_present').notNull().default(false),
    codeOfConductPresent: boolean('code_of_conduct_present').notNull().default(false),
    licensePresent: boolean('license_present').notNull().default(false),
    staleIssueDays: integer('stale_issue_days').notNull().default(30),
    stalePrDays: integer('stale_pr_days').notNull().default(14),
    recentCommitsJson: jsonb('recent_commits_json').$type<
      Array<{
        sha: string;
        message: string;
        author: string;
        date: string;
        url: string;
      }>
    >().default([]),
    reviewRulesJson: jsonb('review_rules_json').$type<{
      requireDescription: boolean;
      requireTests: boolean;
      maxFilesBeforeRisk: number;
      maxLinesBeforeRisk: number;
      riskyPaths: string[];
    }>().default({
      requireDescription: true,
      requireTests: true,
      maxFilesBeforeRisk: 15,
      maxLinesBeforeRisk: 500,
      riskyPaths: ['.github/workflows', 'migrations/', 'prisma/', 'auth', 'security', 'package-lock.json', 'bun.lock'],
    }),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('repos_user_fullname_idx').on(table.userId, table.fullName),
    index('repos_user_idx').on(table.userId),
  ],
);

export const repositorySyncs = pgTable(
  'repository_syncs',
  {
    id: serial('id').primaryKey(),
    repositoryId: integer('repository_id')
      .references(() => repositories.id, { onDelete: 'cascade' })
      .notNull(),
    triggerType: text('trigger_type').notNull().default('manual'),
    status: text('status').notNull().default('running'),
    issuesSynced: integer('issues_synced').notNull().default(0),
    prsSynced: integer('prs_synced').notNull().default(0),
    contributorsSynced: integer('contributors_synced').notNull().default(0),
    releasesSynced: integer('releases_synced').notNull().default(0),
    rateLimitRemaining: integer('rate_limit_remaining'),
    errorMessage: text('error_message'),
    startedAt: timestamp('started_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [index('repo_syncs_repo_idx').on(table.repositoryId)],
);

export const issues = pgTable(
  'issues',
  {
    id: serial('id').primaryKey(),
    repositoryId: integer('repository_id')
      .references(() => repositories.id, { onDelete: 'cascade' })
      .notNull(),
    githubNumber: integer('github_number').notNull(),
    title: text('title').notNull(),
    body: text('body').default(''),
    state: text('state').notNull().default('open'),
    authorLogin: text('author_login').notNull(),
    authorAvatar: text('author_avatar').default(''),
    htmlUrl: text('html_url').notNull(),
    commentsCount: integer('comments_count').notNull().default(0),
    reactionsCount: integer('reactions_count').notNull().default(0),
    labelsJson: jsonb('labels_json').$type<string[]>().default([]),
    category: text('category').notNull().default('Question'),
    categoryReason: text('category_reason').default(''),
    urgency: text('urgency').notNull().default('normal'),
    urgencyReason: text('urgency_reason').default(''),
    missingInfoJson: jsonb('missing_info_json').$type<string[]>().default([]),
    recommendedLabelsJson: jsonb('recommended_labels_json').$type<string[]>().default([]),
    recommendedAssignee: text('recommended_assignee'),
    duplicateOfNumber: integer('duplicate_of_number'),
    duplicateConfidence: doublePrecision('duplicate_confidence'),
    duplicateReason: text('duplicate_reason'),
    isAwaitingResponse: boolean('is_awaiting_response').notNull().default(false),
    isAwaitingRepro: boolean('is_awaiting_repro').notNull().default(false),
    isStale: boolean('is_stale').notNull().default(false),
    isBeginnerFriendly: boolean('is_beginner_friendly').notNull().default(false),
    beginnerReason: text('beginner_reason').default(''),
    labelsApproved: boolean('labels_approved').notNull().default(false),
    aiSummary: text('ai_summary'),
    aiProvider: text('ai_provider'),
    createdAtGithub: timestamp('created_at_github').notNull(),
    updatedAtGithub: timestamp('updated_at_github').notNull(),
    closedAtGithub: timestamp('closed_at_github'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('issues_repo_num_idx').on(table.repositoryId, table.githubNumber),
    index('issues_repo_state_idx').on(table.repositoryId, table.state),
  ],
);

export const pullRequests = pgTable(
  'pull_requests',
  {
    id: serial('id').primaryKey(),
    repositoryId: integer('repository_id')
      .references(() => repositories.id, { onDelete: 'cascade' })
      .notNull(),
    githubNumber: integer('github_number').notNull(),
    title: text('title').notNull(),
    body: text('body').default(''),
    state: text('state').notNull().default('open'),
    authorLogin: text('author_login').notNull(),
    authorAvatar: text('author_avatar').default(''),
    htmlUrl: text('html_url').notNull(),
    headBranch: text('head_branch').default(''),
    baseBranch: text('base_branch').default('main'),
    draft: boolean('draft').notNull().default(false),
    mergeableState: text('mergeable_state').default('unknown'),
    ciStatus: text('ci_status').notNull().default('unknown'),
    additions: integer('additions'),
    deletions: integer('deletions'),
    changedFiles: integer('changed_files'),
    changedFilenamesJson: jsonb('changed_filenames_json').$type<string[]>().default([]),
    reviewStatus: text('review_status').notNull().default('pending'),
    isStale: boolean('is_stale').notNull().default(false),
    missingDescription: boolean('missing_description').notNull().default(false),
    missingTests: boolean('missing_tests').notNull().default(false),
    riskLevel: text('risk_level').notNull().default('low'),
    riskReasonsJson: jsonb('risk_reasons_json').$type<string[]>().default([]),
    recommendedReviewersJson: jsonb('recommended_reviewers_json').$type<string[]>().default([]),
    summaryText: text('summary_text').default(''),
    aiSummary: text('ai_summary'),
    aiProvider: text('ai_provider'),
    labelsJson: jsonb('labels_json').$type<string[]>().default([]),
    createdAtGithub: timestamp('created_at_github').notNull(),
    updatedAtGithub: timestamp('updated_at_github').notNull(),
    mergedAtGithub: timestamp('merged_at_github'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('prs_repo_num_idx').on(table.repositoryId, table.githubNumber),
    index('prs_repo_state_idx').on(table.repositoryId, table.state),
  ],
);

export const contributors = pgTable(
  'contributors',
  {
    id: serial('id').primaryKey(),
    repositoryId: integer('repository_id')
      .references(() => repositories.id, { onDelete: 'cascade' })
      .notNull(),
    login: text('login').notNull(),
    avatarUrl: text('avatar_url').default(''),
    htmlUrl: text('html_url').notNull(),
    contributionsCount: integer('contributions_count').notNull().default(0),
    mergedPrsCount: integer('merged_prs_count').notNull().default(0),
    issuesCount: integer('issues_count').notNull().default(0),
    openPrsCount: integer('open_prs_count').notNull().default(0),
    isFirstTime: boolean('is_first_time').notNull().default(false),
    lastActiveAt: timestamp('last_active_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('contributors_repo_login_idx').on(table.repositoryId, table.login)],
);

export const releases = pgTable(
  'releases',
  {
    id: serial('id').primaryKey(),
    repositoryId: integer('repository_id')
      .references(() => repositories.id, { onDelete: 'cascade' })
      .notNull(),
    githubId: integer('github_id'),
    tagName: text('tag_name').notNull(),
    name: text('name').notNull(),
    body: text('body').default(''),
    draft: boolean('draft').notNull().default(false),
    prerelease: boolean('prerelease').notNull().default(false),
    htmlUrl: text('html_url').notNull(),
    publishedAt: timestamp('published_at'),
    draftNotes: text('draft_notes'),
    checklistJson: jsonb('checklist_json').$type<
      Array<{ id: string; label: string; checked: boolean }>
    >().default([]),
    breakingChangesJson: jsonb('breaking_changes_json').$type<string[]>().default([]),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('releases_repo_tag_idx').on(table.repositoryId, table.tagName)],
);

export const automations = pgTable(
  'automations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    repositoryId: integer('repository_id').references(() => repositories.id, {
      onDelete: 'cascade',
    }),
    name: text('name').notNull(),
    description: text('description').default(''),
    triggerEvent: text('trigger_event').notNull(),
    conditionsJson: jsonb('conditions_json').$type<Record<string, unknown>>().default({}),
    actionsJson: jsonb('actions_json').$type<string[]>().default([]),
    enabled: boolean('enabled').notNull().default(true),
    dryRun: boolean('dry_run').notNull().default(true),
    lastRunAt: timestamp('last_run_at'),
    runCount: integer('run_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('automations_user_idx').on(table.userId)],
);

export const automationExecutions = pgTable(
  'automation_executions',
  {
    id: serial('id').primaryKey(),
    automationId: integer('automation_id')
      .references(() => automations.id, { onDelete: 'cascade' })
      .notNull(),
    repositoryId: integer('repository_id').references(() => repositories.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('success'),
    dryRun: boolean('dry_run').notNull().default(true),
    summary: text('summary').notNull(),
    matchedCount: integer('matched_count').notNull().default(0),
    detailsJson: jsonb('details_json').$type<Record<string, unknown>>().default({}),
    executedAt: timestamp('executed_at').defaultNow().notNull(),
  },
  (table) => [index('auto_exec_automation_idx').on(table.automationId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    repositoryId: integer('repository_id').references(() => repositories.id, {
      onDelete: 'cascade',
    }),
    type: text('type').notNull(),
    severity: text('severity').notNull().default('info'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    linkUrl: text('link_url'),
    dedupeKey: text('dedupe_key').notNull().unique(),
    read: boolean('read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_read_idx').on(table.userId, table.read)],
);

export const aiProviderConfigs = pgTable(
  'ai_provider_configs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    activeProvider: text('active_provider').notNull().default('builtin-heuristic'),
    model: text('model').notNull().default('gemini-helium'),
    allowExternalContentSend: boolean('allow_external_content_send').notNull().default(false),
    timeoutMs: integer('timeout_ms').notNull().default(20000),
    maxRetries: integer('max_retries').notNull().default(2),
    totalRequests: integer('total_requests').notNull().default(0),
    totalTokensEstimated: integer('total_tokens_estimated').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    detailsJson: jsonb('details_json').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_user_idx').on(table.userId)],
);

export const webhookEvents = pgTable('webhook_events', {
  id: serial('id').primaryKey(),
  deliveryId: text('delivery_id').notNull().unique(),
  eventType: text('event_type').notNull(),
  repositoryFullName: text('repository_full_name').default(''),
  status: text('status').notNull().default('processed'),
  payloadHash: text('payload_hash').notNull(),
  errorMessage: text('error_message'),
  receivedAt: timestamp('received_at').defaultNow().notNull(),
  processedAt: timestamp('processed_at'),
});

export const githubSessions = pgTable(
  'github_sessions',
  {
    id: serial('id').primaryKey(),
    sessionTokenHash: text('session_token_hash').notNull().unique(),
    encryptedAccessToken: text('encrypted_access_token').notNull(),
    githubLogin: text('github_login').notNull(),
    githubAvatarUrl: text('github_avatar_url').notNull().default(''),
    scope: text('scope').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('github_sessions_expires_idx').on(table.expiresAt)],
);

export const usersRelations = relations(users, ({ many }) => ({
  repositories: many(repositories),
  automations: many(automations),
  notifications: many(notifications),
  auditLogs: many(auditLogs),
}));

export const repositoriesRelations = relations(repositories, ({ one, many }) => ({
  ownerUser: one(users, {
    fields: [repositories.userId],
    references: [users.id],
  }),
  syncs: many(repositorySyncs),
  issues: many(issues),
  pullRequests: many(pullRequests),
  contributors: many(contributors),
  releases: many(releases),
}));
