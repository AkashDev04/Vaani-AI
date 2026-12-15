import { isValidObjectId } from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { Conversation } from '../models/Conversation';
import { Decision } from '../models/Decision';
import { Task } from '../models/Task';
import { ApiError, asyncHandler } from '../utils/errors';
import { decisionView, taskView } from './conversations';

const titles = async (userId: string, convoIds: unknown[]) => {
  const rows = await Conversation.find({ userId, _id: { $in: [...new Set(convoIds.map(String))] } }).select('title');
  return new Map(rows.map((c) => [String(c._id), c.title]));
};

export const tasksRouter = Router();
export const decisionsRouter = Router();

tasksRouter.get('/', asyncHandler(async (req, res) => {
  const q = z.object({ status: z.enum(['pending', 'in_progress', 'completed']).optional(), conversationId: z.string().optional() }).parse(req.query);
  const filter: Record<string, unknown> = { userId: req.userId };
  if (q.status) filter.status = q.status;
  if (q.conversationId) { if (!isValidObjectId(q.conversationId)) return res.json({ items: [] }); filter.conversationId = q.conversationId; }
  const rows = await Task.find(filter).sort({ createdAt: -1 }).limit(500);
  const t = await titles(req.userId!, rows.map((r) => r.conversationId));
  res.json({ items: rows.map((r) => ({ ...taskView(r), conversationTitle: t.get(String(r.conversationId)) })) });
}));

// Any manual change marks the task as user-edited so regenerating notes never overwrites it.
tasksRouter.patch('/:id', asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) throw new ApiError(404, 'Task not found', 'not_found');
  const b = z.object({
    status: z.enum(['pending', 'in_progress', 'completed']).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    assignee: z.string().trim().max(80).nullable().optional(),
    priority: z.enum(['low', 'medium', 'high']).optional(),
    dueDate: z.coerce.date().nullable().optional(),
  }).refine((x) => Object.keys(x).length > 0, 'Nothing to change').parse(req.body);
  const $set: Record<string, unknown> = { userEdited: true };
  const $unset: Record<string, ''> = {};
  for (const [k, v] of Object.entries(b)) (v === null ? ($unset[k] = '') : ($set[k] = v));
  const t = await Task.findOneAndUpdate({ _id: req.params.id, userId: req.userId }, { $set, ...(Object.keys($unset).length ? { $unset } : {}) }, { new: true });
  if (!t) throw new ApiError(404, 'Task not found', 'not_found');
  res.json({ task: taskView(t) });
}));

decisionsRouter.get('/', asyncHandler(async (req, res) => {
  const rows = await Decision.find({ userId: req.userId }).sort({ createdAt: -1 }).limit(500);
  const t = await titles(req.userId!, rows.map((r) => r.conversationId));
  res.json({ items: rows.map((r) => ({ ...decisionView(r), conversationTitle: t.get(String(r.conversationId)) })) });
}));
