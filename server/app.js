import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { Store } from './store.js';
import { VisionClient, visionConfigFromEnv } from './vision.js';
import { fallbackHistory, lookupHistory } from './history.js';

export const DEMO_USER = { id: 'demo', username: 'demo', password: 'museum123', displayName: '车主' };
const COOKIE = 'car_museum_session';
const SESSION_MS = 7 * 24 * 3600 * 1000;
const MAX_PHOTOS = 12;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const CATEGORIES = ['外观', '内饰', '细节', '其他'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const id = () => crypto.randomUUID();
const same = (a, b) => String(a).toLowerCase().replace(/\s+/g, '') === String(b).toLowerCase().replace(/\s+/g, '');

function detectImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if (buf.length > 6 && ['GIF87a', 'GIF89a'].includes(buf.toString('ascii', 0, 6))) return { mime: 'image/gif', ext: 'gif' };
  return null;
}

function text(value, label, max, required = false) {
  const v = value == null ? '' : String(value).trim();
  if (required && !v) throw new HttpError(400, `请填写${label}。`);
  if (v.length > max) throw new HttpError(400, `${label}不能超过 ${max} 个字。`);
  return v;
}

function yearValue(value, label, required = false) {
  if (value == null || value === '') {
    if (required) throw new HttpError(400, `请填写${label}。`);
    return null;
  }
  const n = Number(value);
  const limit = new Date().getFullYear() + 2;
  if (!Number.isInteger(n) || n < 1885 || n > limit) throw new HttpError(400, `${label}应是 1885 到 ${limit} 之间的年份。`);
  return n;
}

function ownerNotes(body) {
  return {
    purchaseYear: yearValue(body?.purchaseYear, '购车年份'),
    color: text(body?.color, '颜色', 30),
    notes: text(body?.notes, '备注', 2000),
  };
}

const publicPhoto = (p) => ({ id: p.id, category: p.category, url: `/api/photos/${p.id}` });
const publicDraft = (d, recognizing = false) => ({
  id: d.id,
  createdAt: d.createdAt,
  recognizing,
  photos: d.photos.map(publicPhoto),
  recognition: d.recognition && {
    ...d.recognition,
    candidates: d.recognition.candidates.map(({ history, ...c }) => c),
  },
});
const publicCar = ({ ownerId, ...car }) => ({ ...car, photos: car.photos.map(publicPhoto) });

function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=');
  }
  return null;
}

const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

export function createApp({ dataDir, vision = new VisionClient(visionConfigFromEnv()), staticDir } = {}) {
  const store = new Store(dataDir);
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.use(express.json({ limit: '100kb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PHOTO_BYTES, files: MAX_PHOTOS },
  });

  const api = express.Router();
  app.use('/api', api);
  api.use((req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  api.post('/login', (req, res) => {
    const { username, password } = req.body || {};
    if (username !== DEMO_USER.username || password !== DEMO_USER.password) {
      throw new HttpError(401, '用户名或密码不正确。');
    }
    const now = Date.now();
    for (const [k, s] of Object.entries(store.data.sessions)) if (s.expires <= now) delete store.data.sessions[k];
    const token = crypto.randomBytes(32).toString('hex');
    store.data.sessions[hashToken(token)] = { userId: DEMO_USER.id, expires: now + SESSION_MS };
    store.save();
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', maxAge: SESSION_MS, path: '/' });
    res.json({ user: { username: DEMO_USER.username, displayName: DEMO_USER.displayName } });
  });

  api.post('/logout', (req, res) => {
    const token = readCookie(req, COOKIE);
    if (token) {
      delete store.data.sessions[hashToken(token)];
      store.save();
    }
    res.clearCookie(COOKIE, { path: '/' });
    res.setHeader('Clear-Site-Data', '"cache"');
    res.status(204).end();
  });

  api.use((req, res, next) => {
    const token = readCookie(req, COOKIE);
    const session = token && store.data.sessions[hashToken(token)];
    if (!session || session.expires <= Date.now()) throw new HttpError(401, '请先登录。');
    req.userId = session.userId;
    next();
  });

  api.get('/me', (req, res) => {
    res.json({
      user: { username: DEMO_USER.username, displayName: DEMO_USER.displayName },
      recognitionAvailable: vision.available,
    });
  });

  const own = (table, key, userId, message) => {
    const item = Object.hasOwn(table, key) ? table[key] : null;
    if (!item || item.ownerId !== userId) throw new HttpError(404, message);
    return item;
  };
  const getDraft = (req) => own(store.data.drafts, req.params.id, req.userId, '未找到这份待确认的档案。');
  const getCar = (req) => own(store.data.cars, req.params.id, req.userId, '未找到这辆车。');

  api.post('/drafts', upload.array('photos', MAX_PHOTOS), (req, res) => {
    const files = req.files || [];
    if (!files.length) throw new HttpError(400, '请至少上传一张照片。');
    let categories = [];
    try {
      categories = JSON.parse(req.body?.categories || '[]');
      if (!Array.isArray(categories)) categories = [];
    } catch {
      categories = [];
    }
    const photos = files.map((file, i) => {
      const type = detectImage(file.buffer);
      if (!type) throw new HttpError(400, `第 ${i + 1} 个文件不是支持的图片格式（JPG、PNG、WebP、GIF）。`);
      return { id: id(), ...type, category: CATEGORIES.includes(categories[i]) ? categories[i] : '其他' };
    });
    photos.forEach((p, i) => store.writePhoto(p, files[i].buffer));
    const draft = { id: id(), ownerId: req.userId, createdAt: new Date().toISOString(), photos, recognition: null };
    store.data.drafts[draft.id] = draft;
    store.save();
    res.status(201).json(publicDraft(draft));
  });

  const recognizing = new Set();
  const confirming = new Set();
  const viewDraft = (d) => publicDraft(d, recognizing.has(d.id));

  api.get('/drafts', (req, res) => {
    const drafts = Object.values(store.data.drafts)
      .filter((d) => d.ownerId === req.userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(viewDraft);
    res.json({ drafts });
  });

  api.get('/drafts/:id', (req, res) => res.json(viewDraft(getDraft(req))));

  api.delete('/drafts/:id', (req, res) => {
    const draft = getDraft(req);
    delete store.data.drafts[draft.id];
    store.save();
    store.removePhotos(draft.photos);
    res.status(204).end();
  });

  api.post('/drafts/:id/recognize', async (req, res) => {
    const draft = getDraft(req);
    if (recognizing.has(draft.id)) throw new HttpError(409, '正在识别中，请稍候。');
    recognizing.add(draft.id);
    try {
      const ordered = [...draft.photos].sort((a, b) => (b.category === '外观') - (a.category === '外观'));
      const images = vision.available ? ordered.map((p) => ({ mime: p.mime, buffer: store.readPhoto(p) })) : [];
      const result = await vision.recognize(images);
      const current = getDraft(req);
      current.recognition = result;
      store.save();
      res.json(publicDraft(current));
    } finally {
      recognizing.delete(draft.id);
    }
  });

  api.post('/drafts/:id/confirm', async (req, res) => {
    const draft = getDraft(req);
    const body = req.body || {};
    if (body.confirmed !== true) throw new HttpError(400, '请先确认车辆信息再入库。');
    const brand = text(body.brand, '品牌', 40, true);
    const model = text(body.model, '车型', 60, true);
    const yearStart = yearValue(body.yearStart, '起始年份', true);
    const yearEnd = yearValue(body.yearEnd, '结束年份', true);
    if (yearEnd < yearStart) throw new HttpError(400, '结束年份不能早于起始年份。');
    const trim = text(body.trim, '配置', 60);
    const owner = ownerNotes(body.owner);

    if (confirming.has(draft.id)) throw new HttpError(409, '正在入库，请稍候。');
    confirming.add(draft.id);
    try {
      const candidates = draft.recognition?.candidates || [];
      const chosen = Number.isInteger(body.candidateIndex) ? candidates[body.candidateIndex] : null;
      const match = [chosen, ...candidates].find((c) => c && same(c.brand, brand) && same(c.model, model));
      let history = null;
      let historySource = 'none';
      if (match?.history?.length >= 20) {
        history = match.history;
        historySource = 'model';
      }
      if (!history) {
        history = lookupHistory(brand, model);
        if (history) historySource = 'catalog';
      }
      if (!history && draft.recognition?.status !== 'failed') {
        history = await vision.history(brand, model);
        if (history) historySource = 'model';
      }
      if (!history) history = fallbackHistory(brand, model, yearStart, yearEnd);

      const current = getDraft(req);
      const now = new Date().toISOString();
      const car = {
        id: id(),
        ownerId: req.userId,
        brand, model, yearStart, yearEnd, trim,
        trimPending: !trim,
        editedByUser: Boolean(candidates.length) && !(match && match.yearStart === yearStart && match.yearEnd === yearEnd && (match.trim || '') === trim),
        history,
        historySource,
        owner,
        photos: current.photos,
        createdAt: now,
        updatedAt: now,
      };
      store.data.cars[car.id] = car;
      delete store.data.drafts[current.id];
      store.save();
      res.status(201).json(publicCar(car));
    } finally {
      confirming.delete(draft.id);
    }
  });

  api.get('/cars', (req, res) => {
    const cars = Object.values(store.data.cars)
      .filter((c) => c.ownerId === req.userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(publicCar);
    res.json({ cars });
  });

  api.get('/cars/:id', (req, res) => res.json(publicCar(getCar(req))));

  api.patch('/cars/:id', (req, res) => {
    const car = getCar(req);
    const body = req.body || {};
    const next = { ...car };
    if (body.owner !== undefined) next.owner = ownerNotes(body.owner);
    if (body.trim !== undefined) {
      next.trim = text(body.trim, '配置', 60);
      next.trimPending = !next.trim;
    }
    if (body.history !== undefined) {
      next.history = text(body.history, '车型通史', 3000, true);
      next.historySource = 'owner';
    }
    next.updatedAt = new Date().toISOString();
    store.data.cars[car.id] = next;
    store.save();
    res.json(publicCar(next));
  });

  api.delete('/cars/:id', (req, res) => {
    const car = getCar(req);
    delete store.data.cars[car.id];
    store.save();
    store.removePhotos(car.photos);
    res.status(204).end();
  });

  api.get('/photos/:id', (req, res) => {
    const all = [...Object.values(store.data.cars), ...Object.values(store.data.drafts)];
    const photo = all.filter((x) => x.ownerId === req.userId).flatMap((x) => x.photos).find((p) => p.id === req.params.id);
    if (!photo || !fs.existsSync(store.photoPath(photo))) throw new HttpError(404, '未找到这张照片。');
    res.type(photo.mime).sendFile(store.photoPath(photo), { dotfiles: 'allow', cacheControl: false, etag: false, lastModified: false });
  });

  api.use(() => {
    throw new HttpError(404, '接口不存在。');
  });

  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get('/{*splat}', (req, res) => res.sendFile(path.resolve(staticDir, 'index.html'), { dotfiles: 'allow' }));
  }

  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err instanceof multer.MulterError) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? '单张照片不能超过 10MB。'
        : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE' ? `每辆车最多上传 ${MAX_PHOTOS} 张照片。`
        : '照片上传失败。';
      return res.status(400).json({ error: message });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: '请求格式不正确。' });
    console.error(err);
    res.status(500).json({ error: '服务器出错了，请稍后再试。' });
  });

  return app;
}
