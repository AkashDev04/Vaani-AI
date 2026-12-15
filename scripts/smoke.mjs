// End-to-end check against a RUNNING api + MongoDB:  npm run smoke   (API_URL defaults to http://localhost:4000)
const base = process.env.API_URL ?? 'http://localhost:4000';
const email = `smoke-${Date.now()}@example.com`, password = 'smoke-test-pass';
let token = '';
const call = async (method, path, body) => {
  const r = await fetch(base + '/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: r.status === 204 ? null : await r.json() };
};
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };

let r = await call('POST', '/auth/register', { name: 'Smoke', email, password });
check('register', r.status === 201); token = r.body.accessToken;
r = await call('POST', '/conversations', { title: 'Smoke chat', category: 'business' });
check('create conversation', r.status === 201); const id = r.body.conversation.id;
r = await call('GET', '/conversations?q=smoke');
check('list + search', r.body.total === 1);
r = await call('GET', '/analytics/overview');
check('overview counts', r.body.totalConversations === 1);
// phase 2: audio upload. Without a running worker the job stays queued; set SMOKE_WAIT_WORKER=1 to wait for the transcript.
const wav = Buffer.alloc(44 + 32000);
wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(32000, 40);
const upload = async (buf, name) => {
  const fd = new FormData(); fd.append('language', 'en'); fd.append('audio', new Blob([buf]), name);
  const res = await fetch(`${base}/api/conversations/${id}/audio`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
  return res.status;
};
check('rejects non-audio disguised as .wav', (await upload(Buffer.from('<html>not audio at all</html>'), 'x.wav')) === 400);
check('accepts a real wav and queues it', (await upload(wav, 'silence.wav')) === 202);
check('second upload is refused', (await upload(wav, 'silence.wav')) === 409);
r = await call('GET', `/conversations/${id}/status`);
check('status reports a job', ['queued', 'running', 'succeeded'].includes(r.body.job?.status));
if (process.env.SMOKE_WAIT_WORKER) {
  for (let i = 0; i < 60 && r.body.status !== 'ready' && r.body.status !== 'failed'; i++) { await new Promise((x) => setTimeout(x, 2000)); r = await call('GET', `/conversations/${id}/status`); }
  check('worker finished the transcript', r.body.status === 'ready');
}
// phase 3: speakers, analytics, signed audio streaming
r = await call('GET', `/conversations/${id}/analytics`);
check('analytics endpoint responds', r.status === 200 && Array.isArray(r.body.speakers));
r = await call('POST', `/conversations/${id}/speakers`);
check('add speaker', r.status === 201); const sid = r.body.speaker.speakerId;
r = await call('PATCH', `/conversations/${id}/speakers/${sid}`, { customName: 'Priya' });
check('rename speaker', r.status === 200);
r = await call('POST', `/conversations/${id}/audio-url`);
check('signed audio link issued', r.status === 200); const audioUrl = base + r.body.url;
let a = await fetch(audioUrl, { headers: { Range: 'bytes=0-99' } });
check('audio streams with Range (206)', a.status === 206 && (await a.arrayBuffer()).byteLength === 100);
check('bad audio token rejected', (await fetch(base + '/api/audio/not-a-token')).status === 401);
// phase 4: notes endpoints (generation itself needs a worker + GEMINI_API_KEY, so it is only exercised by hand)
r = await call('GET', `/conversations/${id}/notes`);
check('notes endpoint responds before generation', r.status === 200 && r.body.notesStatus === 'none' && r.body.note === null);
r = await call('POST', `/conversations/${id}/notes/generate`, { notesLanguage: 'en' });
check('notes cannot be generated before the transcript is ready', r.status === 409 || r.status === 202);
check('tasks and decisions lists respond', (await call('GET', '/tasks')).status === 200 && (await call('GET', '/decisions')).status === 200);
r = await call('DELETE', `/conversations/${id}`);
check('delete conversation', r.status === 204);
r = await call('GET', `/conversations/${id}`);
check('deleted conversation is gone', r.status === 404);
check('audio link dies with the conversation', (await fetch(audioUrl)).status === 404);
r = await call('DELETE', '/auth/me', { password });
check('delete account', r.status === 204);
r = await call('POST', '/auth/login', { email, password });
check('deleted account cannot sign in', r.status === 401);
