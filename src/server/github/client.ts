const GITHUB_API_BASE = 'https://api.github.com';

export interface GitHubClientOptions {
  token?: string | null;
}

export interface GitHubApiResult<T> {
  data: T;
  rateLimitRemaining: number | null;
  etag: string | null;
}

export class GitHubApiError extends Error {
  status: number;
  rateLimitRemaining: number | null;

  constructor(message: string, status: number, rateLimitRemaining: number | null = null) {
    super(message);
    this.status = status;
    this.rateLimitRemaining = rateLimitRemaining;
  }
}

export async function githubFetch<T>(
  path: string,
  options: GitHubClientOptions = {},
  init: RequestInit = {},
): Promise<GitHubApiResult<T>> {
  const token = options.token || process.env['GITHUB_TOKEN'] || null;
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/vnd.github+json');
  headers.set('User-Agent', 'MaintainerOS/0.1.0');
  headers.set('X-GitHub-Api-Version', '2022-11-28');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const resp = await fetch(`${GITHUB_API_BASE}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });

    const rlHeader = resp.headers.get('x-ratelimit-remaining');
    const rateLimitRemaining = rlHeader !== null ? Number(rlHeader) : null;
    const etag = resp.headers.get('etag');

    if (resp.status === 403 && rateLimitRemaining === 0) {
      throw new GitHubApiError(
        'GitHub API rate limit reached. Connect GitHub OAuth or wait for the quota window to reset.',
        429,
        0,
      );
    }

    if (resp.status === 404) {
      throw new GitHubApiError('Repository or resource not found on GitHub.', 404, rateLimitRemaining);
    }

    if (resp.status === 401) {
      throw new GitHubApiError('GitHub credentials are invalid or expired.', 401, rateLimitRemaining);
    }

    if (!resp.ok) {
      throw new GitHubApiError(
        `GitHub API responded with status ${resp.status}.`,
        resp.status,
        rateLimitRemaining,
      );
    }

    const data = (await resp.json()) as T;
    return { data, rateLimitRemaining, etag };
  } finally {
    clearTimeout(timer);
  }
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
