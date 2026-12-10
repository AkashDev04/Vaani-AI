import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/utils/security';

const app = createApp();

describe('app', () => {
  it('serves health without auth', async () => {
    const r = await request(app).get('/api/health');
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('ok');
  });
  it('protects conversations and analytics', async () => {
    expect((await request(app).get('/api/conversations')).status).toBe(401);
    expect((await request(app).get('/api/analytics/overview')).status).toBe(401);
    expect((await request(app).get('/api/conversations').set('Authorization', 'Bearer bad')).status).toBe(401);
  });
  it('validates input and ids before touching the database', async () => {
    const auth = { Authorization: `Bearer ${signAccessToken('507f1f77bcf86cd799439011')}` };
    expect((await request(app).post('/api/conversations').set(auth).send({ title: '' })).status).toBe(400);
    expect((await request(app).get('/api/conversations/not-an-id').set(auth)).status).toBe(404);
    expect((await request(app).get('/api/conversations?category=bogus').set(auth)).status).toBe(400);
  });
  it('returns JSON 404 for unknown routes', async () => {
    const r = await request(app).get('/api/nope');
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('not_found');
  });
});
