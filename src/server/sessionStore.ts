import { lt, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { githubSessions } from '../db/schema.ts';
import { decryptSecret, encryptSecret, hashSessionToken, parseEncryptionKey } from './crypto.ts';
import { logEvent } from './logger.ts';
import {
  deleteGitHubSession as deleteMemorySession,
  getGitHubSession as getMemorySession,
  saveGitHubSession as saveMemorySession,
} from './oauthHelpers.ts';

export type SessionStorageMode = 'postgres-encrypted' | 'memory-ephemeral';

export interface StoredGitHubSession {
  accessToken: string;
  githubLogin: string;
  githubAvatarUrl: string;
  scope: string;
  expiresAt: number;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getSessionStorageMode(): SessionStorageMode {
  try {
    return parseEncryptionKey() ? 'postgres-encrypted' : 'memory-ephemeral';
  } catch {
    return 'memory-ephemeral';
  }
}

export async function savePersistentGitHubSession(
  sessionId: string,
  entry: Omit<StoredGitHubSession, 'expiresAt'>,
): Promise<SessionStorageMode> {
  const key = parseEncryptionKey();
  if (!key) {
    saveMemorySession(sessionId, entry);
    return 'memory-ephemeral';
  }

  const tokenHash = hashSessionToken(sessionId);
  const encryptedAccessToken = encryptSecret(entry.accessToken, key);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  // Best-effort cleanup of expired sessions
  db.delete(githubSessions).where(lt(githubSessions.expiresAt, new Date())).catch(() => {
    // Ignore background cleanup failures
  });

  await db
    .insert(githubSessions)
    .values({
      sessionTokenHash: tokenHash,
      encryptedAccessToken,
      githubLogin: entry.githubLogin,
      githubAvatarUrl: entry.githubAvatarUrl,
      scope: entry.scope,
      expiresAt,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: githubSessions.sessionTokenHash,
      set: {
        encryptedAccessToken,
        githubLogin: entry.githubLogin,
        githubAvatarUrl: entry.githubAvatarUrl,
        scope: entry.scope,
        expiresAt,
        updatedAt: new Date(),
      },
    });

  return 'postgres-encrypted';
}

export async function getPersistentGitHubSession(
  sessionId: string | undefined,
): Promise<StoredGitHubSession | null> {
  if (!sessionId) return null;

  const key = parseEncryptionKey();
  if (!key) {
    return getMemorySession(sessionId);
  }

  const tokenHash = hashSessionToken(sessionId);
  const [row] = await db
    .select()
    .from(githubSessions)
    .where(eq(githubSessions.sessionTokenHash, tokenHash));

  if (!row) return null;
  if (row.expiresAt.getTime() <= Date.now()) {
    await db.delete(githubSessions).where(eq(githubSessions.id, row.id));
    return null;
  }

  try {
    const accessToken = decryptSecret(row.encryptedAccessToken, key);
    return {
      accessToken,
      githubLogin: row.githubLogin,
      githubAvatarUrl: row.githubAvatarUrl,
      scope: row.scope,
      expiresAt: row.expiresAt.getTime(),
    };
  } catch (err) {
    logEvent('error', 'github_session.decrypt_failed', {
      sessionIdHashPrefix: tokenHash.slice(0, 8),
      error: err instanceof Error ? err.message : 'decrypt_error',
    });
    await db.delete(githubSessions).where(eq(githubSessions.id, row.id)).catch(() => {});
    return null;
  }
}

export async function deletePersistentGitHubSession(sessionId: string | undefined): Promise<void> {
  if (!sessionId) return;
  deleteMemorySession(sessionId);

  const key = parseEncryptionKey();
  if (!key) return;

  const tokenHash = hashSessionToken(sessionId);
  await db.delete(githubSessions).where(eq(githubSessions.sessionTokenHash, tokenHash));
}
