import { adminAuth } from '../lib/firebase-admin.ts';
import { createAuthMiddleware, type AuthenticatedRequest } from '../server/security.ts';

export type AuthRequest = AuthenticatedRequest;

export const requireAuth = createAuthMiddleware((token) => adminAuth.verifyIdToken(token));
