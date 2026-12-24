import crypto from 'node:crypto';

const CIPHER_VERSION = 'v1';
const IV_BYTES = 12;
const KEY_BYTES = 32;

/**
 * Parses TOKEN_ENCRYPTION_KEY from process.env (accepts 32-byte base64 or 64-char hex).
 * Returns null if unset. Throws an explicit error if configured with an invalid length.
 */
export function parseEncryptionKey(rawKey: string | undefined = process.env['TOKEN_ENCRYPTION_KEY']): Buffer | null {
  const trimmed = rawKey?.trim() ?? '';
  if (!trimmed) return null;

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }

  const base64Buf = Buffer.from(trimmed, 'base64');
  if (base64Buf.length === KEY_BYTES) {
    return base64Buf;
  }

  throw new Error(
    'Invalid TOKEN_ENCRYPTION_KEY: expected 32 bytes encoded as base64 or 64 hexadecimal characters.',
  );
}

export function isTokenEncryptionConfigured(): boolean {
  try {
    return parseEncryptionKey() !== null;
  } catch {
    return false;
  }
}

/**
 * Encrypts sensitive strings (e.g., GitHub OAuth access tokens) with AES-256-GCM.
 * Format: v1:<ivHex>:<authTagHex>:<ciphertextHex>
 */
export function encryptSecret(plaintext: string, key: Buffer): string {
  if (key.length !== KEY_BYTES) {
    throw new Error('Encryption key must be exactly 32 bytes.');
  }
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${CIPHER_VERSION}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts an AES-256-GCM payload produced by encryptSecret.
 * Throws if version, format, key, or authentication tag is invalid.
 */
export function decryptSecret(payload: string, key: Buffer): string {
  if (key.length !== KEY_BYTES) {
    throw new Error('Decryption key must be exactly 32 bytes.');
  }
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== CIPHER_VERSION) {
    throw new Error('Unsupported or malformed encrypted payload format.');
  }
  const [, ivHex, authTagHex, cipherHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const ciphertext = Buffer.from(cipherHex, 'hex');

  if (iv.length !== IV_BYTES || authTag.length !== 16) {
    throw new Error('Invalid IV or authentication tag length.');
  }

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Computes a deterministic SHA-256 hash of a session cookie ID so raw session IDs
 * are never stored in PostgreSQL.
 */
export function hashSessionToken(sessionId: string): string {
  return crypto.createHash('sha256').update(sessionId, 'utf8').digest('hex');
}
