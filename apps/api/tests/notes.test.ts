import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { st } = vi.hoisted(() => ({
  st: { convo: null as any, jobs: [] as any[], jobErr: null as any, updates: [] as any[], tasks: [] as any[], taskUpdate: null as any, note: null as any, decisions: [] as any[] },
}));
vi.mock('../src/models/Conversation', () => ({
  CATEGORIES: ['other'], STATUSES: ['draft'],
  Conversation: {
    findOne: async () => st.convo,
    find: () => ({ select: async () => [{ _id: 'c1', title: 'Weekly sync' }] }),
    updateOne: async (f: any, u: any) => { st.updates.push({ f, u }); },
  },
}));
vi.mock('../src/models/Job', () => ({ Job: { create: async (d: any) => { if (st.jobErr) throw st.jobErr; st.jobs.push(d); } } }));
vi.mock('../src/models/Segment', () => ({ Segment: {} }));
vi.mock('../src/models/Note', () => ({ Note: { findOne: async () => st.note } }));
vi.mock('../src/models/Task', () => ({
  Task: {
    find: () => ({ sort: () => ({ limit: async () => st.tasks, then: (r: any) => r(st.tasks) }) }),
    findOneAndUpdate: async (_f: any, u: any) => { st.taskUpdate = u; return st.tasks[0] ? { ...st.tasks[0], ...u.$set } : null; },
  },
}));
vi.mock('../src/models/Decision', () => ({ Decision: { find: () => ({ sort: () => ({ limit: async () => st.decisions, then: (r: any) => r(st.decisions) }) }) } }));
vi.mock('../src/storage/local', () => ({ storage: {} }));

import { createApp } from '../src/app';
import { signAccessToken } from '../src/utils/security';

const app = createApp();
const auth = { Authorization: `Bearer ${signAccessToken('507f1f77bcf86cd799439011')}` };
const CID = '507f1f77bcf86cd799439012';
const base = `/api/conversations/${CID}`;

beforeEach(() => {
  st.convo = { _id: CID, status: 'ready', notesStatus: 'none' };
  Object.assign(st, { jobs: [], jobErr: null, updates: [], tasks: [], taskUpdate: null, note: null, decisions: [] });
});

describe('POST /notes/generate', () => {
  it('queues a generate_notes job with the language and marks notes queued', async () => {
    const r = await request(app).post(`${base}/notes/generate`).set(auth).send({ notesLanguage: 'original' });
    expect(r.status).toBe(202);
    expect(st.jobs[0]).toMatchObject({ type: 'generate_notes', params: { notesLanguage: 'original' } });
    expect(st.updates[0].u.$set.notesStatus).toBe('queued');
  });
  it('defaults to English and rejects unknown languages', async () => {
    await request(app).post(`${base}/notes/generate`).set(auth).send({});
    expect(st.jobs[0].params.notesLanguage).toBe('en');
    expect((await request(app).post(`${base}/notes/generate`).set(auth).send({ notesLanguage: 'fr' })).status).toBe(400);
  });
  it('refuses before the transcript is ready and while already running', async () => {
    st.convo.status = 'processing';
    expect((await request(app).post(`${base}/notes/generate`).set(auth).send({})).status).toBe(409);
    st.convo = { _id: CID, status: 'ready', notesStatus: 'processing' };
    expect((await request(app).post(`${base}/notes/generate`).set(auth).send({})).status).toBe(409);
    st.convo.notesStatus = 'failed'; st.jobErr = { code: 11000 };
    expect((await request(app).post(`${base}/notes/generate`).set(auth).send({})).status).toBe(409);
  });
  it('requires sign-in', async () => {
    expect((await request(app).post(`${base}/notes/generate`).send({})).status).toBe(401);
  });
});

describe('GET /notes', () => {
  it('returns status, stale flag and evidence ids as strings', async () => {
    st.convo.notesStatus = 'ready'; st.convo.notesStale = true;
    st.note = { summary: 'We met.', summaryEvidenceSegmentIds: ['s1'], topics: [{ text: 'Budget', evidenceSegmentIds: ['s2', 's3'] }], takeaways: [], questions: [], followUps: [], quotes: [{ text: 'q', speaker: 'Priya', evidenceSegmentIds: ['s4'] }], droppedItems: 2 };
    const r = await request(app).get(`${base}/notes`).set(auth);
    expect(r.body.notesStale).toBe(true);
    expect(r.body.note.summary.evidence).toEqual(['s1']);
    expect(r.body.note.topics[0].evidence).toEqual(['s2', 's3']);
    expect(r.body.note.quotes[0].speaker).toBe('Priya');
    expect(r.body.note.droppedItems).toBe(2);
  });
  it('works before any notes exist', async () => {
    const r = await request(app).get(`${base}/notes`).set(auth);
    expect(r.body).toMatchObject({ notesStatus: 'none', note: null, tasks: [], decisions: [] });
  });
});

describe('tasks and decisions', () => {
  const task = { _id: '507f1f77bcf86cd799439020', conversationId: 'c1', title: 'Send report', status: 'pending', evidenceSegmentIds: ['s1'] };
  it('lists tasks with their conversation title', async () => {
    st.tasks = [task];
    const r = await request(app).get('/api/tasks').set(auth);
    expect(r.body.items[0]).toMatchObject({ title: 'Send report', conversationTitle: 'Weekly sync', evidence: ['s1'] });
  });
  it('marks manually changed tasks as user-edited, so regeneration keeps them', async () => {
    st.tasks = [task];
    const r = await request(app).patch(`/api/tasks/${task._id}`).set(auth).send({ status: 'completed', dueDate: null });
    expect(r.status).toBe(200);
    expect(st.taskUpdate.$set).toMatchObject({ status: 'completed', userEdited: true });
    expect(st.taskUpdate.$unset.dueDate).toBe('');
  });
  it('validates task updates', async () => {
    expect((await request(app).patch(`/api/tasks/${task._id}`).set(auth).send({})).status).toBe(400);
    expect((await request(app).patch(`/api/tasks/${task._id}`).set(auth).send({ status: 'done' })).status).toBe(400);
    expect((await request(app).patch('/api/tasks/nope').set(auth).send({ status: 'completed' })).status).toBe(404);
    st.tasks = [];
    expect((await request(app).patch(`/api/tasks/${task._id}`).set(auth).send({ status: 'completed' })).status).toBe(404);
  });
  it('lists decisions', async () => {
    st.decisions = [{ _id: 'd1', conversationId: 'c1', text: 'Use Postgres', state: 'tentative', evidenceSegmentIds: ['s9'] }];
    const r = await request(app).get('/api/decisions').set(auth);
    expect(r.body.items[0]).toMatchObject({ text: 'Use Postgres', state: 'tentative', conversationTitle: 'Weekly sync' });
  });
});
