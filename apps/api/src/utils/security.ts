import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config';

export const hashPassword = (pw: string) => bcrypt.hash(pw, config.BCRYPT_COST);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

export const signAccessToken = (userId: string) =>
  jwt.sign({ sub: userId }, config.JWT_ACCESS_SECRET, { expiresIn: '15m' });
export const signRefreshToken = (userId: string) =>
  jwt.sign({ sub: userId }, config.JWT_REFRESH_SECRET, { expiresIn: '7d' });

function verify(token: string, secret: string): string | null {
  try {
    const p = jwt.verify(token, secret);
    return typeof p === 'object' && typeof p.sub === 'string' ? p.sub : null;
  } catch { return null; }
}
export const verifyAccessToken = (t: string) => verify(t, config.JWT_ACCESS_SECRET);
export const verifyRefreshToken = (t: string) => verify(t, config.JWT_REFRESH_SECRET);

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
