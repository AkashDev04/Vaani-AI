import { beforeEach, describe, expect, it, vi } from 'vitest';

const { calls, del } = vi.hoisted(() => {
  const calls: string[] = [];
  const del = (name: string) => ({ deleteMany: async () => { calls.push(name); } });
  return { calls, del };
});
const convo = { _id: 'c1', audioKey: 'u1/c1.wav' };
let found: any = convo;

vi.mock('../src/models/Conversation', () => ({
  Conversation: {
    findOne: async () => found,
    find: () => ({ select: async () => [{ _id: 'c1' }, { _id: 'c2' }] }),
    deleteOne: vi.fn(async () => { calls.push('conversation'); }),
  },
}));
vi.mock('../src/models/Segment', () => ({ Segment: del('segments') }));
vi.mock('../src/models/Note', () => ({ Note: del('notes') }));
vi.mock('../src/models/Task', () => ({ Task: del('tasks') }));
vi.mock('../src/models/Decision', () => ({ Decision: del('decisions') }));
vi.mock('../src/models/Job', () => ({ Job: del('jobs') }));
vi.mock('../src/models/User', () => ({ User: { deleteOne: vi.fn(async () => { calls.push('user'); }) } }));

import { deleteAccount, deleteConversation } from '../src/services/deletion';

beforeEach(() => { calls.length = 0; found = convo; });

describe('permanent deletion', () => {
  it('removes audio first, then every derived collection, then the conversation', async () => {
    const store = { put: vi.fn(), putFile: vi.fn(), stat: vi.fn(), createReadStream: vi.fn(), exists: vi.fn(), secureDelete: vi.fn(async () => { calls.push('audio'); }) };
    expect(await deleteConversation('u1', 'c1', store)).toBe(true);
    expect(calls).toEqual(['audio', 'segments', 'notes', 'tasks', 'decisions', 'jobs', 'conversation']);
  });
  it('keeps database records if audio deletion fails so it can be retried', async () => {
    const store = { put: vi.fn(), putFile: vi.fn(), stat: vi.fn(), createReadStream: vi.fn(), exists: vi.fn(), secureDelete: vi.fn(async () => { throw new Error('disk error'); }) };
    await expect(deleteConversation('u1', 'c1', store)).rejects.toThrow('disk error');
    expect(calls).toEqual([]);
  });
  it('returns false for a conversation the user does not own', async () => {
    found = null;
    expect(await deleteConversation('u1', 'c1', { put: vi.fn(), putFile: vi.fn(), stat: vi.fn(), createReadStream: vi.fn(), exists: vi.fn(), secureDelete: vi.fn() })).toBe(false);
  });
  it('account deletion deletes every conversation, then the user', async () => {
    const store = { put: vi.fn(), putFile: vi.fn(), stat: vi.fn(), createReadStream: vi.fn(), exists: vi.fn(), secureDelete: vi.fn(async () => { calls.push('audio'); }) };
    await deleteAccount('u1', store);
    expect(calls.filter((c) => c === 'audio')).toHaveLength(2);
    expect(calls.at(-1)).toBe('user');
  });
});
