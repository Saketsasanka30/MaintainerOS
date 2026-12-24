import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { validateRepoFullName } from './github/client.ts';

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  maxBuckets?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

export interface RateLimiter {
  check: (key: string, now?: number) => RateLimitResult;
  size: () => number;
  middleware: (req: Request, res: Response, next: NextFunction) => void;
}

/**
 * Bounded in-memory fixed-window rate limiter.
 * Sweeps expired entries before evicting the oldest entry so memory stays capped.
 */
export function createRateLimiter(options: RateLimitOptions): RateLimiter {
  const { windowMs, maxRequests, maxBuckets = 5000 } = options;
  const buckets = new Map<string, { count: number; resetAt: number }>();

  const prune = (now: number) => {
    for (const [bucketKey, entry] of buckets.entries()) {
      if (entry.resetAt <= now) buckets.delete(bucketKey);
    }
    while (buckets.size >= maxBuckets) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  };

  const check = (key: string, now = Date.now()): RateLimitResult => {
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      if (!existing && buckets.size >= maxBuckets) {
        prune(now);
      }
      const resetAt = now + windowMs;
      buckets.set(key, { count: 1, resetAt });
      return { allowed: true, remaining: Math.max(0, maxRequests - 1), resetAt };
    }

    if (existing.count >= maxRequests) {
      return { allowed: false, remaining: 0, resetAt: existing.resetAt };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - existing.count),
      resetAt: existing.resetAt,
    };
  };

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    const result = check(req.ip || 'unknown');
    if (!result.allowed) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
      return;
    }
    next();
  };

  return {
    check,
    size: () => buckets.size,
    middleware,
  };
}

/**
 * Verifies tenant ownership of a repository record.
 */
export function canAccessRepository(repoUserId: number, requestingUserId: number): boolean {
  return (
    Number.isInteger(repoUserId) &&
    Number.isInteger(requestingUserId) &&
    repoUserId > 0 &&
    repoUserId === requestingUserId
  );
}

const BLOCKED_METADATA_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'metadata.azure.com',
  '0.0.0.0',
  '::',
  'fd00:ec2::254',
]);

/**
 * Validates an operator-configured Ollama base URL.
 * Allows http/https self-hosted endpoints (including localhost and LAN hosts) while
 * blocking credentials-in-URL and cloud metadata / link-local addresses.
 */
export function isSafeOllamaUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (BLOCKED_METADATA_HOSTS.has(host)) return false;

  // Block IPv4 link-local / cloud metadata range (169.254.0.0/16)
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(host)) {
    return false;
  }
  // Block IPv4-mapped IPv6 link-local (::ffff:169.254.x.x -> ::ffff:a9fe:xxxx)
  if (host.startsWith('::ffff:a9fe:') || host.startsWith('::ffff:169.254.')) {
    return false;
  }
  // Block IPv6 link-local prefix (fe80::/10)
  if (/^fe[89ab][0-9a-f]?:/i.test(host)) {
    return false;
  }

  return true;
}

export type ParsedWebhookResult =
  | { ok: true; fullName: string; payload: Record<string, unknown> }
  | { ok: false; error: string };

/**
 * Safely parses a verified GitHub webhook JSON body and validates repository.full_name when present.
 */
export function parseWebhookPayload(rawBody: Buffer | string): ParsedWebhookResult {
  let decoded: unknown;
  try {
    const text = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
    decoded = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Malformed JSON webhook payload.' };
  }

  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
    return { ok: false, error: 'Webhook payload must be a JSON object.' };
  }

  const payload = decoded as Record<string, unknown>;
  const repoObj =
    payload['repository'] && typeof payload['repository'] === 'object' && !Array.isArray(payload['repository'])
      ? (payload['repository'] as Record<string, unknown>)
      : null;
  const rawFullName = typeof repoObj?.['full_name'] === 'string' ? repoObj['full_name'].trim() : '';

  if (rawFullName) {
    const normalized = validateRepoFullName(rawFullName);
    if (!normalized) {
      return { ok: false, error: 'Invalid repository full_name in webhook payload.' };
    }
    return { ok: true, fullName: normalized.fullName, payload };
  }

  return { ok: true, fullName: '', payload };
}

export interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
  dbUserId?: number;
}

/**
 * Factory for Bearer token verification middleware so token-handling paths can be unit-tested cleanly.
 */
export function createAuthMiddleware(
  verifyIdToken: (token: string) => Promise<DecodedIdToken>,
) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Unauthorized: Empty authentication token.' });
      return;
    }

    try {
      req.user = await verifyIdToken(token);
      next();
    } catch {
      res.status(401).json({ error: 'Unauthorized: Invalid or expired session.' });
    }
  };
}
