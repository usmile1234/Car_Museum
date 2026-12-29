import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp, DEMO_USER } from '../server/app.js';
import { VisionClient, visionConfigFromEnv, normalizeCandidates } from '../server/vision.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const cleanups = [];
after(() => cleanups.forEach((fn) => fn()));

const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${server.address().port}`)));

async function fakeVision(handler) {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    calls.push({ url: req.url, auth: req.headers.authorization, body });
    const out = handler(body);
    if (out.status) return res.writeHead(out.status).end('{}');
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content: out.content } }] }));
  });
  const url = await listen(server);
  cleanups.push(() => server.close());
  return { url: `${url}/v1`, calls };
}

async function setup(env = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'museum-'));
  const server = http.createServer(createApp({ dataDir, vision: new VisionClient(visionConfigFromEnv(env)) }));
  const base = await listen(server);
  cleanups.push(() => { server.closeAllConnections(); server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: DEMO_USER.username, password: DEMO_USER.password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];

  const call = async (p, method = 'GET', body) => {
    const isForm = body instanceof FormData;
    const res = await fetch(base + p, {
      method,
      headers: { cookie, ...(body && !isForm ? { 'content-type': 'application/json' } : {}) },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
    const type = res.headers.get('content-type') || '';
    return { status: res.status, data: type.includes('json') ? await res.json() : null, type };
  };
  const upload = async (count = 3) => {
    const form = new FormData();
    for (let i = 0; i < count; i++) form.append('photos', new Blob([PNG], { type: 'image/png' }), `${i}.png`);
    form.append('categories', JSON.stringify(['外观', '内饰', '细节']));
    const res = await call('/api/drafts', 'POST', form);
    assert.equal(res.status, 201);
    return res.data;
  };
  return { base, call, upload, dataDir };
}

const candidate = {
  brand: '保时捷', model: '911', yearStart: 2019, yearEnd: 2024, trim: '',
  confidence: 0.9, uncertainFields: [], history: '模型生成的 911 通史：1963 年亮相，此后历经多代更新。',
};

test('requires login and keeps photos private', async () => {
  const { base, call, upload } = await setup();
  const bad = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'demo', password: 'x' }) });
  assert.equal(bad.status, 401);
  assert.equal((await fetch(`${base}/api/cars`)).status, 401);
  const draft = await upload(1);
  assert.equal((await fetch(base + draft.photos[0].url)).status, 401);
  assert.equal((await call(draft.photos[0].url)).type, 'image/png');
});

test('works without a vision key and saves multi-photo cars only after confirmation', async () => {
  const { call, upload } = await setup();
  assert.equal((await call('/api/me')).data.recognitionAvailable, false);
  const draft = await upload(3);
  const rec = (await call(`/api/drafts/${draft.id}/recognize`, 'POST')).data.recognition;
  assert.equal(rec.status, 'unavailable');
  assert.match(rec.message, /识别暂不可用/);

  const info = { brand: '丰田', model: '卡罗拉', yearStart: 2020, yearEnd: 2023, owner: { purchaseYear: '2021', color: '白色', notes: '第一辆车' } };
  assert.equal((await call(`/api/drafts/${draft.id}/confirm`, 'POST', info)).status, 400);
  assert.equal((await call('/api/cars')).data.cars.length, 0);

  const saved = await call(`/api/drafts/${draft.id}/confirm`, 'POST', { ...info, confirmed: true });
  assert.equal(saved.status, 201);
  assert.equal(saved.data.photos.length, 3);
  assert.deepEqual(saved.data.photos.map((p) => p.category), ['外观', '内饰', '细节']);
  assert.equal(saved.data.historySource, 'catalog');
  assert.equal(saved.data.trimPending, true);
  assert.deepEqual(saved.data.owner, { purchaseYear: 2021, color: '白色', notes: '第一辆车' });

  assert.equal((await call(`/api/drafts/${draft.id}`)).status, 404);
  const car = (await call(`/api/cars/${saved.data.id}`)).data;
  for (const p of car.photos) assert.equal((await call(p.url)).status, 200);
  const edited = await call(`/api/cars/${car.id}`, 'PATCH', { owner: { purchaseYear: 2022, color: '灰色', notes: '更新' }, trim: '1.8L 混动' });
  assert.equal(edited.data.owner.color, '灰色');
  assert.equal(edited.data.trimPending, false);
  assert.equal((await call(`/api/cars/${car.id}`, 'DELETE')).status, 204);
  assert.equal((await call('/api/cars')).data.cars.length, 0);
});

test('recognizes with the vision model using the configured key', async () => {
  const vision = await fakeVision(() => ({ content: '```json\n' + JSON.stringify({ candidates: [candidate] }) + '\n```' }));
  const { call, upload } = await setup({ VISION_API_KEY: 'test-key', VISION_BASE_URL: vision.url, VISION_MODEL: 'm1' });
  const draft = await upload(2);
  const rec = (await call(`/api/drafts/${draft.id}/recognize`, 'POST')).data.recognition;
  assert.equal(rec.status, 'ok');
  assert.equal(rec.candidates[0].model, '911');
  assert.deepEqual(rec.candidates[0].uncertainFields, ['trim']);
  assert.equal(vision.calls[0].url, '/v1/chat/completions');
  assert.equal(vision.calls[0].auth, 'Bearer test-key');
  assert.equal(vision.calls[0].body.model, 'm1');
  assert.equal(vision.calls[0].body.messages[0].content.filter((p) => p.type === 'image_url').length, 2);

  const saved = await call(`/api/drafts/${draft.id}/confirm`, 'POST', { ...candidate, candidateIndex: 0, confirmed: true });
  assert.equal(saved.data.history, candidate.history);
  assert.equal(saved.data.editedByUser, false);
});

test('generates history for an edited model missing from the catalog', async () => {
  const text = '这是一段由模型生成的车型通史，介绍它的诞生时间与主要换代历程。';
  const vision = await fakeVision((body) => ({
    content: JSON.stringify(typeof body.messages[0].content === 'string' ? { history: text } : { candidates: [candidate] }),
  }));
  const { call, upload } = await setup({ VISION_API_KEY: 'k', VISION_BASE_URL: vision.url });
  const draft = await upload(1);
  await call(`/api/drafts/${draft.id}/recognize`, 'POST');
  const saved = await call(`/api/drafts/${draft.id}/confirm`, 'POST', { brand: '保时捷', model: '718', yearStart: 2016, yearEnd: 2024, candidateIndex: 0, confirmed: true });
  assert.equal(saved.data.history, text);
  assert.equal(saved.data.historySource, 'model');
});

test('user edits replace the recognized model and refresh history', async () => {
  const vision = await fakeVision(() => ({ content: JSON.stringify({ candidates: [candidate] }) }));
  const { call, upload } = await setup({ VISION_API_KEY: 'k', VISION_BASE_URL: vision.url });
  const draft = await upload(1);
  await call(`/api/drafts/${draft.id}/recognize`, 'POST');
  const saved = await call(`/api/drafts/${draft.id}/confirm`, 'POST', {
    brand: '本田', model: '思域', yearStart: 2016, yearEnd: 2021, trim: '220TURBO', candidateIndex: 0, confirmed: true,
  });
  assert.equal(saved.data.model, '思域');
  assert.equal(saved.data.editedByUser, true);
  assert.equal(saved.data.historySource, 'catalog');
  assert.match(saved.data.history, /思域/);
});

test('recognition failure still allows manual entry', async () => {
  for (const handler of [() => ({ status: 500 }), () => ({ content: 'not json' })]) {
    const vision = await fakeVision(handler);
    const { call, upload } = await setup({ VISION_API_KEY: 'k', VISION_BASE_URL: vision.url });
    const draft = await upload(1);
    const rec = (await call(`/api/drafts/${draft.id}/recognize`, 'POST')).data.recognition;
    assert.equal(rec.status, 'failed');
    const saved = await call(`/api/drafts/${draft.id}/confirm`, 'POST', { brand: '某某', model: '未知款', yearStart: 2000, yearEnd: 2005, confirmed: true });
    assert.equal(saved.status, 201);
    assert.equal(saved.data.historySource, 'none');
  }
});

test('validates uploads and input', async () => {
  const { call, upload } = await setup();
  const form = new FormData();
  form.append('photos', new Blob(['<svg></svg>'], { type: 'image/png' }), 'x.png');
  assert.equal((await call('/api/drafts', 'POST', form)).status, 400);
  const draft = await upload(1);
  const res = await call(`/api/drafts/${draft.id}/confirm`, 'POST', { brand: 'A', model: 'B', yearStart: 2020, yearEnd: 2010, confirmed: true });
  assert.equal(res.status, 400);
  assert.equal((await call(`/api/drafts/${draft.id}`, 'DELETE')).status, 204);
});

test('normalizes candidate output', () => {
  const [c] = normalizeCandidates({ candidates: [{ brand: '宝马', model: '3系', yearStart: '2018', yearEnd: 2012, trim: '328i', confidence: 0.3 }] });
  assert.equal(c.yearStart, 2012);
  assert.equal(c.yearEnd, 2018);
  assert.equal(c.uncertainFields.length, 4);
});

test('photos are never cached and are refused after logout', async () => {
  const { base, upload } = await setup();
  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: DEMO_USER.username, password: DEMO_USER.password }),
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const url = base + (await upload(1)).photos[0].url;
  const photo = await fetch(url, { headers: { cookie } });
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('cache-control'), 'private, no-store');
  await fetch(`${base}/api/logout`, { method: 'POST', headers: { cookie } });
  assert.equal((await fetch(url, { headers: { cookie } })).status, 401);
});

test('lists pending drafts and reports recognition in progress', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'museum-'));
  let release;
  const vision = { available: true, recognize: () => new Promise((r) => { release = r; }), history: async () => null };
  const server = http.createServer(createApp({ dataDir, vision }));
  const base = await listen(server);
  cleanups.push(() => { server.closeAllConnections(); server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const login = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: DEMO_USER.username, password: DEMO_USER.password }),
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const form = new FormData();
  form.append('photos', new Blob([PNG], { type: 'image/png' }), 'a.png');
  const draft = await (await fetch(`${base}/api/drafts`, { method: 'POST', headers: { cookie }, body: form })).json();
  const get = async (p) => (await fetch(base + p, { headers: { cookie } })).json();
  assert.deepEqual((await get('/api/drafts')).drafts.map((d) => d.id), [draft.id]);

  const pending = fetch(`${base}/api/drafts/${draft.id}/recognize`, { method: 'POST', headers: { cookie } });
  while (!release) await new Promise((r) => setTimeout(r, 10));
  assert.equal((await get(`/api/drafts/${draft.id}`)).recognizing, true);
  release({ status: 'ok', message: '', candidates: [] });
  assert.equal((await (await pending).json()).recognizing, false);
  assert.equal((await get(`/api/drafts/${draft.id}`)).recognizing, false);
  await fetch(`${base}/api/drafts/${draft.id}`, { method: 'DELETE', headers: { cookie } });
  assert.equal((await get('/api/drafts')).drafts.length, 0);
  assert.equal(fs.readdirSync(path.join(dataDir, 'photos')).length, 0);
});
