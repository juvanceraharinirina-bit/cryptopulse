import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getOrCreateUser } from '../db/users.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export async function verifyFirebaseBearerToken(
  token: string | undefined
): Promise<DecodedIdToken | null> {
  if (!token || token.length > 4096 || token.split('.').length !== 3) return null;
  try {
    return await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token || token.length > 4096 || token.split('.').length !== 3) {
    res.status(401).json({ error: 'Unauthorized: Missing or malformed token' });
    return;
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    await getOrCreateUser({
      uid: decodedToken.uid,
      email: decodedToken.email || `${decodedToken.uid}@users.cryptopulse.app`,
      displayName: decodedToken.name,
      photoURL: decodedToken.picture,
    });
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token or syncing user:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};
