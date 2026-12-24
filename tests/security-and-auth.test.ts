import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getTableName } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  canAccessRepository,
  createAuthMiddleware,
  createRateLimiter,
  isSafeOllamaUrl,
  parseWebhookPayload,
  type AuthenticatedRequest,
} from '../src/server/security.ts';
import {
  consumeOAuthState,
  createOAuthState,
  deleteGitHubSession,
  getGitHubSession,
  isAllowedRequestOrigin,
  saveGitHubSession,
  verifyGitHubWebhookSignature,
} from '../src/server/oauthHelpers.ts';
import * as schema from '../src/db/schema.ts';
import { db } from '../src/db/index.ts';

function createMockResponse() {
  let statusCode = 200;
  let body: unknown = undefined;
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
  } as unknown as Response;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

describe('Authentication Middleware', () => {
  const validTokenPayload = { uid: 'firebase-uid-123', email: 'maintainer@example.com' } as DecodedIdToken;
  const middleware = createAuthMiddleware(async (token) => {
    if (token === 'valid-token') return validTokenPayload;
    throw new Error('Token expired');
  });

  it('rejects requests without an Authorization header', async () => {
    const req = { headers: {} } as AuthenticatedRequest;
    const mockRes = createMockResponse();
    let nextCalled = false;

    await middleware(req, mockRes.res, () => {
      nextCalled = true;
    });

    expect(nextCalled).toBe(false);
    expect(mockRes.getStatus()).toBe(401);
  });

  it('rejects non-Bearer and empty Bearer tokens', async () => {
    for (const header of ['Basic abc123', 'Bearer   ']) {
      const req = { headers: { authorization: header } } as AuthenticatedRequest;
      const mockRes = createMockResponse();
      let nextCalled = false;

      await middleware(req, mockRes.res, () => {
        nextCalled = true;
      });

      expect(nextCalled).toBe(false);
      expect(mockRes.getStatus()).toBe(401);
    }
  });

  it('rejects invalid or expired tokens', async () => {
    const req = { headers: { authorization: 'Bearer expired-token' } } as AuthenticatedRequest;
    const mockRes = createMockResponse();
    let nextCalled = false;

    await middleware(req, mockRes.res, () => {
      nextCalled = true;
    });

    expect(nextCalled).toBe(false);
    expect(mockRes.getStatus()).toBe(401);
  });

  it('attaches decoded user and proceeds on valid token', async () => {
    const req = { headers: { authorization: 'Bearer valid-token' } } as AuthenticatedRequest;
    const mockRes = createMockResponse();
    let nextCalled = false;

    await middleware(req, mockRes.res, () => {
      nextCalled = true;
    });

    expect(nextCalled).toBe(true);
    expect(req.user?.uid).toBe('firebase-uid-123');
    expect(mockRes.getStatus()).toBe(200);
  });
});

describe('Authorization & Rate Limiting', () => {
  it('enforces repository ownership strictly', () => {
    expect(canAccessRepository(42, 42)).toBe(true);
    expect(canAccessRepository(42, 99)).toBe(false);
    expect(canAccessRepository(0, 0)).toBe(false);
    expect(canAccessRepository(-1, -1)).toBe(false);
  });

  it('limits requests within window, resets after window, and bounds memory', () => {
    const limiter = createRateLimiter({ windowMs: 1000, maxRequests: 2, maxBuckets: 3 });

    expect(limiter.check('ip-1', 100).allowed).toBe(true);
    expect(limiter.check('ip-1', 200).allowed).toBe(true);
    expect(limiter.check('ip-1', 300).allowed).toBe(false);

    // Resets once window expires
    expect(limiter.check('ip-1', 1200).allowed).toBe(true);

    // Bounded size when many distinct keys arrive
    limiter.check('ip-2', 1200);
    limiter.check('ip-3', 1200);
    limiter.check('ip-4', 1200);
    expect(limiter.size()).toBeLessThanOrEqual(3);

    // Express middleware returns 429 when over limit
    const req = { ip: 'ip-mw' } as Request;
    const mwLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 1, maxBuckets: 10 });
    const firstRes = createMockResponse();
    let passed = 0;
    mwLimiter.middleware(req, firstRes.res, () => {
      passed += 1;
    });
    const secondRes = createMockResponse();
    mwLimiter.middleware(req, secondRes.res, () => {
      passed += 1;
    });
    expect(passed).toBe(1);
    expect(secondRes.getStatus()).toBe(429);
  });
});

describe('Webhook Validation & Signatures', () => {
  const secret = 'test-webhook-secret';

  it('validates HMAC-SHA256 signatures and rejects invalid headers', () => {
    const body = Buffer.from(JSON.stringify({ action: 'opened' }), 'utf8');
    const digest = crypto.createHmac('sha256', secret).update(body).digest('hex');

    expect(verifyGitHubWebhookSignature(body, `sha256=${digest}`, secret)).toBe(true);
    expect(verifyGitHubWebhookSignature(body, `sha256=${'0'.repeat(64)}`, secret)).toBe(false);
    expect(verifyGitHubWebhookSignature(body, digest, secret)).toBe(false);
    expect(verifyGitHubWebhookSignature(body, `sha256=${digest}`, '')).toBe(false);
  });

  it('parses valid payloads and rejects malformed JSON, non-objects, and invalid repo names', () => {
    const valid = parseWebhookPayload(
      Buffer.from(JSON.stringify({ repository: { full_name: 'Saketsasanka30/MaintainerOS' } })),
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.fullName).toBe('Saketsasanka30/MaintainerOS');
    }

    const pingNoRepo = parseWebhookPayload(JSON.stringify({ zen: 'Keep it logically awesome.' }));
    expect(pingNoRepo.ok).toBe(true);
    if (pingNoRepo.ok) expect(pingNoRepo.fullName).toBe('');

    expect(parseWebhookPayload('{not valid json').ok).toBe(false);
    expect(parseWebhookPayload('["array-not-object"]').ok).toBe(false);
    expect(parseWebhookPayload(JSON.stringify({ repository: { full_name: '../../etc/passwd' } })).ok).toBe(false);
  });
});

describe('OAuth State, Session & Origin Guards', () => {
  it('enforces single-use browser-bound OAuth state nonces', () => {
    const { state, nonce } = createOAuthState('user-1');

    // Wrong nonce must fail and consume state
    expect(consumeOAuthState(state, 'wrong-nonce').valid).toBe(false);
    // Replay after failure must fail
    expect(consumeOAuthState(state, nonce).valid).toBe(false);

    // Fresh state succeeds once and cannot be replayed
    const fresh = createOAuthState('user-1');
    expect(consumeOAuthState(fresh.state, fresh.nonce)).toEqual({ valid: true, userUid: 'user-1' });
    expect(consumeOAuthState(fresh.state, fresh.nonce).valid).toBe(false);
  });

  it('validates allowed Origin against APP_URL', () => {
    const original = process.env['APP_URL'];
    process.env['APP_URL'] = 'https://maintaineros.example.com';
    try {
      expect(isAllowedRequestOrigin('https://maintaineros.example.com')).toBe(true);
      expect(isAllowedRequestOrigin('https://evil.example.com')).toBe(false);
      expect(isAllowedRequestOrigin(undefined)).toBe(false);
    } finally {
      if (original === undefined) delete process.env['APP_URL'];
      else process.env['APP_URL'] = original;
    }
  });

  it('stores, retrieves, and clears GitHub session entries', () => {
    const id = 'test-session-id-123';
    saveGitHubSession(id, {
      accessToken: 'placeholder-token',
      githubLogin: 'octocat',
      githubAvatarUrl: 'https://avatars.githubusercontent.com/u/1',
      scope: 'read:user',
    });
    expect(getGitHubSession(id)?.githubLogin).toBe('octocat');
    deleteGitHubSession(id);
    expect(getGitHubSession(id)).toBeNull();
  });
});

describe('SSRF Protection for Self-Hosted Ollama URL', () => {
  it('blocks cloud metadata, link-local, credentialed, and non-HTTP URLs', () => {
    expect(isSafeOllamaUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isSafeOllamaUrl('http://169.254.170.2/v2/credentials')).toBe(false);
    expect(isSafeOllamaUrl('http://2852039166/latest/meta-data/')).toBe(false);
    expect(isSafeOllamaUrl('http://metadata.google.internal/computeMetadata/v1/')).toBe(false);
    expect(isSafeOllamaUrl('http://[fd00:ec2::254]/latest/meta-data/')).toBe(false);
    expect(isSafeOllamaUrl('http://[::ffff:169.254.169.254]/')).toBe(false);
    expect(isSafeOllamaUrl('http://[fe80::1]:11434')).toBe(false);
    expect(isSafeOllamaUrl('http://0.0.0.0:11434')).toBe(false);
    expect(isSafeOllamaUrl('http://user:pass@localhost:11434')).toBe(false);
    expect(isSafeOllamaUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeOllamaUrl('not-a-url')).toBe(false);
  });

  it('allows safe local and self-hosted HTTP(S) Ollama endpoints', () => {
    expect(isSafeOllamaUrl('http://localhost:11434')).toBe(true);
    expect(isSafeOllamaUrl('http://127.0.0.1:11434')).toBe(true);
    expect(isSafeOllamaUrl('http://ollama:11434')).toBe(true);
    expect(isSafeOllamaUrl('https://ollama.internal.example.com')).toBe(true);
  });
});

describe('Database Schema & Client Boundaries', () => {
  it('defines all 13 normalized PostgreSQL tables', () => {
    const tables = [
      schema.users,
      schema.repositories,
      schema.repositorySyncs,
      schema.issues,
      schema.pullRequests,
      schema.contributors,
      schema.releases,
      schema.automations,
      schema.automationExecutions,
      schema.notifications,
      schema.aiProviderConfigs,
      schema.auditLogs,
      schema.webhookEvents,
    ];
    const names = tables.map((t) => getTableName(t));
    expect(names).toEqual([
      'users',
      'repositories',
      'repository_syncs',
      'issues',
      'pull_requests',
      'contributors',
      'releases',
      'automations',
      'automation_executions',
      'notifications',
      'ai_provider_configs',
      'audit_logs',
      'webhook_events',
    ]);
  });

  it('exports lazy Drizzle client without requiring eager startup DB connection', () => {
    expect(typeof db.select).toBe('function');
    expect(typeof db.insert).toBe('function');
    expect(typeof db.update).toBe('function');
    expect(typeof db.delete).toBe('function');
  });
});
