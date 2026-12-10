import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User';
import { requireAuth } from '../middleware/auth';
import { ApiError, asyncHandler } from '../utils/errors';
import { hashPassword, signAccessToken, signRefreshToken, verifyPassword, verifyRefreshToken } from '../utils/security';
import { deleteAccount } from '../services/deletion';
import { config } from '../config';

const COOKIE = 'vaani_refresh';
const cookieOpts = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: config.NODE_ENV === 'production',
  path: '/api/auth',
  maxAge: 7 * 24 * 3600 * 1000,
};

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8, 'Use at least 8 characters').max(72),
});
const registerSchema = credentials.extend({ name: z.string().trim().min(1).max(80) });

const publicUser = (u: any) => ({ id: String(u._id), email: u.email, name: u.name });

export const authRouter = Router();

authRouter.post('/register', asyncHandler(async (req, res) => {
  const body = registerSchema.parse(req.body);
  if (await User.findOne({ email: body.email })) throw new ApiError(409, 'An account with this email already exists', 'email_taken');
  const user = await User.create({ email: body.email, name: body.name, passwordHash: await hashPassword(body.password) });
  const id = String(user._id);
  res.cookie(COOKIE, signRefreshToken(id), cookieOpts);
  res.status(201).json({ user: publicUser(user), accessToken: signAccessToken(id) });
}));

authRouter.post('/login', asyncHandler(async (req, res) => {
  const body = credentials.parse(req.body);
  const user = await User.findOne({ email: body.email });
  if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
    throw new ApiError(401, 'Incorrect email or password', 'invalid_credentials');
  }
  const id = String(user._id);
  res.cookie(COOKIE, signRefreshToken(id), cookieOpts);
  res.json({ user: publicUser(user), accessToken: signAccessToken(id) });
}));

authRouter.post('/refresh', asyncHandler(async (req, res) => {
  const userId = req.cookies?.[COOKIE] ? verifyRefreshToken(req.cookies[COOKIE]) : null;
  const user = userId ? await User.findById(userId) : null;
  if (!user) throw new ApiError(401, 'Session expired. Sign in again', 'unauthorized');
  const id = String(user._id);
  res.cookie(COOKIE, signRefreshToken(id), cookieOpts);
  res.json({ user: publicUser(user), accessToken: signAccessToken(id) });
}));

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE, { path: cookieOpts.path });
  res.status(204).end();
});

authRouter.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) throw new ApiError(401, 'Sign in to continue', 'unauthorized');
  res.json({ user: publicUser(user) });
}));

// Permanent account deletion: audio, transcripts, notes, tasks, decisions, jobs, then the user.
authRouter.delete('/me', requireAuth, asyncHandler(async (req, res) => {
  const { password } = z.object({ password: z.string().min(1) }).parse(req.body);
  const user = await User.findById(req.userId);
  if (!user || !(await verifyPassword(password, user.passwordHash))) throw new ApiError(403, 'Password is incorrect', 'invalid_credentials');
  await deleteAccount(String(user._id));
  res.clearCookie(COOKIE, { path: cookieOpts.path });
  res.status(204).end();
}));
