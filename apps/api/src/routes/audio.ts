import path from 'node:path';
import { Router } from 'express';
import { Conversation } from '../models/Conversation';
import { storage } from '../storage/local';
import { ApiError, asyncHandler } from '../utils/errors';
import { parseRange } from '../utils/range';
import { verifyAudioToken } from '../utils/security';

const MIME: Record<string, string> = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', webm: 'audio/webm', ogg: 'audio/ogg', flac: 'audio/flac' };

export const audioRouter = Router();

// Mounted without requireAuth: access is granted by the signed, expiring, conversation-bound token in the URL.
audioRouter.get('/:token', asyncHandler(async (req, res) => {
  const t = verifyAudioToken(req.params.token);
  if (!t) throw new ApiError(401, 'This audio link has expired. Reload the page', 'link_expired');
  const convo = await Conversation.findOne({ _id: t.conversationId, userId: t.userId });
  const st = convo?.audioKey ? await storage.stat(convo.audioKey) : null;
  if (!convo?.audioKey || !st) throw new ApiError(404, 'Audio not found', 'not_found');

  const range = parseRange(req.headers.range, st.size);
  res.setHeader('Content-Type', MIME[path.extname(convo.audioKey).slice(1)] ?? 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, no-store');
  if (range === 'invalid') { res.status(416).setHeader('Content-Range', `bytes */${st.size}`).end(); return; }
  if (range) {
    res.status(206).setHeader('Content-Range', `bytes ${range.start}-${range.end}/${st.size}`);
    res.setHeader('Content-Length', range.end - range.start + 1);
  } else res.setHeader('Content-Length', st.size);
  const stream = storage.createReadStream(convo.audioKey, range ?? undefined);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}));
