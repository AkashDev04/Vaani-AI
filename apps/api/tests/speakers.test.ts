import { Readable } from 'node:stream';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { st } = vi.hoisted(() => ({
  st: { convo: null as any, seg: null as any, segs: [] as any[], convoUpdates: [] as any[], segUpdates: [] as any[], hasEdits: false, jobs: [] as any[], owner: '507f1f77bcf86cd799439011' },
}));
const AUDIO = Buffer.from('0123456789');
vi.mock('../src/models/Conversation', () => ({
  CATEGORIES: ['other'], STATUSES: ['draft'],
  Conversation: {
    findOne: async (q: any) => (st.convo && (!q.userId || q.userId === st.owner) ? st.convo : null),
    updateOne: async (f: any, u: any) => { st.convoUpdates.push({ f, u }); },
  },
}));
vi.mock('../src/models/Segment', () => ({
  Segment: {
    find: () => ({ sort: async () => st.segs, select: async () => st.segs }),
    findOne: async () => st.seg,
    findOneAndUpdate: async (_w: any, u: any) => { st.segUpdates.push(u); return { ...st.seg, ...(u.$set ?? {}), editedText: u.$set?.editedText, speakerId: u.$set?.speakerId ?? (u.$unset?.speakerId === '' ? undefined : st.seg.speakerId), _id: 's1' }; },
    exists: async () => st.hasEdits,
  },
}));
vi.mock('../src/models/Job', () => ({ Job: { create: async (d: any) => { st.jobs.push(d); }, findOne: () => ({ sort: async () => ({ params: { language: 'mr' } }) }) } }));
vi.mock('../src/storage/local', () => ({
  storage: {
    stat: async () => ({ size: AUDIO.length }),
    createReadStream: (_k: string, r?: { start: number; end: number }) => Readable.from([AUDIO.subarray(r?.start ?? 0, (r?.end ?? AUDIO.length - 1) + 1)]),
    putFile: async () => undefined, secureDelete: async () => undefined,
  },
}));

import { createApp } from '../src/app';
import { signAccessToken, signAudioToken } from '../src/utils/security';

const app = createApp();
const CID = '507f1f77bcf86cd799439012', SID = '507f1f77bcf86cd799439013';
const auth = { Authorization: `Bearer ${signAccessToken(st.owner)}` };
const base = `/api/conversations/${CID}`;

beforeEach(() => {
  st.convo = { _id: CID, status: 'ready', diarizationStatus: 'done', durationSec: 100, audioKey: 'u/c.wav', notesGeneratedAt: new Date(),
    speakers: [{ speakerId: 'A', label: 'Speaker 1' }, { speakerId: 'B', label: 'Speaker 2' }] };
  st.seg = { _id: SID, text: 'original', speakerId: 'A' };
  Object.assign(st, { segs: [{ startSec: 0, endSec: 10, speakerId: 'A' }], convoUpdates: [], segUpdates: [], hasEdits: false, jobs: [] });
});

describe('segment corrections', () => {
  it('stores edited text without touching the original, and marks notes stale', async () => {
    const r = await request(app).patch(`${base}/segments/${SID}`).set(auth).send({ text: '  corrected  ' });
    expect(r.status).toBe(200);
    expect(st.segUpdates[0].$set.editedText).toBe('corrected');
    expect(r.body.segment.originalText).toBe('original');
    expect(st.convoUpdates.some((u) => u.u.$set?.notesStale === true && u.f.notesGeneratedAt)).toBe(true);
  });
  it('restores the original when text is null or equals the original', async () => {
    await request(app).patch(`${base}/segments/${SID}`).set(auth).send({ text: null });
    expect(st.segUpdates[0].$unset.editedText).toBe('');
    await request(app).patch(`${base}/segments/${SID}`).set(auth).send({ text: 'original' });
    expect(st.segUpdates[1].$unset.editedText).toBe('');
  });
  it('reassigns to a known speaker and recomputes stats; rejects unknown speakers', async () => {
    expect((await request(app).patch(`${base}/segments/${SID}`).set(auth).send({ speakerId: 'B' })).status).toBe(200);
    expect(st.convoUpdates.some((u) => u.u.$set?.speakers)).toBe(true);
    expect((await request(app).patch(`${base}/segments/${SID}`).set(auth).send({ speakerId: 'ZZ' })).status).toBe(400);
  });
  it('validates input', async () => {
    expect((await request(app).patch(`${base}/segments/${SID}`).set(auth).send({})).status).toBe(400);
    expect((await request(app).patch(`${base}/segments/${SID}`).set(auth).send({ text: '   ' })).status).toBe(400);
    expect((await request(app).patch(`${base}/segments/nope`).set(auth).send({ text: 'x' })).status).toBe(404);
  });
});

describe('speakers', () => {
  it('renames and clears names', async () => {
    expect((await request(app).patch(`${base}/speakers/A`).set(auth).send({ customName: 'Priya' })).status).toBe(200);
    expect(st.convoUpdates[0].u.$set['speakers.$.customName']).toBe('Priya');
    await request(app).patch(`${base}/speakers/A`).set(auth).send({ customName: null });
    expect(st.convoUpdates[2].u.$unset).toBeDefined();
    expect((await request(app).patch(`${base}/speakers/ZZ`).set(auth).send({ customName: 'x' })).status).toBe(404);
  });
  it('adds a new speaker with a unique id', async () => {
    const r = await request(app).post(`${base}/speakers`).set(auth);
    expect(r.status).toBe(201);
    expect(r.body.speaker).toMatchObject({ speakerId: 'SPEAKER_02', label: 'Speaker 3' });
  });
  it('analytics endpoint returns speaker stats', async () => {
    const r = await request(app).get(`${base}/analytics`).set(auth);
    expect(r.body.speakers[0]).toMatchObject({ speakerId: 'A', speakingSec: 10, percentage: 100 });
    expect(r.body.silenceSec).toBe(90);
  });
});

describe('reprocess', () => {
  it('re-queues when diarization was skipped and there are no corrections', async () => {
    st.convo.diarizationStatus = 'skipped';
    expect((await request(app).post(`${base}/reprocess`).set(auth)).status).toBe(202);
    expect(st.jobs[0].params.language).toBe('mr');
  });
  it('refuses when it would overwrite corrections, or when nothing failed', async () => {
    st.convo.diarizationStatus = 'failed'; st.hasEdits = true;
    expect((await request(app).post(`${base}/reprocess`).set(auth)).status).toBe(409);
    st.convo.diarizationStatus = 'done'; st.hasEdits = false;
    expect((await request(app).post(`${base}/reprocess`).set(auth)).status).toBe(409);
  });
});

describe('audio playback', () => {
  it('issues a signed link that streams full and partial content', async () => {
    const link = await request(app).post(`${base}/audio-url`).set(auth);
    expect(link.status).toBe(200);
    const full = await request(app).get(link.body.url);
    expect(full.status).toBe(200);
    expect(full.headers['accept-ranges']).toBe('bytes');
    const part = await request(app).get(link.body.url).set('Range', 'bytes=2-5');
    expect(part.status).toBe(206);
    expect(part.headers['content-range']).toBe('bytes 2-5/10');
    expect(part.body.toString()).toBe('2345');
    expect((await request(app).get(link.body.url).set('Range', 'bytes=50-')).status).toBe(416);
  });
  it('rejects bad tokens, other users\' tokens and access tokens', async () => {
    expect((await request(app).get('/api/audio/garbage')).status).toBe(401);
    expect((await request(app).get(`/api/audio/${signAccessToken(st.owner)}`)).status).toBe(401);
    expect((await request(app).get(`/api/audio/${signAudioToken('507f1f77bcf86cd799439099', CID)}`)).status).toBe(404);
  });
  it('requires sign-in to request a link', async () => {
    expect((await request(app).post(`${base}/audio-url`)).status).toBe(401);
  });
});
