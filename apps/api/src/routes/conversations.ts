import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { Conversation, CATEGORIES, STATUSES } from '../models/Conversation';
import { ApiError, asyncHandler } from '../utils/errors';
import { escapeRegex } from '../utils/security';
import { deleteConversation } from '../services/deletion';
import { Job } from '../models/Job';
import { Segment } from '../models/Segment';
import { storage } from '../storage/local';
import { config } from '../config';
import { ALLOWED_EXTENSIONS, LANGUAGES, sniffAudio } from '../utils/audio';

export const conversationsRouter = Router();

const createSchema = z.object({
  title: z.string().trim().min(1).max(160),
  category: z.enum(CATEGORIES).default('other'),
  description: z.string().trim().max(2000).optional(),
  date: z.coerce.date().optional(),
});
const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(CATEGORIES).optional(),
  status: z.enum(STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const view = (c: any) => ({
  id: String(c._id), title: c.title, category: c.category, description: c.description, date: c.date,
  languages: c.languages, durationSec: c.durationSec, status: c.status, speakers: c.speakers,
  notesStale: c.notesStale, createdAt: c.createdAt, // audioKey is intentionally never returned
});

function oid(id: string) {
  if (!isValidObjectId(id)) throw new ApiError(404, 'Conversation not found', 'not_found');
  return id;
}

conversationsRouter.post('/', asyncHandler(async (req, res) => {
  const c = await Conversation.create({ ...createSchema.parse(req.body), userId: req.userId });
  res.status(201).json({ conversation: view(c) });
}));

conversationsRouter.get('/', asyncHandler(async (req, res) => {
  const { q, category, status, page, limit } = listSchema.parse(req.query);
  const filter: Record<string, unknown> = { userId: req.userId };
  if (q) filter.title = { $regex: escapeRegex(q), $options: 'i' };
  if (category) filter.category = category;
  if (status) filter.status = status;
  const [items, total] = await Promise.all([
    Conversation.find(filter).sort({ date: -1 }).skip((page - 1) * limit).limit(limit),
    Conversation.countDocuments(filter),
  ]);
  res.json({ items: items.map(view), total, page, limit });
}));

conversationsRouter.get('/:id', asyncHandler(async (req, res) => {
  const c = await Conversation.findOne({ _id: oid(req.params.id), userId: req.userId });
  if (!c) throw new ApiError(404, 'Conversation not found', 'not_found');
  res.json({ conversation: view(c) });
}));

conversationsRouter.patch('/:id', asyncHandler(async (req, res) => {
  const patch = createSchema.partial().parse(req.body);
  const c = await Conversation.findOneAndUpdate({ _id: oid(req.params.id), userId: req.userId }, { $set: patch }, { new: true });
  if (!c) throw new ApiError(404, 'Conversation not found', 'not_found');
  res.json({ conversation: view(c) });
}));

// Permanent: removes audio (overwritten, then unlinked) and all derived data.
conversationsRouter.delete('/:id', asyncHandler(async (req, res) => {
  const ok = await deleteConversation(req.userId!, oid(req.params.id));
  if (!ok) throw new ApiError(404, 'Conversation not found', 'not_found');
  res.status(204).end();
}));

// ---- Audio upload and processing status (phase 2) ----
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: config.MAX_AUDIO_MB * 1024 * 1024, files: 1 } });
const uploadLimit = rateLimit({ windowMs: 3600_000, limit: 30, skip: () => config.NODE_ENV === 'test' });

/** Loads an owned conversation before the (large) body is accepted. */
async function loadOwned(req: Request, res: Response, next: NextFunction) {
  try {
    const c = await Conversation.findOne({ _id: oid(req.params.id), userId: req.userId });
    if (!c) throw new ApiError(404, 'Conversation not found', 'not_found');
    res.locals.convo = c;
    next();
  } catch (e) { next(e); }
}

async function enqueue(userId: string, conversationId: string, language: string) {
  try {
    await Job.create({ userId, conversationId, type: 'transcribe', params: { language } });
  } catch (e: any) {
    if (e?.code === 11000) throw new ApiError(409, 'This conversation is already being processed', 'already_processing');
    throw e;
  }
}

conversationsRouter.post('/:id/audio', uploadLimit, loadOwned, upload.single('audio'), asyncHandler(async (req, res) => {
  const file = req.file;
  if (!file) throw new ApiError(400, 'Attach an audio file in the "audio" field', 'no_file');
  try {
    const convo = res.locals.convo;
    if (!['draft', 'failed'].includes(convo.status)) throw new ApiError(409, 'This conversation already has audio', 'already_uploaded');
    const ext = path.extname(file.originalname).slice(1).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) throw new ApiError(400, `Unsupported file type. Use ${ALLOWED_EXTENSIONS.join(', ')}`, 'bad_type');
    const fh = await fs.open(file.path, 'r');
    const head = Buffer.alloc(16);
    await fh.read(head, 0, 16, 0).finally(() => fh.close());
    const kind = sniffAudio(head);
    if (!kind) throw new ApiError(400, 'That file does not look like audio', 'bad_content');
    const { language } = z.object({ language: z.enum(LANGUAGES).default('auto') }).parse(req.body);

    const key = `${req.userId}/${convo._id}.${kind}`;
    if (convo.audioKey && convo.audioKey !== key) await storage.secureDelete(convo.audioKey);
    await storage.putFile(key, file.path);
    await enqueue(req.userId!, String(convo._id), language);
    await Conversation.updateOne({ _id: convo._id, userId: req.userId }, { $set: { audioKey: key, status: 'queued' } });
    res.status(202).json({ status: 'queued' });
  } finally {
    await fs.unlink(file.path).catch(() => undefined);
  }
}));

conversationsRouter.get('/:id/status', loadOwned, asyncHandler(async (req, res) => {
  const convo = res.locals.convo;
  const job = await Job.findOne({ conversationId: convo._id, userId: req.userId, type: 'transcribe' }).sort({ createdAt: -1 });
  res.json({
    status: convo.status,
    job: job && { status: job.status, attempts: job.attempts, maxAttempts: job.maxAttempts, progress: job.progress, error: job.error },
  });
}));

conversationsRouter.post('/:id/retry', loadOwned, asyncHandler(async (req, res) => {
  const convo = res.locals.convo;
  if (convo.status !== 'failed' || !convo.audioKey) throw new ApiError(409, 'Only failed conversations with audio can be retried', 'not_retryable');
  const last = await Job.findOne({ conversationId: convo._id, userId: req.userId, type: 'transcribe' }).sort({ createdAt: -1 });
  await enqueue(req.userId!, String(convo._id), (last?.params as any)?.language ?? 'auto');
  await Conversation.updateOne({ _id: convo._id, userId: req.userId }, { $set: { status: 'queued' } });
  res.status(202).json({ status: 'queued' });
}));

conversationsRouter.get('/:id/segments', loadOwned, asyncHandler(async (req, res) => {
  const rows = await Segment.find({ conversationId: res.locals.convo._id, userId: req.userId }).sort({ idx: 1 });
  res.json({
    items: rows.map((s) => ({
      id: String(s._id), idx: s.idx, startSec: s.startSec, endSec: s.endSec, speakerId: s.speakerId,
      language: s.language, text: s.editedText ?? s.text, edited: Boolean(s.editedText), confidence: s.confidence,
    })),
  });
}));
