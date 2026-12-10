import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const users: any[] = [];
vi.mock('../src/models/User', () => ({
  User: {
    findOne: async (q: any) => users.find((u) => u.email === q.email) ?? null,
    findById: async (id: string) => users.find((u) => String(u._id) === id) ?? null,
    create: async (d: any) => { const u = { _id: String(users.length + 1), ...d }; users.push(u); return u; },
    deleteOne: async ({ _id }: any) => { const i = users.findIndex((u) => String(u._id) === _id); if (i >= 0) users.splice(i, 1); },
  },
}));
vi.mock('../src/services/deletion', () => ({ deleteAccount: vi.fn(async (id: string) => { const i = users.findIndex((u) => String(u._id) === id); users.splice(i, 1); }) }));

import { createApp } from '../src/app';
const app = createApp();
const creds = { email: 'Akash@Example.com', password: 'longenough1', name: 'Akash' };

beforeEach(() => { users.length = 0; });

describe('auth API', () => {
  it('registers, normalises email, sets an httpOnly refresh cookie, never returns the hash', async () => {
    const res = await request(app).post('/api/auth/register').send(creds);
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('akash@example.com');
    expect(res.body.accessToken).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/);
  });
  it('rejects duplicate email and weak input', async () => {
    await request(app).post('/api/auth/register').send(creds);
    expect((await request(app).post('/api/auth/register').send(creds)).status).toBe(409);
    expect((await request(app).post('/api/auth/register').send({ ...creds, email: 'x@y.com', password: 'short' })).status).toBe(400);
  });
  it('logs in with the right password only', async () => {
    await request(app).post('/api/auth/register').send(creds);
    expect((await request(app).post('/api/auth/login').send({ ...creds, password: 'wrongpassword' })).status).toBe(401);
    const ok = await request(app).post('/api/auth/login').send(creds);
    expect(ok.status).toBe(200);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${ok.body.accessToken}`);
    expect(me.body.user.name).toBe('Akash');
  });
  it('refreshes from the cookie and rejects without it', async () => {
    const reg = await request(app).post('/api/auth/register').send(creds);
    const ok = await request(app).post('/api/auth/refresh').set('Cookie', reg.headers['set-cookie']);
    expect(ok.status).toBe(200);
    expect((await request(app).post('/api/auth/refresh')).status).toBe(401);
  });
  it('requires the password to delete the account', async () => {
    const reg = await request(app).post('/api/auth/register').send(creds);
    const auth = { Authorization: `Bearer ${reg.body.accessToken}` };
    expect((await request(app).delete('/api/auth/me').set(auth).send({ password: 'nope-nope-nope' })).status).toBe(403);
    expect((await request(app).delete('/api/auth/me').set(auth).send({ password: creds.password })).status).toBe(204);
    expect(users).toHaveLength(0);
  });
});
