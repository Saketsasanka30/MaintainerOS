import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { checkDatabaseHealth, closePool, db } from './src/db/index.ts';
import {
  aiProviderConfigs,
  auditLogs,
  automationExecutions,
  automations,
  contributors,
  issues,
  notifications,
  pullRequests,
  releases,
  repositories,
  repositorySyncs,
  users,
  webhookEvents,
} from './src/db/schema.ts';
import { getOrCreateUser, recordAuditLog } from './src/db/repository.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  GITHUB_SESSION_COOKIE,
  GITHUB_STATE_COOKIE,
  consumeOAuthState,
  createOAuthState,
  getRedirectUri,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  verifyGitHubWebhookSignature,
} from './src/server/oauthHelpers.ts';
import {
  deletePersistentGitHubSession,
  getPersistentGitHubSession,
  getSessionStorageMode,
  savePersistentGitHubSession,
} from './src/server/sessionStore.ts';
import {
  GitHubApiError,
  githubFetch,
  sanitizeExternalUrl,
  validateRepoFullName,
} from './src/server/github/client.ts';
import { SyncInProgressError, syncRepositoryFromGitHub } from './src/server/github/sync.ts';
import {
  HEALTH_METRIC_DEFINITIONS,
  computeHoursAverage,
  computePercentage,
  toCsv,
} from './src/server/intelligence/analytics.ts';
import {
  generateSummary,
  getAiProvidersStatus,
  type AiProviderId,
} from './src/server/intelligence/ai.ts';
import { runAutomationsForRepository } from './src/server/intelligence/automations.ts';
import { logEvent } from './src/server/logger.ts';
import { createRateLimiter, parseWebhookPayload } from './src/server/security.ts';

dotenv.config();

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_OAUTH_SCOPE = 'read:user user:email public_repo';

const app = express();
app.set('trust proxy', 1);
app.use(cookieParser());

// Security headers compatible with AI Studio iframe embedding & OAuth popups
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});

// Structured request logging for API calls (sensitive headers/tokens never logged)
app.use((req, res, next) => {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  const startedAt = Date.now();
  res.on('finish', () => {
    logEvent(res.statusCode >= 500 ? 'error' : 'info', 'http_request', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
    });
  });
  next();
});

// Bounded in-memory rate limiter for API mutations
const mutationRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  maxBuckets: 5000,
});
const mutationRateLimit = mutationRateLimiter.middleware;

// Health & readiness endpoints (non-sensitive)
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'MaintainerOS' });
});

app.get('/ready', async (_req, res) => {
  const dbReady = await checkDatabaseHealth(3_000);
  if (!dbReady) {
    res.status(503).json({ status: 'not_ready', service: 'MaintainerOS', database: 'unreachable' });
    return;
  }
  res.json({
    status: 'ready',
    service: 'MaintainerOS',
    database: 'ok',
    sessionStorageMode: getSessionStorageMode(),
  });
});

// GitHub Webhook handler (raw body required for HMAC-SHA256 verification)
app.post(
  '/api/webhooks/github',
  express.raw({ type: 'application/json', limit: '2mb' }),
  async (req, res) => {
    const secret = process.env['GITHUB_WEBHOOK_SECRET'] || '';
    const signature = req.headers['x-hub-signature-256'];
    const deliveryId = req.headers['x-github-delivery'];
    const eventType = req.headers['x-github-event'];

    if (!secret) {
      res.status(501).json({ error: 'Webhook secret is not configured on this server.' });
      return;
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    if (!verifyGitHubWebhookSignature(rawBody, typeof signature === 'string' ? signature : undefined, secret)) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    if (
      typeof deliveryId !== 'string' ||
      typeof eventType !== 'string' ||
      !deliveryId.trim() ||
      !eventType.trim() ||
      deliveryId.length > 128 ||
      eventType.length > 64
    ) {
      res.status(400).json({ error: 'Missing or invalid GitHub webhook headers.' });
      return;
    }

    const normalizedDeliveryId = deliveryId.trim();
    const normalizedEventType = eventType.trim();
    const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');

    try {
      const inserted = await db
        .insert(webhookEvents)
        .values({
          deliveryId: normalizedDeliveryId,
          eventType: normalizedEventType,
          payloadHash,
          status: 'received',
        })
        .onConflictDoNothing({ target: webhookEvents.deliveryId })
        .returning();

      if (inserted.length === 0) {
        res.json({ ok: true, duplicate: true });
        return;
      }

      const parsedWebhook = parseWebhookPayload(rawBody);
      if (!parsedWebhook.ok) {
        await db
          .update(webhookEvents)
          .set({ status: 'failed', errorMessage: parsedWebhook.error, processedAt: new Date() })
          .where(eq(webhookEvents.deliveryId, normalizedDeliveryId));
        res.status(400).json({ error: parsedWebhook.error });
        return;
      }

      const fullName = parsedWebhook.fullName;

      if (fullName && normalizedEventType !== 'ping') {
        const matchedRepos = await db
          .select()
          .from(repositories)
          .where(and(eq(repositories.fullName, fullName), isNull(repositories.deletedAt)));

        for (const repo of matchedRepos) {
          // Trigger sync asynchronously so webhook responds quickly
          syncRepositoryFromGitHub(repo.id, repo.userId, null, 'webhook').catch((err) => {
            console.error('Webhook background sync failed:', err);
          });
        }
      }

      await db
        .update(webhookEvents)
        .set({ repositoryFullName: fullName, status: 'processed', processedAt: new Date() })
        .where(eq(webhookEvents.deliveryId, normalizedDeliveryId));

      res.json({ ok: true, event: normalizedEventType, deliveryId: normalizedDeliveryId });
    } catch (error) {
      console.error('Webhook handling failed:', error);
      try {
        await db
          .update(webhookEvents)
          .set({ status: 'failed', errorMessage: 'Processing failed', processedAt: new Date() })
          .where(eq(webhookEvents.deliveryId, normalizedDeliveryId));
      } catch {
        // Ignore secondary failure while reporting the original webhook error
      }
      res.status(500).json({ error: 'Failed to process webhook event.' });
    }
  },
);

app.use(express.json({ limit: '1mb' }));

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

// --- GitHub OAuth Popup Integration ---
app.get('/api/auth/url', (req, res) => {
  const clientId = process.env['GITHUB_CLIENT_ID'];
  const clientSecret = process.env['GITHUB_CLIENT_SECRET'];
  if (!clientId || !clientSecret) {
    res.status(400).json({
      error: 'GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET must be configured in Settings > Secrets. You can still import any public GitHub repository directly.',
      configured: false,
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(GITHUB_STATE_COOKIE, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: GITHUB_OAUTH_SCOPE,
    state,
  });
  res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}`, configured: true });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[GITHUB_STATE_COOKIE] as string | undefined;

  res.clearCookie(GITHUB_STATE_COOKIE, STATE_COOKIE_BASE);

  const consumed = consumeOAuthState(state, stateNonce);
  if (error || !code || !consumed.valid) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
    return;
  }

  try {
    const tokenController = new AbortController();
    const tokenTimer = setTimeout(() => tokenController.abort(), 15_000);
    let tokenResp: globalThis.Response;
    try {
      tokenResp = await fetch(GITHUB_TOKEN_URL, {
        method: 'POST',
        signal: tokenController.signal,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: process.env['GITHUB_CLIENT_ID'] || '',
          client_secret: process.env['GITHUB_CLIENT_SECRET'] || '',
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      });
    } finally {
      clearTimeout(tokenTimer);
    }

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      scope?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    const ghUserRes = await githubFetch<{ login: string; avatar_url: string }>('/user', {
      token: tokenData.access_token,
    });

    const sessionId = crypto.randomBytes(32).toString('hex');
    await savePersistentGitHubSession(sessionId, {
      accessToken: tokenData.access_token,
      githubLogin: ghUserRes.data.login,
      githubAvatarUrl: sanitizeExternalUrl(ghUserRes.data.avatar_url),
      scope: tokenData.scope || GITHUB_OAUTH_SCOPE,
    });

    res.cookie(GITHUB_SESSION_COOKIE, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    logEvent('error', 'github_oauth.callback_failed', {
      error: err instanceof Error ? err.message : 'oauth_error',
    });
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Token exchange failed'));
  }
});

app.get('/api/auth/status', async (req, res) => {
  try {
    const sid = req.cookies?.[GITHUB_SESSION_COOKIE] as string | undefined;
    const ghSession = await getPersistentGitHubSession(sid);
    res.json({
      connected: Boolean(ghSession),
      oauthConfigured: Boolean(process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET']),
      webhookConfigured: Boolean(process.env['GITHUB_WEBHOOK_SECRET']),
      githubLogin: ghSession?.githubLogin ?? null,
      githubAvatarUrl: ghSession?.githubAvatarUrl ?? null,
      scope: ghSession?.scope ?? null,
      redirectUri: getRedirectUri('/auth/callback'),
      sessionStorageMode: getSessionStorageMode(),
    });
  } catch (err) {
    logEvent('error', 'auth_status.failed', {
      error: err instanceof Error ? err.message : 'status_error',
    });
    res.status(500).json({ error: 'Failed to check GitHub session status.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[GITHUB_SESSION_COOKIE] as string | undefined;
  await deletePersistentGitHubSession(sid);
  res.clearCookie(GITHUB_SESSION_COOKIE, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// Helper to resolve current DB user from verified Firebase token
async function resolveDbUser(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  const name = (req.user!.name as string | undefined) ?? '';
  return getOrCreateUser(uid, email, name);
}

async function getRequestGitHubToken(req: Request): Promise<string | null> {
  const sid = req.cookies?.[GITHUB_SESSION_COOKIE] as string | undefined;
  return (await getPersistentGitHubSession(sid))?.accessToken ?? null;
}

// --- Authenticated MaintainerOS v1 API ---
const apiV1 = express.Router();
apiV1.use(requireAuth);

apiV1.get('/me', async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const sid = req.cookies?.[GITHUB_SESSION_COOKIE] as string | undefined;
    const ghSession = await getPersistentGitHubSession(sid);
    res.json({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        notificationPrefs: user.notificationPrefs,
        createdAt: user.createdAt,
      },
      github: {
        connected: Boolean(ghSession),
        oauthConfigured: Boolean(process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET']),
        webhookConfigured: Boolean(process.env['GITHUB_WEBHOOK_SECRET']),
        login: ghSession?.githubLogin ?? null,
        avatarUrl: ghSession?.githubAvatarUrl ?? null,
        scope: ghSession?.scope ?? null,
        redirectUri: getRedirectUri('/auth/callback'),
        sessionStorageMode: getSessionStorageMode(),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

// Browse authenticated user's GitHub repositories
apiV1.get('/github/repos', async (req: AuthRequest, res) => {
  const token = await getRequestGitHubToken(req);
  if (!token) {
    res.status(401).json({ error: 'Connect your GitHub account to browse your repositories.' });
    return;
  }
  try {
    const ghRepos = await githubFetch<
      Array<{
        id: number;
        full_name: string;
        description: string | null;
        language: string | null;
        stargazers_count: number;
        private: boolean;
        updated_at: string;
      }>
    >('/user/repos?per_page=50&sort=updated&affiliation=owner,collaborator,organization_member', {
      token,
    });
    res.json({
      repositories: ghRepos.data.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        description: r.description ?? '',
        language: r.language,
        starsCount: r.stargazers_count,
        isPrivate: r.private,
        updatedAt: r.updated_at,
      })),
      rateLimitRemaining: ghRepos.rateLimitRemaining,
    });
  } catch (err) {
    const status = err instanceof GitHubApiError ? err.status : 500;
    res.status(status).json({ error: err instanceof Error ? err.message : 'GitHub request failed.' });
  }
});

// Overview dashboard summary
apiV1.get('/overview', async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const userRepos = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.userId, user.id), isNull(repositories.deletedAt)))
      .orderBy(desc(repositories.updatedAt));

    if (userRepos.length === 0) {
      res.json({
        connectedRepos: 0,
        openIssues: 0,
        openPrs: 0,
        issuesNeedingAttention: 0,
        pendingReviews: 0,
        staleIssues: 0,
        docsCompletenessAvg: null,
        repositories: [],
        attentionIssues: [],
        pendingPrs: [],
        recentSyncs: [],
        unreadNotifications: 0,
      });
      return;
    }

    const repoIds = userRepos.map((r) => r.id);
    const allIssues = await db
      .select()
      .from(issues)
      .where(inArray(issues.repositoryId, repoIds));
    const allPrs = await db
      .select()
      .from(pullRequests)
      .where(inArray(pullRequests.repositoryId, repoIds));
    const syncHistory = await db
      .select()
      .from(repositorySyncs)
      .where(inArray(repositorySyncs.repositoryId, repoIds))
      .orderBy(desc(repositorySyncs.startedAt))
      .limit(8);
    const unreadNotifs = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), eq(notifications.read, false)));

    const repoMap = new Map(userRepos.map((r) => [r.id, r]));
    const openIssuesList = allIssues.filter((i) => i.state === 'open');
    const openPrsList = allPrs.filter((p) => p.state === 'open');

    const attentionIssues = openIssuesList
      .filter(
        (i) =>
          i.urgency === 'critical' ||
          i.urgency === 'high' ||
          i.isAwaitingResponse ||
          i.duplicateOfNumber !== null,
      )
      .slice(0, 6)
      .map((i) => ({ ...i, repoFullName: repoMap.get(i.repositoryId)?.fullName ?? '' }));

    const pendingPrs = openPrsList
      .filter((p) => !p.draft)
      .slice(0, 6)
      .map((p) => ({ ...p, repoFullName: repoMap.get(p.repositoryId)?.fullName ?? '' }));

    const docsScores = userRepos.map((r) => {
      const count = [
        r.readmePresent,
        r.contributingPresent,
        r.securityMdPresent,
        r.codeOfConductPresent,
        r.licensePresent,
      ].filter(Boolean).length;
      return (count / 5) * 100;
    });
    const docsCompletenessAvg = Math.round(
      docsScores.reduce((a, b) => a + b, 0) / docsScores.length,
    );

    res.json({
      connectedRepos: userRepos.length,
      openIssues: userRepos.reduce((sum, r) => sum + r.openIssuesCount, 0),
      openPrs: userRepos.reduce((sum, r) => sum + r.openPrsCount, 0),
      issuesNeedingAttention: openIssuesList.filter(
        (i) => i.urgency === 'critical' || i.urgency === 'high' || i.isAwaitingRepro || i.duplicateOfNumber !== null,
      ).length,
      pendingReviews: openPrsList.filter((p) => !p.draft).length,
      staleIssues: openIssuesList.filter((i) => i.isStale).length,
      docsCompletenessAvg,
      repositories: userRepos,
      attentionIssues,
      pendingPrs,
      recentSyncs: syncHistory.map((s) => ({
        ...s,
        repoFullName: repoMap.get(s.repositoryId)?.fullName ?? '',
      })),
      unreadNotifications: unreadNotifs.length,
    });
  } catch (err) {
    console.error('Overview failed:', err);
    res.status(500).json({ error: 'Failed to load dashboard overview.' });
  }
});

// Repositories CRUD + Sync
apiV1.get('/repositories', async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const rows = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.userId, user.id), isNull(repositories.deletedAt)))
      .orderBy(desc(repositories.updatedAt));
    res.json({ repositories: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list repositories.' });
  }
});

const importRepoSchema = z.object({
  fullName: z.string().min(3).max(200),
});

apiV1.post('/repositories', mutationRateLimit, async (req: AuthRequest, res) => {
  const parsed = importRepoSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid GitHub repository (owner/repo).' });
    return;
  }

  const normalized = validateRepoFullName(parsed.data.fullName);
  if (!normalized) {
    res.status(400).json({ error: 'Invalid repository format. Use owner/repository or a github.com URL.' });
    return;
  }

  try {
    const user = await resolveDbUser(req);
    const [existing] = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.userId, user.id), eq(repositories.fullName, normalized.fullName)));

    let repoRecord = existing;
    if (existing) {
      const [restored] = await db
        .update(repositories)
        .set({ deletedAt: null, updatedAt: new Date() })
        .where(eq(repositories.id, existing.id))
        .returning();
      repoRecord = restored;
    } else {
      const [created] = await db
        .insert(repositories)
        .values({
          userId: user.id,
          owner: normalized.owner,
          name: normalized.name,
          fullName: normalized.fullName,
          htmlUrl: `https://github.com/${normalized.owner}/${normalized.name}`,
          syncStatus: 'syncing',
        })
        .returning();
      repoRecord = created;
    }

    const token = await getRequestGitHubToken(req);
    const syncResult = await syncRepositoryFromGitHub(repoRecord.id, user.id, token, 'import');
    await recordAuditLog(user.id, 'repository.import', 'repository', String(repoRecord.id), {
      fullName: normalized.fullName,
    });

    const [updatedRepo] = await db
      .select()
      .from(repositories)
      .where(eq(repositories.id, repoRecord.id));

    res.status(201).json({ repository: updatedRepo, sync: syncResult });
  } catch (err) {
    if (err instanceof SyncInProgressError) {
      res.status(409).json({ error: err.message });
      return;
    }
    const status = err instanceof GitHubApiError ? (err.status === 404 ? 404 : err.status === 429 ? 429 : 502) : 500;
    const message =
      err instanceof Error ? err.message : 'Unable to import repository from GitHub.';
    res.status(status).json({ error: message });
  }
});

apiV1.get('/repositories/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid repository ID.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    const [repo] = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.id, id), eq(repositories.userId, user.id), isNull(repositories.deletedAt)));
    if (!repo) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const [syncs, repoContribs, repoReleases] = await Promise.all([
      db
        .select()
        .from(repositorySyncs)
        .where(eq(repositorySyncs.repositoryId, repo.id))
        .orderBy(desc(repositorySyncs.startedAt))
        .limit(10),
      db
        .select()
        .from(contributors)
        .where(eq(contributors.repositoryId, repo.id))
        .orderBy(desc(contributors.contributionsCount))
        .limit(12),
      db
        .select()
        .from(releases)
        .where(eq(releases.repositoryId, repo.id))
        .orderBy(desc(releases.publishedAt))
        .limit(5),
    ]);
    res.json({ repository: repo, syncs, contributors: repoContribs, releases: repoReleases });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load repository details.' });
  }
});

apiV1.post('/repositories/:id/sync', mutationRateLimit, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid repository ID.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    const token = await getRequestGitHubToken(req);
    const result = await syncRepositoryFromGitHub(id, user.id, token, 'manual');
    await recordAuditLog(user.id, 'repository.sync', 'repository', String(id), result);
    const [updatedRepo] = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.id, id), eq(repositories.userId, user.id)));
    res.json({ repository: updatedRepo, sync: result });
  } catch (err) {
    if (err instanceof SyncInProgressError) {
      res.status(409).json({ error: err.message });
      return;
    }
    const status = err instanceof GitHubApiError ? err.status : 500;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Sync failed.' });
  }
});

const repoSettingsSchema = z.object({
  staleIssueDays: z.number().int().min(7).max(365).optional(),
  stalePrDays: z.number().int().min(3).max(180).optional(),
  reviewRulesJson: z
    .object({
      requireDescription: z.boolean(),
      requireTests: z.boolean(),
      maxFilesBeforeRisk: z.number().int().min(1).max(200),
      maxLinesBeforeRisk: z.number().int().min(10).max(10000),
      riskyPaths: z.array(z.string().min(1).max(120)).max(25),
    })
    .optional(),
});

apiV1.patch('/repositories/:id', mutationRateLimit, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  const parsed = repoSettingsSchema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid repository update payload.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    const [updated] = await db
      .update(repositories)
      .set({
        ...(parsed.data.staleIssueDays !== undefined ? { staleIssueDays: parsed.data.staleIssueDays } : {}),
        ...(parsed.data.stalePrDays !== undefined ? { stalePrDays: parsed.data.stalePrDays } : {}),
        ...(parsed.data.reviewRulesJson ? { reviewRulesJson: parsed.data.reviewRulesJson } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(repositories.id, id), eq(repositories.userId, user.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    res.json({ repository: updated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update repository settings.' });
  }
});

apiV1.delete('/repositories/:id', mutationRateLimit, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid repository ID.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    const [removed] = await db
      .delete(repositories)
      .where(and(eq(repositories.id, id), eq(repositories.userId, user.id)))
      .returning();
    if (!removed) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    await recordAuditLog(user.id, 'repository.disconnect', 'repository', String(id), {
      fullName: removed.fullName,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to disconnect repository.' });
  }
});

// Issues Intelligence
apiV1.get('/issues', async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const userRepos = await db
      .select({ id: repositories.id, fullName: repositories.fullName })
      .from(repositories)
      .where(and(eq(repositories.userId, user.id), isNull(repositories.deletedAt)));
    if (userRepos.length === 0) {
      res.json({ issues: [] });
      return;
    }
    const repoMap = new Map(userRepos.map((r) => [r.id, r.fullName]));
    const repoIds = userRepos.map((r) => r.id);
    const filterRepoId = req.query['repositoryId'] ? Number(req.query['repositoryId']) : null;
    const stateFilter = typeof req.query['state'] === 'string' ? req.query['state'] : 'open';
    const categoryFilter = typeof req.query['category'] === 'string' ? req.query['category'] : 'all';
    const search = typeof req.query['q'] === 'string' ? req.query['q'].trim().toLowerCase() : '';

    if (filterRepoId && !repoMap.has(filterRepoId)) {
      res.status(403).json({ error: 'Access denied to requested repository.' });
      return;
    }

    const rows = await db
      .select()
      .from(issues)
      .where(
        filterRepoId
          ? eq(issues.repositoryId, filterRepoId)
          : inArray(issues.repositoryId, repoIds),
      )
      .orderBy(desc(issues.updatedAtGithub));

    const filtered = rows
      .filter((row) => (stateFilter === 'all' ? true : row.state === stateFilter))
      .filter((row) => (categoryFilter === 'all' ? true : row.category === categoryFilter))
      .filter((row) =>
        search
          ? row.title.toLowerCase().includes(search) ||
            String(row.githubNumber).includes(search) ||
            row.authorLogin.toLowerCase().includes(search)
          : true,
      )
      .map((row) => ({ ...row, repoFullName: repoMap.get(row.repositoryId) ?? '' }));

    res.json({ issues: filtered });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load issues.' });
  }
});

apiV1.post('/issues/:id/approve-labels', mutationRateLimit, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid issue ID.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    const [row] = await db
      .select({ issue: issues, repo: repositories })
      .from(issues)
      .innerJoin(repositories, eq(issues.repositoryId, repositories.id))
      .where(and(eq(issues.id, id), eq(repositories.userId, user.id)));

    if (!row) {
      res.status(404).json({ error: 'Issue not found.' });
      return;
    }

    const recommended = row.issue.recommendedLabelsJson ?? [];
    let appliedToGitHub = false;
    const token = await getRequestGitHubToken(req);

    if (token && recommended.length > 0) {
      try {
        await githubFetch(
          `/repos/${encodeURIComponent(row.repo.owner)}/${encodeURIComponent(row.repo.name)}/issues/${row.issue.githubNumber}/labels`,
          { token },
          {
            method: 'POST',
            body: JSON.stringify({ labels: recommended }),
          },
        );
        appliedToGitHub = true;
      } catch {
        // Keep local approval recorded even if token lacks write scope on public repo
      }
    }

    const mergedLabels = [...new Set([...(row.issue.labelsJson ?? []), ...recommended])];
    const [updated] = await db
      .update(issues)
      .set({
        labelsApproved: true,
        labelsJson: mergedLabels,
        updatedAt: new Date(),
      })
      .where(eq(issues.id, id))
      .returning();

    await recordAuditLog(user.id, 'issue.approve_labels', 'issue', String(id), {
      repository: row.repo.fullName,
      githubNumber: row.issue.githubNumber,
      labels: recommended,
      appliedToGitHub,
    });

    res.json({ issue: { ...updated, repoFullName: row.repo.fullName }, appliedToGitHub });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to approve issue labels.' });
  }
});

apiV1.post('/issues/:id/summarize', mutationRateLimit, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid issue ID.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    const [row] = await db
      .select({ issue: issues, repo: repositories })
      .from(issues)
      .innerJoin(repositories, eq(issues.repositoryId, repositories.id))
      .where(and(eq(issues.id, id), eq(repositories.userId, user.id)));
    if (!row) {
      res.status(404).json({ error: 'Issue not found.' });
      return;
    }

    const [aiConfig] = await db
      .select()
      .from(aiProviderConfigs)
      .where(eq(aiProviderConfigs.userId, user.id));

    const summaryRes = await generateSummary({
      provider: (aiConfig?.activeProvider as AiProviderId) ?? 'builtin-heuristic',
      model: aiConfig?.model,
      allowExternalContentSend: aiConfig?.allowExternalContentSend ?? false,
      kind: 'issue',
      title: row.issue.title,
      body: row.issue.body ?? '',
      contextLines: [
        `Category: ${row.issue.category} (${row.issue.categoryReason})`,
        `Urgency: ${row.issue.urgency}`,
        `Labels: ${(row.issue.labelsJson ?? []).join(', ') || 'none'}`,
      ],
      timeoutMs: aiConfig?.timeoutMs,
    });

    const [updated] = await db
      .update(issues)
      .set({
        aiSummary: summaryRes.summary,
        aiProvider: `${summaryRes.providerUsed}:${summaryRes.modelUsed}`,
        updatedAt: new Date(),
      })
      .where(eq(issues.id, id))
      .returning();

    if (aiConfig) {
      await db
        .update(aiProviderConfigs)
        .set({
          totalRequests: aiConfig.totalRequests + 1,
          totalTokensEstimated: aiConfig.totalTokensEstimated + summaryRes.estimatedTokens,
          updatedAt: new Date(),
        })
        .where(eq(aiProviderConfigs.id, aiConfig.id));
    }

    res.json({
      issue: { ...updated, repoFullName: row.repo.fullName },
      meta: summaryRes,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to summarize issue.' });
  }
});

// Pull Requests Intelligence
apiV1.get('/pull-requests', async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const userRepos = await db
      .select({ id: repositories.id, fullName: repositories.fullName })
      .from(repositories)
      .where(and(eq(repositories.userId, user.id), isNull(repositories.deletedAt)));
    if (userRepos.length === 0) {
      res.json({ pullRequests: [] });
      return;
    }
    const repoMap = new Map(userRepos.map((r) => [r.id, r.fullName]));
    const repoIds = userRepos.map((r) => r.id);
    const filterRepoId = req.query['repositoryId'] ? Number(req.query['repositoryId']) : null;
    const stateFilter = typeof req.query['state'] === 'string' ? req.query['state'] : 'open';

    if (filterRepoId && !repoMap.has(filterRepoId)) {
      res.status(403).json({ error: 'Access denied to requested repository.' });
      return;
    }

    const rows = await db
      .select()
      .from(pullRequests)
      .where(
        filterRepoId
          ? eq(pullRequests.repositoryId, filterRepoId)
          : inArray(pullRequests.repositoryId, repoIds),
      )
      .orderBy(desc(pullRequests.updatedAtGithub));

    const filtered = rows
      .filter((r) => (stateFilter === 'all' ? true : r.state === stateFilter))
      .map((r) => ({ ...r, repoFullName: repoMap.get(r.repositoryId) ?? '' }));

    res.json({ pullRequests: filtered });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load pull requests.' });
  }
});

apiV1.post('/pull-requests/:id/summarize', mutationRateLimit, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid pull request ID.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    const [row] = await db
      .select({ pr: pullRequests, repo: repositories })
      .from(pullRequests)
      .innerJoin(repositories, eq(pullRequests.repositoryId, repositories.id))
      .where(and(eq(pullRequests.id, id), eq(repositories.userId, user.id)));
    if (!row) {
      res.status(404).json({ error: 'Pull request not found.' });
      return;
    }

    const [aiConfig] = await db
      .select()
      .from(aiProviderConfigs)
      .where(eq(aiProviderConfigs.userId, user.id));

    const summaryRes = await generateSummary({
      provider: (aiConfig?.activeProvider as AiProviderId) ?? 'builtin-heuristic',
      model: aiConfig?.model,
      allowExternalContentSend: aiConfig?.allowExternalContentSend ?? false,
      kind: 'pull_request',
      title: row.pr.title,
      body: row.pr.body ?? '',
      contextLines: [
        `Author: ${row.pr.authorLogin}`,
        `Files changed: ${row.pr.changedFiles ?? 'unavailable'} (+${row.pr.additions ?? '?'}/-${row.pr.deletions ?? '?'})`,
        `CI Status: ${row.pr.ciStatus}`,
        `Risk level: ${row.pr.riskLevel}`,
      ],
      timeoutMs: aiConfig?.timeoutMs,
    });

    const [updated] = await db
      .update(pullRequests)
      .set({
        aiSummary: summaryRes.summary,
        aiProvider: `${summaryRes.providerUsed}:${summaryRes.modelUsed}`,
        updatedAt: new Date(),
      })
      .where(eq(pullRequests.id, id))
      .returning();

    if (aiConfig) {
      await db
        .update(aiProviderConfigs)
        .set({
          totalRequests: aiConfig.totalRequests + 1,
          totalTokensEstimated: aiConfig.totalTokensEstimated + summaryRes.estimatedTokens,
          updatedAt: new Date(),
        })
        .where(eq(aiProviderConfigs.id, aiConfig.id));
    }

    res.json({ pullRequest: { ...updated, repoFullName: row.repo.fullName }, meta: summaryRes });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to summarize PR.' });
  }
});

// Contributors
apiV1.get('/contributors', async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const userRepos = await db
      .select({ id: repositories.id, fullName: repositories.fullName })
      .from(repositories)
      .where(and(eq(repositories.userId, user.id), isNull(repositories.deletedAt)));
    if (userRepos.length === 0) {
      res.json({ contributors: [], beginnerIssues: [] });
      return;
    }
    const repoMap = new Map(userRepos.map((r) => [r.id, r.fullName]));
    const repoIds = userRepos.map((r) => r.id);
    const filterRepoId = req.query['repositoryId'] ? Number(req.query['repositoryId']) : null;

    if (filterRepoId && !repoMap.has(filterRepoId)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const scopeSql = filterRepoId
      ? eq(contributors.repositoryId, filterRepoId)
      : inArray(contributors.repositoryId, repoIds);

    const issueScopeSql = filterRepoId
      ? and(eq(issues.repositoryId, filterRepoId), eq(issues.state, 'open'), eq(issues.isBeginnerFriendly, true))
      : and(
          inArray(issues.repositoryId, repoIds),
          eq(issues.state, 'open'),
          eq(issues.isBeginnerFriendly, true),
        );

    const [contribRows, beginnerRows] = await Promise.all([
      db.select().from(contributors).where(scopeSql).orderBy(desc(contributors.contributionsCount)),
      db.select().from(issues).where(issueScopeSql).orderBy(desc(issues.updatedAtGithub)).limit(20),
    ]);

    res.json({
      contributors: contribRows.map((c) => ({ ...c, repoFullName: repoMap.get(c.repositoryId) ?? '' })),
      beginnerIssues: beginnerRows.map((i) => ({ ...i, repoFullName: repoMap.get(i.repositoryId) ?? '' })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load contributors.' });
  }
});

// Analytics
apiV1.get('/analytics', async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const userRepos = await db
      .select()
      .from(repositories)
      .where(and(eq(repositories.userId, user.id), isNull(repositories.deletedAt)));
    if (userRepos.length === 0) {
      res.json({
        collectionDays: 90,
        definitions: HEALTH_METRIC_DEFINITIONS,
        metrics: {},
        weeklyActivity: [],
        categoryBreakdown: [],
        releaseHistory: [],
        contributorTop: [],
      });
      return;
    }

    const days = Math.min(Math.max(Number(req.query['days'] || 90), 7), 365);
    const filterRepoId = req.query['repositoryId'] ? Number(req.query['repositoryId']) : null;
    const selectedRepos = filterRepoId
      ? userRepos.filter((r) => r.id === filterRepoId)
      : userRepos;

    if (selectedRepos.length === 0) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const repoIds = selectedRepos.map((r) => r.id);

    const [allIssues, allPrs, allContribs, allReleases] = await Promise.all([
      db.select().from(issues).where(inArray(issues.repositoryId, repoIds)),
      db.select().from(pullRequests).where(inArray(pullRequests.repositoryId, repoIds)),
      db.select().from(contributors).where(inArray(contributors.repositoryId, repoIds)),
      db.select().from(releases).where(inArray(releases.repositoryId, repoIds)),
    ]);

    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const openIssues = allIssues.filter((i) => i.state === 'open');
    const openPrs = allPrs.filter((p) => p.state === 'open');
    const closedIssuesInRange = allIssues.filter(
      (i) => i.closedAtGithub && i.closedAtGithub >= cutoff,
    );
    const mergedPrsInRange = allPrs.filter((p) => p.mergedAtGithub && p.mergedAtGithub >= cutoff);
    const knownCiPrs = allPrs.filter((p) => p.ciStatus === 'success' || p.ciStatus === 'failure');
    const passingCiPrs = knownCiPrs.filter((p) => p.ciStatus === 'success');
    const quarterCutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const recentReleases = allReleases.filter(
      (r) => !r.draft && r.publishedAt && r.publishedAt >= quarterCutoff,
    );

    const docsScores = selectedRepos.map((r) => {
      const present = [
        r.readmePresent,
        r.contributingPresent,
        r.securityMdPresent,
        r.codeOfConductPresent,
        r.licensePresent,
      ].filter(Boolean).length;
      return (present / 5) * 100;
    });

    const metrics = {
      staleIssuePct: computePercentage(openIssues.filter((i) => i.isStale).length, openIssues.length),
      stalePrPct: computePercentage(openPrs.filter((p) => p.isStale).length, openPrs.length),
      avgIssueResolutionHours: computeHoursAverage(
        closedIssuesInRange.map((i) => ({ createdAt: i.createdAtGithub, endedAt: i.closedAtGithub })),
      ),
      avgPrMergeHours: computeHoursAverage(
        mergedPrsInRange.map((p) => ({ createdAt: p.createdAtGithub, endedAt: p.mergedAtGithub })),
      ),
      docsCompletenessPct: Number(
        (docsScores.reduce((a, b) => a + b, 0) / docsScores.length).toFixed(1),
      ),
      ciReliabilityPct: computePercentage(passingCiPrs.length, knownCiPrs.length),
      releasesPerQuarter: recentReleases.length,
      firstTimeContributorSharePct: computePercentage(
        allContribs.filter((c) => c.isFirstTime).length,
        allContribs.length,
      ),
    };

    // Weekly activity buckets strictly from real synced issue/PR timestamps
    const buckets = new Map<string, { week: string; issuesOpened: number; prsOpened: number; prsMerged: number }>();
    const toWeekKey = (d: Date) => {
      const copy = new Date(d);
      const day = copy.getUTCDay();
      copy.setUTCDate(copy.getUTCDate() - day);
      return copy.toISOString().slice(0, 10);
    };
    const ensureBucket = (key: string) => {
      let b = buckets.get(key);
      if (!b) {
        b = { week: key, issuesOpened: 0, prsOpened: 0, prsMerged: 0 };
        buckets.set(key, b);
      }
      return b;
    };
    for (const issue of allIssues) {
      if (issue.createdAtGithub >= cutoff) {
        ensureBucket(toWeekKey(issue.createdAtGithub)).issuesOpened += 1;
      }
    }
    for (const pr of allPrs) {
      if (pr.createdAtGithub >= cutoff) {
        ensureBucket(toWeekKey(pr.createdAtGithub)).prsOpened += 1;
      }
      if (pr.mergedAtGithub && pr.mergedAtGithub >= cutoff) {
        ensureBucket(toWeekKey(pr.mergedAtGithub)).prsMerged += 1;
      }
    }
    const weeklyActivity = [...buckets.values()].sort((a, b) => a.week.localeCompare(b.week));

    const categoryMap = new Map<string, number>();
    for (const issue of allIssues) {
      categoryMap.set(issue.category, (categoryMap.get(issue.category) ?? 0) + 1);
    }
    const categoryBreakdown = [...categoryMap.entries()].map(([name, count]) => ({ name, count }));

    const contributorTop = [...allContribs]
      .sort((a, b) => b.contributionsCount - a.contributionsCount)
      .slice(0, 8)
      .map((c) => ({ login: c.login, contributions: c.contributionsCount }));

    const releaseHistory = allReleases
      .filter((r) => r.publishedAt)
      .sort((a, b) => (b.publishedAt!.getTime() - a.publishedAt!.getTime()))
      .slice(0, 10)
      .map((r) => ({
        tagName: r.tagName,
        publishedAt: r.publishedAt!.toISOString().slice(0, 10),
        prerelease: r.prerelease,
      }));

    if (req.query['export'] === 'csv') {
      const csvRows = [
        { metric: 'collection_period_days', value: days, unit: 'days' },
        ...HEALTH_METRIC_DEFINITIONS.map((def) => ({
          metric: def.label,
          value: (metrics as Record<string, number | null>)[def.key] ?? 'unavailable',
          unit: def.unit,
        })),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="maintaineros-health.csv"');
      res.send(toCsv(csvRows));
      return;
    }

    res.json({
      collectionDays: days,
      definitions: HEALTH_METRIC_DEFINITIONS,
      metrics,
      weeklyActivity,
      categoryBreakdown,
      releaseHistory,
      contributorTop,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to compute analytics.' });
  }
});

// Releases
apiV1.get('/releases', async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const userRepos = await db
      .select({ id: repositories.id, fullName: repositories.fullName })
      .from(repositories)
      .where(and(eq(repositories.userId, user.id), isNull(repositories.deletedAt)));
    if (userRepos.length === 0) {
      res.json({ releases: [], mergedPrs: [] });
      return;
    }
    const repoMap = new Map(userRepos.map((r) => [r.id, r.fullName]));
    const repoIds = userRepos.map((r) => r.id);

    const [releaseRows, mergedPrs] = await Promise.all([
      db
        .select()
        .from(releases)
        .where(inArray(releases.repositoryId, repoIds))
        .orderBy(desc(releases.publishedAt)),
      db
        .select()
        .from(pullRequests)
        .where(and(inArray(pullRequests.repositoryId, repoIds), eq(pullRequests.state, 'merged')))
        .orderBy(desc(pullRequests.mergedAtGithub))
        .limit(40),
    ]);

    res.json({
      releases: releaseRows.map((r) => ({ ...r, repoFullName: repoMap.get(r.repositoryId) ?? '' })),
      mergedPrs: mergedPrs.map((p) => ({ ...p, repoFullName: repoMap.get(p.repositoryId) ?? '' })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load releases.' });
  }
});

const releaseUpdateSchema = z.object({
  draftNotes: z.string().max(15000).optional(),
  checklistJson: z
    .array(z.object({ id: z.string(), label: z.string(), checked: z.boolean() }))
    .max(30)
    .optional(),
});

apiV1.patch('/releases/:id', mutationRateLimit, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  const parsed = releaseUpdateSchema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid release update payload.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    const [existing] = await db
      .select({ release: releases, repo: repositories })
      .from(releases)
      .innerJoin(repositories, eq(releases.repositoryId, repositories.id))
      .where(and(eq(releases.id, id), eq(repositories.userId, user.id)));
    if (!existing) {
      res.status(404).json({ error: 'Release not found.' });
      return;
    }
    const [updated] = await db
      .update(releases)
      .set({
        ...(parsed.data.draftNotes !== undefined ? { draftNotes: parsed.data.draftNotes } : {}),
        ...(parsed.data.checklistJson ? { checklistJson: parsed.data.checklistJson } : {}),
        updatedAt: new Date(),
      })
      .where(eq(releases.id, id))
      .returning();
    res.json({ release: { ...updated, repoFullName: existing.repo.fullName } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update release notes.' });
  }
});

// Automations
apiV1.get('/automations', async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const rows = await db
      .select()
      .from(automations)
      .where(eq(automations.userId, user.id))
      .orderBy(desc(automations.createdAt));

    const autoIds = rows.map((a) => a.id);
    const executions =
      autoIds.length > 0
        ? await db
            .select()
            .from(automationExecutions)
            .where(inArray(automationExecutions.automationId, autoIds))
            .orderBy(desc(automationExecutions.executedAt))
            .limit(25)
        : [];

    res.json({ automations: rows, executions });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load automations.' });
  }
});

const createAutomationSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(400).optional(),
  triggerEvent: z.enum([
    'issue.opened',
    'issue.label_recommendation',
    'issue.stale',
    'pr.needs_review',
    'pr.risk_alert',
    'release.checklist',
  ]),
  actions: z.array(z.string().min(1).max(60)).min(1).max(5),
  repositoryId: z.number().int().positive().nullable().optional(),
  dryRun: z.boolean().default(true),
  enabled: z.boolean().default(true),
});

apiV1.post('/automations', mutationRateLimit, async (req: AuthRequest, res) => {
  const parsed = createAutomationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid automation rule payload.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    if (parsed.data.repositoryId) {
      const [repo] = await db
        .select()
        .from(repositories)
        .where(and(eq(repositories.id, parsed.data.repositoryId), eq(repositories.userId, user.id)));
      if (!repo) {
        res.status(403).json({ error: 'Selected repository does not belong to this workspace.' });
        return;
      }
    }
    const [created] = await db
      .insert(automations)
      .values({
        userId: user.id,
        repositoryId: parsed.data.repositoryId ?? null,
        name: parsed.data.name,
        description: parsed.data.description ?? '',
        triggerEvent: parsed.data.triggerEvent,
        actionsJson: parsed.data.actions,
        dryRun: parsed.data.dryRun,
        enabled: parsed.data.enabled,
      })
      .returning();
    await recordAuditLog(user.id, 'automation.create', 'automation', String(created.id), {
      name: created.name,
      dryRun: created.dryRun,
    });
    res.status(201).json({ automation: created });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create automation.' });
  }
});

apiV1.patch('/automations/:id', mutationRateLimit, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  const parsed = z
    .object({
      enabled: z.boolean().optional(),
      dryRun: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Invalid automation update.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    const [updated] = await db
      .update(automations)
      .set({
        ...(parsed.data.enabled !== undefined ? { enabled: parsed.data.enabled } : {}),
        ...(parsed.data.dryRun !== undefined ? { dryRun: parsed.data.dryRun } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(automations.id, id), eq(automations.userId, user.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Automation not found.' });
      return;
    }
    res.json({ automation: updated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update automation.' });
  }
});

apiV1.post('/automations/:id/run', mutationRateLimit, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid automation ID.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    const [rule] = await db
      .select()
      .from(automations)
      .where(and(eq(automations.id, id), eq(automations.userId, user.id)));
    if (!rule) {
      res.status(404).json({ error: 'Automation not found.' });
      return;
    }
    const targetRepos = await db
      .select()
      .from(repositories)
      .where(
        rule.repositoryId
          ? and(eq(repositories.id, rule.repositoryId), eq(repositories.userId, user.id))
          : and(eq(repositories.userId, user.id), isNull(repositories.deletedAt)),
      );
    let runs = 0;
    for (const repo of targetRepos) {
      runs += await runAutomationsForRepository(user.id, repo.id, repo.fullName, rule.triggerEvent);
    }
    res.json({ ok: true, repositoriesEvaluated: targetRepos.length, executionsRecorded: runs });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to execute automation.' });
  }
});

apiV1.delete('/automations/:id', mutationRateLimit, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid automation ID.' });
    return;
  }
  try {
    const user = await resolveDbUser(req);
    await db.delete(automations).where(and(eq(automations.id, id), eq(automations.userId, user.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete automation.' });
  }
});

// Notifications
apiV1.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    res.json({ notifications: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

apiV1.post('/notifications/:id/read', mutationRateLimit, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  try {
    const user = await resolveDbUser(req);
    if (req.params['id'] === 'all') {
      await db.update(notifications).set({ read: true }).where(eq(notifications.userId, user.id));
    } else if (Number.isInteger(id) && id > 0) {
      await db
        .update(notifications)
        .set({ read: true })
        .where(and(eq(notifications.id, id), eq(notifications.userId, user.id)));
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

// Settings, AI Provider config, Audit logs & Account deletion
apiV1.get('/settings', async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const [aiConfig] = await db
      .select()
      .from(aiProviderConfigs)
      .where(eq(aiProviderConfigs.userId, user.id));
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, user.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(20);
    const userRepos = await db
      .select({ fullName: repositories.fullName })
      .from(repositories)
      .where(and(eq(repositories.userId, user.id), isNull(repositories.deletedAt)));
    const repoFullNames = userRepos.map((repo) => repo.fullName).filter(Boolean);
    let webhookEventsCount = 0;
    if (repoFullNames.length > 0) {
      const [webhookRow] = await db
        .select({ total: count() })
        .from(webhookEvents)
        .where(inArray(webhookEvents.repositoryFullName, repoFullNames));
      webhookEventsCount = Number(webhookRow?.total ?? 0);
    }
    res.json({
      notificationPrefs: user.notificationPrefs,
      aiConfig: aiConfig ?? {
        activeProvider: 'builtin-heuristic',
        model: 'gemini-helium',
        allowExternalContentSend: false,
        timeoutMs: 20000,
        totalRequests: 0,
        totalTokensEstimated: 0,
      },
      aiProviders: getAiProvidersStatus(),
      auditLogs: logs,
      webhookEventsCount,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load settings.' });
  }
});

apiV1.patch('/settings', mutationRateLimit, async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      notificationPrefs: z
        .object({
          issueTriage: z.boolean(),
          prReviews: z.boolean(),
          staleWarnings: z.boolean(),
          syncErrors: z.boolean(),
          releaseReminders: z.boolean(),
        })
        .optional(),
      aiConfig: z
        .object({
          activeProvider: z.enum(['builtin-heuristic', 'gemini', 'openai', 'anthropic', 'ollama']),
          model: z.string().min(1).max(100),
          allowExternalContentSend: z.boolean(),
          timeoutMs: z.number().int().min(3000).max(45000).optional(),
        })
        .optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }

  try {
    const user = await resolveDbUser(req);
    if (parsed.data.notificationPrefs) {
      await db
        .update(users)
        .set({ notificationPrefs: parsed.data.notificationPrefs, updatedAt: new Date() })
        .where(eq(users.id, user.id));
    }
    if (parsed.data.aiConfig) {
      await db
        .insert(aiProviderConfigs)
        .values({
          userId: user.id,
          activeProvider: parsed.data.aiConfig.activeProvider,
          model: parsed.data.aiConfig.model,
          allowExternalContentSend: parsed.data.aiConfig.allowExternalContentSend,
          timeoutMs: parsed.data.aiConfig.timeoutMs ?? 20000,
        })
        .onConflictDoUpdate({
          target: aiProviderConfigs.userId,
          set: {
            activeProvider: parsed.data.aiConfig.activeProvider,
            model: parsed.data.aiConfig.model,
            allowExternalContentSend: parsed.data.aiConfig.allowExternalContentSend,
            timeoutMs: parsed.data.aiConfig.timeoutMs ?? 20000,
            updatedAt: new Date(),
          },
        });
    }
    await recordAuditLog(user.id, 'settings.update', 'workspace', String(user.id));
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save settings.' });
  }
});

apiV1.delete('/account', mutationRateLimit, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    await db.delete(users).where(eq(users.id, user.id));
    const sid = req.cookies?.[GITHUB_SESSION_COOKIE] as string | undefined;
    await deletePersistentGitHubSession(sid);
    res.clearCookie(GITHUB_SESSION_COOKIE, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete workspace data.' });
  }
});

app.use('/api/v1', apiV1);

// Global error handler preventing stack traces or internal details from leaking
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Malformed JSON request body.' });
    return;
  }
  logEvent('error', 'unhandled_http_error', {
    error: err instanceof Error ? err.message : 'unknown_error',
  });
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  const server = app.listen(port, '0.0.0.0', () => {
    logEvent('info', 'server.started', {
      port,
      nodeEnv: process.env['NODE_ENV'] || 'development',
      sessionStorageMode: getSessionStorageMode(),
    });
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logEvent('info', 'server.shutting_down', { signal });
    const forceTimer = setTimeout(() => {
      logEvent('warn', 'server.shutdown_timeout', { signal });
      process.exit(1);
    }, 10_000);
    forceTimer.unref?.();

    server.close(async () => {
      try {
        await closePool();
        logEvent('info', 'server.shutdown_complete', { signal });
        process.exit(0);
      } catch (err) {
        logEvent('error', 'server.pool_close_failed', {
          error: err instanceof Error ? err.message : 'pool_close_error',
        });
        process.exit(1);
      }
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();
