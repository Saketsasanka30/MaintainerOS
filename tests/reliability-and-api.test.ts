import crypto from 'node:crypto';
import type { Server } from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getTableName } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  hashSessionToken,
  parseEncryptionKey,
} from '../src/server/crypto.ts';
import { redactSensitiveFields } from '../src/server/logger.ts';
import { GitHubApiError, githubFetch } from '../src/server/github/client.ts';
import { SyncInProgressError } from '../src/server/github/sync.ts';
import { generateReleaseNotesDraft } from '../src/lib/releaseNotes.ts';
import { evaluateAutomationRule } from '../src/server/intelligence/automations.ts';
import { createAuthMiddleware, createRateLimiter } from '../src/server/security.ts';
import { githubSessions } from '../src/db/schema.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('Token Encryption & Session Hashing', () => {
  it('parses valid base64 and hex 32-byte keys and rejects invalid lengths', () => {
    const raw = crypto.randomBytes(32);
    expect(parseEncryptionKey(raw.toString('base64'))?.equals(raw)).toBe(true);
    expect(parseEncryptionKey(raw.toString('hex'))?.equals(raw)).toBe(true);
    expect(parseEncryptionKey('')).toBeNull();
    expect(parseEncryptionKey(undefined)).toBeNull();
    expect(() => parseEncryptionKey('too-short')).toThrow();
  });

  it('encrypts and decrypts tokens with AES-256-GCM and detects tampering or wrong keys', () => {
    const key = crypto.randomBytes(32);
    const otherKey = crypto.randomBytes(32);
    const token = 'gho_example_token_not_real_123456';

    const encrypted = encryptSecret(token, key);
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(encrypted.includes(token)).toBe(false);
    expect(decryptSecret(encrypted, key)).toBe(token);

    // Wrong key must fail authentication tag check
    expect(() => decryptSecret(encrypted, otherKey)).toThrow();

    // Tampered ciphertext must fail authentication tag check
    const parts = encrypted.split(':');
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith('00') ? 'ff' : '00');
    expect(() => decryptSecret(parts.join(':'), key)).toThrow();
  });

  it('hashes session cookies deterministically with SHA-256 and defines github_sessions table', () => {
    const hashA = hashSessionToken('session-abc');
    const hashB = hashSessionToken('session-abc');
    const hashC = hashSessionToken('session-xyz');
    expect(hashA).toHaveLength(64);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashC);
    expect(getTableName(githubSessions)).toBe('github_sessions');
  });
});

describe('GitHub API Client Retries & Error Handling (Mocked)', () => {
  it('retries idempotent GET on 503 and returns parsed JSON on recovery', async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ message: 'Service Unavailable' }), {
          status: 503,
          headers: { 'x-ratelimit-remaining': '4999' },
        });
      }
      return new Response(JSON.stringify({ full_name: 'Saketsasanka30/MaintainerOS' }), {
        status: 200,
        headers: { 'x-ratelimit-remaining': '4998', etag: '"abc123"' },
      });
    }) as typeof fetch;

    const result = await githubFetch<{ full_name: string }>('/repos/Saketsasanka30/MaintainerOS', {
      maxRetries: 2,
      baseDelayMs: 5,
    });
    expect(calls).toBe(2);
    expect(result.data.full_name).toBe('Saketsasanka30/MaintainerOS');
    expect(result.etag).toBe('"abc123"');
    expect(result.rateLimitRemaining).toBe(4998);
  });

  it('sends If-None-Match ETag header and returns notModified on 304', async () => {
    let sentEtag: string | null = null;
    globalThis.fetch = (async (_url, init) => {
      const headers = new Headers(init?.headers);
      sentEtag = headers.get('if-none-match');
      return new Response(null, { status: 304, headers: { etag: '"etag-v1"' } });
    }) as typeof fetch;

    const result = await githubFetch('/repos/owner/repo', { etag: '"etag-v1"' });
    expect(sentEtag).toBe('"etag-v1"');
    expect(result.notModified).toBe(true);
  });

  it('does not retry non-idempotent POST requests and maps 403 rate limit with reset timestamp', async () => {
    let postCalls = 0;
    globalThis.fetch = (async () => {
      postCalls += 1;
      return new Response(JSON.stringify({ message: 'Bad Gateway' }), { status: 502 });
    }) as typeof fetch;

    await expect(
      githubFetch('/repos/owner/repo/issues/1/labels', { maxRetries: 2, baseDelayMs: 5 }, { method: 'POST' }),
    ).rejects.toBeInstanceOf(GitHubApiError);
    expect(postCalls).toBe(1);

    globalThis.fetch = (async () => {
      return new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
        status: 403,
        headers: {
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': '1800000000',
        },
      });
    }) as typeof fetch;

    await expect(githubFetch('/repos/owner/repo', { baseDelayMs: 5 })).rejects.toThrow(/Resets at/);
  });

  it('maps 401 and 404 errors clearly and defines SyncInProgressError with 409 status', async () => {
    globalThis.fetch = (async () => new Response(null, { status: 404 })) as typeof fetch;
    await expect(githubFetch('/repos/missing/repo')).rejects.toThrow(/not found/i);

    globalThis.fetch = (async () => new Response(null, { status: 401 })) as typeof fetch;
    await expect(githubFetch('/user')).rejects.toThrow(/invalid or expired/i);

    const conflictErr = new SyncInProgressError(7);
    expect(conflictErr.status).toBe(409);
    expect(conflictErr.message).toContain('#7');
  });
});

describe('Release Notes Generator', () => {
  it('generates structured markdown with merged PRs and breaking changes', () => {
    const notes = generateReleaseNotesDraft({
      name: 'MaintainerOS v0.2.0',
      tagName: 'v0.2.0',
      mergedPrs: [
        { title: 'Encrypt GitHub sessions', githubNumber: 42, authorLogin: 'alice' },
        { title: 'Add retry backoff', githubNumber: 43, authorLogin: 'bob' },
      ],
      breakingChanges: ['BREAKING: TOKEN_ENCRYPTION_KEY replaces plaintext session config'],
    });
    expect(notes).toContain('# MaintainerOS v0.2.0');
    expect(notes).toContain('- Encrypt GitHub sessions (#42) by @alice');
    expect(notes).toContain('## Breaking Changes');
    expect(notes).toContain('BREAKING: TOKEN_ENCRYPTION_KEY');
  });

  it('handles empty merged PR lists honestly without fabricating entries', () => {
    const notes = generateReleaseNotesDraft({
      name: '',
      tagName: 'v0.1.0',
      mergedPrs: [],
      breakingChanges: [],
    });
    expect(notes).toContain('# v0.1.0');
    expect(notes).toContain('No merged pull requests synced');
    expect(notes).not.toContain('## Breaking Changes');
  });
});

describe('Automation Rule Evaluator (Dry-Run & Live)', () => {
  const sampleIssues = [
    {
      githubNumber: 1,
      title: 'Crash on login',
      state: 'open',
      recommendedLabelsJson: ['bug'],
      labelsApproved: false,
      isStale: true,
    },
    {
      githubNumber: 2,
      title: 'Old approved issue',
      state: 'open',
      recommendedLabelsJson: ['docs'],
      labelsApproved: true,
      isStale: false,
    },
  ];
  const samplePrs = [
    { githubNumber: 10, title: 'Touch auth middleware', state: 'open', draft: false, riskLevel: 'high' },
    { githubNumber: 11, title: 'WIP draft PR', state: 'open', draft: true, riskLevel: 'low' },
  ];

  it('evaluates dry-run rules without emitting notifications', () => {
    const res = evaluateAutomationRule({
      triggerEvent: 'issue.label_recommendation',
      dryRun: true,
      repoFullName: 'Saketsasanka30/MaintainerOS',
      issues: sampleIssues,
      pullRequests: samplePrs,
      releases: [{ tagName: 'v0.1.0' }],
    });
    expect(res.matchedCount).toBe(1);
    expect(res.wouldNotify).toBe(false);
    expect(res.summary.startsWith('[Dry run]')).toBe(true);
    expect(res.sampleItems[0]).toContain('#1:');
  });

  it('evaluates stale issue, PR review, risk alert, and release checklist triggers', () => {
    const stale = evaluateAutomationRule({
      triggerEvent: 'issue.stale',
      dryRun: false,
      repoFullName: 'owner/repo',
      issues: sampleIssues,
      pullRequests: samplePrs,
      releases: [],
    });
    expect(stale.matchedCount).toBe(1);
    expect(stale.wouldNotify).toBe(true);

    const review = evaluateAutomationRule({
      triggerEvent: 'pr.needs_review',
      dryRun: false,
      repoFullName: 'owner/repo',
      issues: sampleIssues,
      pullRequests: samplePrs,
      releases: [],
    });
    expect(review.matchedCount).toBe(1);

    const risk = evaluateAutomationRule({
      triggerEvent: 'pr.risk_alert',
      dryRun: false,
      repoFullName: 'owner/repo',
      issues: sampleIssues,
      pullRequests: samplePrs,
      releases: [],
    });
    expect(risk.matchedCount).toBe(1);

    const rel = evaluateAutomationRule({
      triggerEvent: 'release.checklist',
      dryRun: true,
      repoFullName: 'owner/repo',
      issues: [],
      pullRequests: [],
      releases: [{ tagName: 'v0.1.0' }],
    });
    expect(rel.matchedCount).toBe(1);
    expect(rel.sampleItems).toEqual(['v0.1.0']);
  });
});

describe('Structured Logger Redaction', () => {
  it('redacts sensitive credentials, tokens, cookies, and authorization headers recursively', () => {
    const sanitized = redactSensitiveFields({
      event: 'auth',
      authorization: 'Bearer abc',
      accessToken: 'secret-token',
      nested: {
        password: 'pw',
        cookie: 'oauth_session=xyz',
        okField: 'visible',
      },
    }) as Record<string, any>;

    expect(sanitized.authorization).toBe('[REDACTED]');
    expect(sanitized.accessToken).toBe('[REDACTED]');
    expect(sanitized.nested.password).toBe('[REDACTED]');
    expect(sanitized.nested.cookie).toBe('[REDACTED]');
    expect(sanitized.nested.okField).toBe('visible');
  });
});

describe('Express API Integration Checks', () => {
  it('enforces security headers, auth, rate limiting, and safe malformed-JSON errors', async () => {
    const testApp = express();
    testApp.use((_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
      next();
    });
    testApp.use(express.json({ limit: '1mb' }));

    const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 2, maxBuckets: 100 });
    const authMw = createAuthMiddleware(async (token) => {
      if (token === 'ok-token') return { uid: 'u1' } as DecodedIdToken;
      throw new Error('invalid');
    });

    testApp.get('/health', (_req, res) => res.json({ status: 'ok' }));
    testApp.post('/protected', limiter.middleware, authMw, (_req, res) => res.json({ ok: true }));
    testApp.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Malformed JSON request body.' });
        return;
      }
      res.status(500).json({ error: 'Unexpected server error.' });
    });

    const server: Server = await new Promise((resolve) => {
      const s = testApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    const base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;

    try {
      const health = await fetch(`${base}/health`);
      expect(health.status).toBe(200);
      expect(health.headers.get('x-content-type-options')).toBe('nosniff');
      expect(health.headers.get('cross-origin-opener-policy')).toBe('same-origin-allow-popups');

      const badJson = await fetch(`${base}/protected`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid',
      });
      expect(badJson.status).toBe(400);
      const badJsonBody = (await badJson.json()) as { error: string };
      expect(badJsonBody.error).toContain('Malformed JSON');

      const unauth = await fetch(`${base}/protected`, { method: 'POST' });
      expect(unauth.status).toBe(401);

      const ok = await fetch(`${base}/protected`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ok-token' },
      });
      expect(ok.status).toBe(200);

      const limited = await fetch(`${base}/protected`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ok-token' },
      });
      expect(limited.status).toBe(429);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
