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
import { escapeRegex, signAudioToken } from '../utils/security';
import { deleteConversation, markNotesStale } from '../services/deletion';
import { computeSpeakerAnalytics } from '../services/analytics';
import { Job } from '../models/Job';
import { Segment } from '../models/Segment';
import { Note } from '../models/Note';
import { Task } from '../models/Task';
import { Decision } from '../models/Decision';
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
  notesStale: c.notesStale, notesStatus: c.notesStatus ?? 'none', diarizationStatus: c.diarizationStatus, diarizationError: c.diarizationError, createdAt: c.createdAt, // audioKey is intentionally never returned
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

async function enqueue(userId: string, conversationId: string, language: string, expectedSpeakers?: number) {
  try {
    await Job.create({ userId, conversationId, type: 'transcribe', params: { language, ...(expectedSpeakers ? { expectedSpeakers } : {}) } });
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
    const { language, expectedSpeakers } = z.object({ language: z.enum(LANGUAGES).default('auto'), expectedSpeakers: z.coerce.number().int().min(1).max(10).optional() }).parse(req.body);

    const key = `${req.userId}/${convo._id}.${kind}`;
    if (convo.audioKey && convo.audioKey !== key) await storage.secureDelete(convo.audioKey);
    await storage.putFile(key, file.path);
    await enqueue(req.userId!, String(convo._id), language, expectedSpeakers);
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
    notes: { status: convo.notesStatus ?? 'none', error: convo.notesError },
    job: job && { status: job.status, attempts: job.attempts, maxAttempts: job.maxAttempts, progress: job.progress, stage: job.stage, error: job.error },
  });
}));

conversationsRouter.post('/:id/retry', loadOwned, asyncHandler(async (req, res) => {
  const convo = res.locals.convo;
  if (convo.status !== 'failed' || !convo.audioKey) throw new ApiError(409, 'Only failed conversations with audio can be retried', 'not_retryable');
  const last = await Job.findOne({ conversationId: convo._id, userId: req.userId, type: 'transcribe' }).sort({ createdAt: -1 });
  await enqueue(req.userId!, String(convo._id), (last?.params as any)?.language ?? 'auto', (last?.params as any)?.expectedSpeakers);
  await Conversation.updateOne({ _id: convo._id, userId: req.userId }, { $set: { status: 'queued' } });
  res.status(202).json({ status: 'queued' });
}));

conversationsRouter.get('/:id/segments', loadOwned, asyncHandler(async (req, res) => {
  const ids = typeof req.query.ids === 'string' ? req.query.ids.split(',').filter(isValidObjectId).slice(0, 50) : null;
  const rows = await Segment.find({ conversationId: res.locals.convo._id, userId: req.userId, ...(ids ? { _id: { $in: ids } } : {}) }).sort({ idx: 1 });
  res.json({
    items: rows.map((s) => ({
      id: String(s._id), idx: s.idx, startSec: s.startSec, endSec: s.endSec, speakerId: s.speakerId,
      language: s.language, text: s.editedText ?? s.text, originalText: s.text, edited: Boolean(s.editedText), confidence: s.confidence,
    })),
  });
}));

// ---- Speakers, corrections, analytics, playback (phase 3) ----
const speakerIds = (c: any): string[] => (c.speakers ?? []).map((s: any) => s.speakerId);

/** Keeps the per-speaker totals on the conversation (used by dashboard strips) in step with corrections. */
async function syncSpeakerStats(userId: string, convo: any) {
  const segs = await Segment.find({ conversationId: convo._id, userId }).select('startSec endSec speakerId');
  const a = computeSpeakerAnalytics(segs as any, convo.speakers, convo.durationSec ?? 0);
  const by = new Map(a.speakers.map((s) => [s.speakerId, s]));
  const speakers = convo.speakers.map((s: any) => ({
    speakerId: s.speakerId, label: s.label, customName: s.customName,
    speakingSec: by.get(s.speakerId)?.speakingSec ?? 0, segmentCount: by.get(s.speakerId)?.segmentCount ?? 0,
  }));
  await Conversation.updateOne({ _id: convo._id, userId }, { $set: { speakers } });
}

conversationsRouter.get('/:id/analytics', loadOwned, asyncHandler(async (req, res) => {
  const convo = res.locals.convo;
  const segs = await Segment.find({ conversationId: convo._id, userId: req.userId }).select('startSec endSec speakerId');
  res.json({ durationSec: convo.durationSec ?? 0, ...computeSpeakerAnalytics(segs as any, convo.speakers ?? [], convo.durationSec ?? 0) });
}));

conversationsRouter.post('/:id/audio-url', loadOwned, asyncHandler(async (req, res) => {
  const convo = res.locals.convo;
  if (!convo.audioKey) throw new ApiError(404, 'This conversation has no audio', 'no_audio');
  res.json({ url: `/api/audio/${signAudioToken(req.userId!, String(convo._id))}`, expiresInSec: 900 });
}));

conversationsRouter.post('/:id/speakers', loadOwned, asyncHandler(async (req, res) => {
  const convo = res.locals.convo;
  const ids = new Set(speakerIds(convo));
  let n = ids.size;
  while (ids.has(`SPEAKER_${String(n).padStart(2, '0')}`)) n += 1;
  const speaker = { speakerId: `SPEAKER_${String(n).padStart(2, '0')}`, label: `Speaker ${ids.size + 1}`, speakingSec: 0, segmentCount: 0 };
  await Conversation.updateOne({ _id: convo._id, userId: req.userId }, { $push: { speakers: speaker } });
  res.status(201).json({ speaker });
}));

conversationsRouter.patch('/:id/speakers/:speakerId', loadOwned, asyncHandler(async (req, res) => {
  const { customName } = z.object({ customName: z.string().trim().min(1).max(60).nullable() }).parse(req.body);
  const convo = res.locals.convo;
  if (!speakerIds(convo).includes(req.params.speakerId)) throw new ApiError(404, 'Speaker not found', 'not_found');
  await Conversation.updateOne(
    { _id: convo._id, userId: req.userId, 'speakers.speakerId': req.params.speakerId },
    customName === null ? { $unset: { 'speakers.$.customName': '' } } : { $set: { 'speakers.$.customName': customName } },
  );
  await markNotesStale(req.userId!, String(convo._id));
  res.json({ speakerId: req.params.speakerId, customName });
}));

conversationsRouter.patch('/:id/segments/:segmentId', loadOwned, asyncHandler(async (req, res) => {
  const body = z.object({
    text: z.string().trim().min(1).max(5000).nullable().optional(), // null restores the original transcript text
    speakerId: z.string().max(40).nullable().optional(),             // null marks the segment unassigned
  }).refine((b) => b.text !== undefined || b.speakerId !== undefined, 'Nothing to change').parse(req.body);
  const convo = res.locals.convo;
  if (!isValidObjectId(req.params.segmentId)) throw new ApiError(404, 'Segment not found', 'not_found');
  if (body.speakerId && !speakerIds(convo).includes(body.speakerId)) throw new ApiError(400, 'Unknown speaker for this conversation', 'bad_speaker');

  const where = { _id: req.params.segmentId, conversationId: convo._id, userId: req.userId };
  const seg = await Segment.findOne(where);
  if (!seg) throw new ApiError(404, 'Segment not found', 'not_found');
  const $set: Record<string, unknown> = {}, $unset: Record<string, ''> = {};
  if (body.text !== undefined) { if (body.text === null || body.text === seg.text) $unset.editedText = ''; else $set.editedText = body.text; }
  if (body.speakerId !== undefined) { if (body.speakerId === null) $unset.speakerId = ''; else $set.speakerId = body.speakerId; }
  const updated = await Segment.findOneAndUpdate(where, { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) }, { new: true });
  if (body.speakerId !== undefined) await syncSpeakerStats(req.userId!, convo);
  await markNotesStale(req.userId!, String(convo._id));
  res.json({ segment: { id: String(updated!._id), text: updated!.editedText ?? updated!.text, originalText: updated!.text, edited: Boolean(updated!.editedText), speakerId: updated!.speakerId } });
}));

// Re-run transcription + speaker detection when the first run skipped or failed diarization.
// Refused if the user has made corrections, because the rerun would replace them.
conversationsRouter.post('/:id/reprocess', loadOwned, asyncHandler(async (req, res) => {
  const convo = res.locals.convo;
  if (convo.status !== 'ready' || !['failed', 'skipped'].includes(convo.diarizationStatus)) throw new ApiError(409, 'Nothing to re-run for this conversation', 'not_reprocessable');
  const hasEdits = await Segment.exists({ conversationId: convo._id, userId: req.userId, editedText: { $exists: true } });
  if (hasEdits || (convo.speakers ?? []).some((s: any) => s.customName)) throw new ApiError(409, 'Re-running would replace your corrections. Delete and re-upload instead', 'has_corrections');
  const last = await Job.findOne({ conversationId: convo._id, userId: req.userId, type: 'transcribe' }).sort({ createdAt: -1 });
  await enqueue(req.userId!, String(convo._id), (last?.params as any)?.language ?? 'auto', (last?.params as any)?.expectedSpeakers);
  await Conversation.updateOne({ _id: convo._id, userId: req.userId }, { $set: { status: 'queued', diarizationStatus: 'pending' }, $unset: { diarizationError: '' } });
  res.status(202).json({ status: 'queued' });
}));

// ---- AI notes (phase 4) ----
const ids = (a: any[] | undefined) => (a ?? []).map(String);
const claim = (c: any) => ({ text: c.text, speaker: c.speaker, evidence: ids(c.evidenceSegmentIds) });

export const taskView = (t: any) => ({
  id: String(t._id), conversationId: String(t.conversationId), title: t.title, description: t.description, assignee: t.assignee,
  priority: t.priority, dueDate: t.dueDate, dueText: t.dueText, status: t.status, evidenceQuote: t.evidenceQuote,
  evidence: ids(t.evidenceSegmentIds), createdBy: t.createdBy,
});
export const decisionView = (d: any) => ({
  id: String(d._id), conversationId: String(d.conversationId), text: d.text, context: d.context, proposedBy: d.proposedBy,
  state: d.state, evidenceQuote: d.evidenceQuote, evidence: ids(d.evidenceSegmentIds),
});

conversationsRouter.get('/:id/notes', loadOwned, asyncHandler(async (req, res) => {
  const convo = res.locals.convo;
  const where = { conversationId: convo._id, userId: req.userId };
  const [note, tasks, decisions] = await Promise.all([Note.findOne(where), Task.find(where).sort({ createdAt: 1 }), Decision.find(where).sort({ createdAt: 1 })]);
  res.json({
    notesStatus: convo.notesStatus ?? 'none', notesError: convo.notesError, notesStale: Boolean(convo.notesStale),
    note: note && {
      summary: { text: note.summary, evidence: ids(note.summaryEvidenceSegmentIds) },
      topics: note.topics.map(claim), takeaways: note.takeaways.map(claim), questions: note.questions.map(claim),
      followUps: note.followUps.map(claim), quotes: note.quotes.map(claim),
      generatedAt: note.generatedAt, model: note.model, notesLanguage: note.notesLanguage, droppedItems: note.droppedItems ?? 0,
    },
    tasks: tasks.map(taskView), decisions: decisions.map(decisionView),
  });
}));

// Queues note generation. This is an explicit user action because transcript text is sent to the Gemini API.
conversationsRouter.post('/:id/notes/generate', loadOwned, asyncHandler(async (req, res) => {
  const { notesLanguage } = z.object({ notesLanguage: z.enum(['en', 'original']).default('en') }).parse(req.body ?? {});
  const convo = res.locals.convo;
  if (convo.status !== 'ready') throw new ApiError(409, 'The transcript must finish first', 'not_ready');
  if (['queued', 'processing'].includes(convo.notesStatus)) throw new ApiError(409, 'Notes are already being generated', 'already_processing');
  try {
    await Job.create({ userId: req.userId, conversationId: convo._id, type: 'generate_notes', params: { notesLanguage } });
  } catch (e: any) {
    if (e?.code === 11000) throw new ApiError(409, 'Notes are already being generated', 'already_processing');
    throw e;
  }
  await Conversation.updateOne({ _id: convo._id, userId: req.userId }, { $set: { notesStatus: 'queued' }, $unset: { notesError: '' } });
  res.status(202).json({ notesStatus: 'queued' });
}));
