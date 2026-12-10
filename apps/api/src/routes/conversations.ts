import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { Conversation, CATEGORIES, STATUSES } from '../models/Conversation';
import { ApiError, asyncHandler } from '../utils/errors';
import { escapeRegex } from '../utils/security';
import { deleteConversation } from '../services/deletion';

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
