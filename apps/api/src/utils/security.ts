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

// Short-lived, conversation-bound link token for <audio> (which cannot send an Authorization header).
// Signed with a derived secret so it can never be used as an access token, nor the reverse.
const audioSecret = () => `${config.JWT_ACCESS_SECRET}:audio`;
export const signAudioToken = (userId: string, conversationId: string) =>
  jwt.sign({ sub: userId, cid: conversationId }, audioSecret(), { expiresIn: '15m' });
export function verifyAudioToken(token: string): { userId: string; conversationId: string } | null {
  try {
    const p = jwt.verify(token, audioSecret());
    return typeof p === 'object' && typeof p.sub === 'string' && typeof p.cid === 'string' ? { userId: p.sub, conversationId: p.cid } : null;
  } catch { return null; }
}
