import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { VisionClient, visionConfigFromEnv } from './vision.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';
const vision = new VisionClient(visionConfigFromEnv());
const app = createApp({
  dataDir: process.env.DATA_DIR || path.join(root, 'data'),
  vision,
  staticDir: path.join(root, 'dist'),
});

app.listen(port, host, () => {
  console.log(`汽车个人博物馆已启动：http://${host}:${port}`);
  console.log(vision.available ? '视觉识别：已启用' : '视觉识别：未启用（未设置 VISION_API_KEY）');
});
