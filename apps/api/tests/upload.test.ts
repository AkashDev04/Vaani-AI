import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state } = vi.hoisted(() => ({
  state: { convo: null as any, jobError: null as any, jobs: [] as any[], puts: [] as string[], updates: [] as any[] },
}));
vi.mock('../src/models/Conversation', () => ({
  CATEGORIES: ['other'], STATUSES: ['draft'],
  Conversation: {
    findOne: async () => state.convo,
    updateOne: async (_f: any, u: any) => { state.updates.push(u); },
  },
}));
vi.mock('../src/models/Job', () => ({
  Job: {
    create: async (d: any) => { if (state.jobError) throw state.jobError; state.jobs.push(d); },
    findOne: () => ({ sort: async () => state.jobs.at(-1) ?? null }),
  },
}));
vi.mock('../src/models/Segment', () => ({ Segment: {} }));
vi.mock('../src/storage/local', () => ({
  storage: { putFile: async (k: string) => { state.puts.push(k); }, secureDelete: async () => undefined },
}));

import { createApp } from '../src/app';
import { signAccessToken } from '../src/utils/security';

const app = createApp();
const uid = '507f1f77bcf86cd799439011';
const auth = { Authorization: `Bearer ${signAccessToken(uid)}` };
const wav = Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVE'), Buffer.alloc(2000)]);
const send = (buf: Buffer, name: string, fields: Record<string, string> = {}) => {
  let r = request(app).post('/api/conversations/507f1f77bcf86cd799439012/audio').set(auth);
  for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
  return r.attach('audio', buf, name);
};

beforeEach(() => {
  state.convo = { _id: '507f1f77bcf86cd799439012', status: 'draft', audioKey: undefined };
  Object.assign(state, { jobError: null, jobs: [], puts: [], updates: [] });
});

describe('POST /conversations/:id/audio', () => {
  it('accepts valid audio, stores it, queues one job with the language hint', async () => {
    const r = await send(wav, 'talk.wav', { language: 'mr' });
    expect(r.status).toBe(202);
    expect(state.puts).toEqual([`${uid}/507f1f77bcf86cd799439012.wav`]);
    expect(state.jobs[0]).toMatchObject({ type: 'transcribe', params: { language: 'mr' } });
    expect(state.updates[0].$set.status).toBe('queued');
  });
  it('rejects a renamed non-audio file', async () => {
    const r = await send(Buffer.from('<html>' + 'x'.repeat(100)), 'evil.wav');
    expect(r.status).toBe(400);
    expect(state.puts).toHaveLength(0);
  });
  it('rejects unsupported extensions and bad language hints', async () => {
    expect((await send(wav, 'talk.exe')).status).toBe(400);
    expect((await send(wav, 'talk.wav', { language: 'fr' })).status).toBe(400);
  });
  it('rejects files over the size limit', async () => {
    expect((await send(Buffer.concat([wav, Buffer.alloc(2 * 1024 * 1024)]), 'big.wav')).status).toBe(413);
  });
  it('404s for conversations the user does not own', async () => {
    state.convo = null;
    expect((await send(wav, 'a.wav')).status).toBe(404);
  });
  it('refuses a second upload and maps duplicate-job errors to 409', async () => {
    state.convo.status = 'ready';
    expect((await send(wav, 'a.wav')).status).toBe(409);
    state.convo.status = 'draft';
    state.jobError = { code: 11000 };
    expect((await send(wav, 'a.wav')).status).toBe(409);
  });
});

describe('retry', () => {
  it('only retries failed conversations that have audio', async () => {
    const url = '/api/conversations/507f1f77bcf86cd799439012/retry';
    expect((await request(app).post(url).set(auth)).status).toBe(409);
    state.convo = { ...state.convo, status: 'failed', audioKey: 'k.wav' };
    expect((await request(app).post(url).set(auth)).status).toBe(202);
    expect(state.jobs).toHaveLength(1);
  });
});
