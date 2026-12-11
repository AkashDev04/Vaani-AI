import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/errors';
import { verifyAccessToken } from '../utils/security';

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  const token = h?.startsWith('Bearer ') ? h.slice(7) : null;
  const userId = token ? verifyAccessToken(token) : null;
  if (!userId) return next(new ApiError(401, 'Sign in to continue', 'unauthorized'));
  req.userId = userId;
  next();
}
