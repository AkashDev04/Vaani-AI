import { Router } from 'express';
import { Types } from 'mongoose';
import { Conversation } from '../models/Conversation';
import { Task } from '../models/Task';
import { Decision } from '../models/Decision';
import { asyncHandler } from '../utils/errors';

export const analyticsRouter = Router();

analyticsRouter.get('/overview', asyncHandler(async (req, res) => {
  const userId = new Types.ObjectId(req.userId);
  const now = new Date();
  const [totals, byStatus, taskCounts, overdue, recent, decisions] = await Promise.all([
    Conversation.aggregate([{ $match: { userId } }, { $group: { _id: null, count: { $sum: 1 }, durationSec: { $sum: '$durationSec' } } }]),
    Conversation.aggregate([{ $match: { userId } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Task.aggregate([{ $match: { userId } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Task.countDocuments({ userId, status: { $ne: 'completed' }, dueDate: { $lt: now } }),
    Conversation.find({ userId }).sort({ date: -1 }).limit(5).select('title category date durationSec status speakers'),
    Decision.find({ userId }).sort({ createdAt: -1 }).limit(5).select('text state conversationId createdAt'),
  ]);
  const count = (rows: { _id: string; n: number }[], k: string) => rows.find((r) => r._id === k)?.n ?? 0;
  res.json({
    totalConversations: totals[0]?.count ?? 0,
    totalDurationSec: totals[0]?.durationSec ?? 0,
    processing: count(byStatus, 'queued') + count(byStatus, 'processing'),
    tasks: { pending: count(taskCounts, 'pending'), inProgress: count(taskCounts, 'in_progress'), completed: count(taskCounts, 'completed'), overdue },
    recentConversations: recent.map((c) => ({ id: String(c._id), title: c.title, category: c.category, date: c.date, durationSec: c.durationSec, status: c.status, speakers: c.speakers })),
    recentDecisions: decisions.map((d) => ({ id: String(d._id), text: d.text, state: d.state, conversationId: String(d.conversationId) })),
  });
}));
