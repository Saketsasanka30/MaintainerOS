import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  analyzeIssuesBatch,
  analyzeMissingInfo,
  classifyIssueCategory,
  detectDuplicates,
} from '../src/server/intelligence/issues.ts';
import { analyzePullRequest } from '../src/server/intelligence/pullRequests.ts';
import {
  computeHoursAverage,
  computePercentage,
  toCsv,
} from '../src/server/intelligence/analytics.ts';
import { validateRepoFullName } from '../src/server/github/client.ts';
import { verifyGitHubWebhookSignature } from '../src/server/oauthHelpers.ts';

describe('Issue Intelligence Engine', () => {
  it('classifies security and bug reports with clear rationale', () => {
    const sec = classifyIssueCategory('XSS vulnerability in markdown preview', 'Script executes', []);
    expect(sec.category).toBe('Security');
    expect(sec.reason.length).toBeGreaterThan(10);

    const bug = classifyIssueCategory('App crash on startup', 'TypeError thrown', ['bug']);
    expect(bug.category).toBe('Bug');
    expect(bug.reason).toContain('bug');
  });

  it('detects missing reproduction information for short bug reports', () => {
    const missing = analyzeMissingInfo('Bug', 'It fails whenever I click save and nothing happens after loading.');
    expect(missing).toContain('Reproduction steps or minimal example');
    expect(missing).toContain('Environment or version information');
  });

  it('detects likely duplicates using multi-signal overlap', () => {
    const older = {
      githubNumber: 12,
      title: 'Server crash when syncing repository with empty releases',
      body: 'Calling sync on a repository with zero releases triggers unhandled TypeError in parser',
      state: 'open' as const,
      labels: ['bug'],
      commentsCount: 2,
      reactionsCount: 4,
      createdAt: new Date('2026-10-01T00:00:00Z'),
      updatedAt: new Date('2026-10-02T00:00:00Z'),
    };
    const newer = {
      githubNumber: 45,
      title: 'Server crash when syncing repository with empty releases',
      body: 'Sync fails on repository having zero releases with unhandled TypeError in parser',
      state: 'open' as const,
      labels: ['bug'],
      commentsCount: 0,
      reactionsCount: 1,
      createdAt: new Date('2026-11-01T00:00:00Z'),
      updatedAt: new Date('2026-11-01T00:00:00Z'),
    };
    const dup = detectDuplicates(newer, [older, newer]);
    expect(dup.duplicateOfNumber).toBe(12);
    expect(dup.confidence).toBeGreaterThan(0.5);
    expect(dup.reason).toContain('#12');
  });

  it('identifies stale and beginner-friendly issues in batch', () => {
    const now = new Date('2026-12-23T00:00:00Z');
    const results = analyzeIssuesBatch(
      [
        {
          githubNumber: 101,
          title: 'Typo in README setup instructions',
          body: 'Line 42 has a typo in the documentation guide explaining local environment setup cleanly.',
          state: 'open',
          labels: ['documentation'],
          commentsCount: 0,
          reactionsCount: 0,
          createdAt: new Date('2026-09-01T00:00:00Z'),
          updatedAt: new Date('2026-09-01T00:00:00Z'),
        },
      ],
      30,
      ['alice', 'bob'],
      now,
    );
    const r = results.get(101)!;
    expect(r.isStale).toBe(true);
    expect(r.isAwaitingResponse).toBe(true);
    expect(r.isBeginnerFriendly).toBe(true);
    expect(r.recommendedAssignee).toBeTruthy();
  });
});

describe('Pull Request Intelligence Engine', () => {
  it('flags high risk for sensitive paths, failing CI, and missing tests', () => {
    const res = analyzePullRequest(
      {
        githubNumber: 77,
        title: 'Update OAuth callback flow',
        body: 'Short',
        state: 'open',
        authorLogin: 'alice',
        draft: false,
        labels: [],
        additions: 620,
        deletions: 80,
        changedFiles: 18,
        changedFilenames: ['src/auth/oauth.ts', 'server.ts'],
        ciStatus: 'failure',
        createdAt: new Date('2026-12-01T00:00:00Z'),
        updatedAt: new Date('2026-12-01T00:00:00Z'),
      },
      {
        requireDescription: true,
        requireTests: true,
        maxFilesBeforeRisk: 15,
        maxLinesBeforeRisk: 500,
        riskyPaths: ['auth'],
      },
      14,
      ['alice', 'bob', 'carol'],
      new Date('2026-12-23T00:00:00Z'),
    );
    expect(res.riskLevel).toBe('high');
    expect(res.missingDescription).toBe(true);
    expect(res.missingTests).toBe(true);
    expect(res.isStale).toBe(true);
    expect(res.recommendedReviewers).toEqual(['bob', 'carol']);
  });
});

describe('Analytics & Security Helpers', () => {
  it('distinguishes unavailable data from zero', () => {
    expect(computePercentage(0, 0)).toBeNull();
    expect(computePercentage(0, 10)).toBe(0);
    expect(computeHoursAverage([])).toBeNull();
    expect(
      computeHoursAverage([
        { createdAt: new Date('2026-12-01T00:00:00Z'), endedAt: new Date('2026-12-01T12:00:00Z') },
      ]),
    ).toBe(12);
  });

  it('escapes CSV values safely', () => {
    const csv = toCsv([{ metric: 'CI, reliability', value: 98.5 }]);
    expect(csv).toContain('"CI, reliability"');
  });

  it('validates GitHub repo identifiers safely', () => {
    expect(validateRepoFullName('https://github.com/vitejs/vite.git')?.fullName).toBe('vitejs/vite');
    expect(validateRepoFullName('../secret')).toBeNull();
    expect(validateRepoFullName('owner/repo/extra')).toBeNull();
  });

  it('verifies GitHub HMAC-SHA256 webhook signatures in constant time', () => {
    const secret = 'test_webhook_secret';
    const payload = Buffer.from(JSON.stringify({ action: 'opened' }), 'utf8');
    const sig = `sha256=${crypto.createHmac('sha256', secret).update(payload).digest('hex')}`;
    expect(verifyGitHubWebhookSignature(payload, sig, secret)).toBe(true);
    expect(verifyGitHubWebhookSignature(payload, 'sha256=deadbeef', secret)).toBe(false);
  });
});
