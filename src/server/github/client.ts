const GITHUB_API_BASE = 'https://api.github.com';

export interface GitHubClientOptions {
  token?: string | null;
  etag?: string | null;
  maxRetries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
}

export interface GitHubApiResult<T> {
  data: T;
  rateLimitRemaining: number | null;
  etag: string | null;
  notModified?: boolean;
}

export class GitHubApiError extends Error {
  status: number;
  rateLimitRemaining: number | null;
  retryAfterSeconds: number | null;

  constructor(
    message: string,
    status: number,
    rateLimitRemaining: number | null = null,
    retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.status = status;
    this.rateLimitRemaining = rateLimitRemaining;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterSeconds(header: string | null): number | null {
  if (!header) return null;
  const numeric = Number(header);
  if (Number.isFinite(numeric) && numeric >= 0) {
    return Math.min(Math.ceil(numeric), 30);
  }
  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) {
    const diffSec = Math.ceil((dateMs - Date.now()) / 1000);
    return Math.max(0, Math.min(diffSec, 30));
  }
  return null;
}

function formatResetTime(resetHeader: string | null): string {
  if (!resetHeader) return '';
  const epoch = Number(resetHeader);
  if (!Number.isFinite(epoch) || epoch <= 0) return '';
  return ` Resets at ${new Date(epoch * 1000).toISOString()}.`;
}

export async function githubFetch<T>(
  path: string,
  options: GitHubClientOptions = {},
  init: RequestInit = {},
): Promise<GitHubApiResult<T>> {
  const token = options.token || process.env['GITHUB_TOKEN'] || null;
  const method = (init.method || 'GET').toUpperCase();
  const isIdempotentGet = method === 'GET' || method === 'HEAD';
  const maxRetries = isIdempotentGet ? (options.maxRetries ?? 2) : 0;
  const baseDelayMs = options.baseDelayMs ?? 300;
  const timeoutMs = options.timeoutMs ?? 15_000;

  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/vnd.github+json');
  headers.set('User-Agent', 'MaintainerOS/0.1.0');
  headers.set('X-GitHub-Api-Version', '2022-11-28');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.etag) {
    headers.set('If-None-Match', options.etag);
  }

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const resp = await fetch(`${GITHUB_API_BASE}${path}`, {
        ...init,
        method,
        headers,
        signal: controller.signal,
      });

      const rlHeader = resp.headers.get('x-ratelimit-remaining');
      const rateLimitRemaining = rlHeader !== null ? Number(rlHeader) : null;
      const etag = resp.headers.get('etag');
      const retryAfterSeconds = parseRetryAfterSeconds(resp.headers.get('retry-after'));

      if (resp.status === 304) {
        return {
          data: undefined as unknown as T,
          rateLimitRemaining,
          etag: etag ?? options.etag ?? null,
          notModified: true,
        };
      }

      if (resp.status === 403 && rateLimitRemaining === 0) {
        const resetNote = formatResetTime(resp.headers.get('x-ratelimit-reset'));
        throw new GitHubApiError(
          `GitHub API rate limit reached. Connect GitHub OAuth or wait for the quota window to reset.${resetNote}`,
          429,
          0,
          retryAfterSeconds,
        );
      }

      if (resp.status === 404) {
        throw new GitHubApiError('Repository or resource not found on GitHub.', 404, rateLimitRemaining);
      }

      if (resp.status === 401) {
        throw new GitHubApiError('GitHub credentials are invalid or expired.', 401, rateLimitRemaining);
      }

      const shouldRetry =
        isIdempotentGet &&
        attempt < maxRetries &&
        (resp.status === 429 || resp.status === 502 || resp.status === 503 || resp.status === 504);

      if (shouldRetry) {
        const delayMs =
          retryAfterSeconds !== null
            ? retryAfterSeconds * 1000
            : Math.min(baseDelayMs * 2 ** attempt, 4000);
        await sleep(delayMs);
        continue;
      }

      if (!resp.ok) {
        throw new GitHubApiError(
          `GitHub API responded with status ${resp.status}.`,
          resp.status,
          rateLimitRemaining,
          retryAfterSeconds,
        );
      }

      const data = (await resp.json()) as T;
      return { data, rateLimitRemaining, etag };
    } catch (err) {
      lastError = err;
      if (err instanceof GitHubApiError) {
        throw err;
      }
      if (isIdempotentGet && attempt < maxRetries) {
        await sleep(Math.min(baseDelayMs * 2 ** attempt, 4000));
        continue;
      }
      throw new GitHubApiError(
        err instanceof Error && err.name === 'AbortError'
          ? 'GitHub API request timed out.'
          : err instanceof Error
            ? `GitHub network request failed: ${err.message}`
            : 'GitHub network request failed.',
        504,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new GitHubApiError('GitHub API request failed.', 502);
}

export function validateRepoFullName(input: string): { owner: string; name: string; fullName: string } | null {
  const cleaned = input
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const match = cleaned.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (!match) return null;
  const owner = match[1];
  const name = match[2];
  if (owner === '.' || owner === '..' || name === '.' || name === '..') return null;
  return { owner, name, fullName: `${owner}/${name}` };
}

export function sanitizeExternalUrl(url: string | null | undefined): string {
  if (!url) return 'https://github.com';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return 'https://github.com';
  } catch {
    return 'https://github.com';
  }
}
