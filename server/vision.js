const MAX_IMAGES = 6;
const MAX_PAYLOAD_BYTES = 18 * 1024 * 1024;

const RECOGNITION_PROMPT = `你是一位汽车识别专家。请根据同一辆汽车的多张照片识别车辆。
只输出一个 JSON 对象，不要输出其他文字。格式：
{"candidates":[{"brand":"品牌","model":"车型","yearStart":2018,"yearEnd":2021,"trim":"配置或版本","confidence":0.0到1.0,"uncertainFields":["brand"|"model"|"yearRange"|"trim"],"history":"约100到160字的车型通史：诞生时间、主要换代与特点"}]}
要求：
- 给出 1 到 3 个候选，按可能性从高到低排列。
- 品牌、配置说明和车型通史使用简体中文；车型名称使用中文市场常见叫法。
- yearStart 和 yearEnd 是该代车型的整数年份。
- 看不准的字段必须列入 uncertainFields。配置无法确认时 trim 留空字符串，并把 trim 列入 uncertainFields。
- 如果照片中没有可识别的汽车，返回 {"candidates":[]}。`;

const FIELDS = ['brand', 'model', 'yearRange', 'trim'];

export function visionConfigFromEnv(env = process.env) {
  const apiKey = (env.VISION_API_KEY || '').trim();
  const baseUrl = (env.VISION_BASE_URL || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
  const model = (env.VISION_MODEL || 'gpt-4o-mini').trim();
  const timeout = Number(env.VISION_TIMEOUT_MS) || 60000;
  return { apiKey, baseUrl, model, timeout };
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const year = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n >= 1885 && n <= new Date().getFullYear() + 2 ? n : null;
};

function parseJson(content) {
  const text = String(content || '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('invalid json');
  return JSON.parse(text.slice(start, end + 1));
}

export function normalizeCandidates(raw) {
  if (!raw || !Array.isArray(raw.candidates)) throw new Error('missing candidates');
  return raw.candidates.slice(0, 3).map((c) => {
    const brand = str(c?.brand, 40);
    const model = str(c?.model, 60);
    let yearStart = year(c?.yearStart);
    let yearEnd = year(c?.yearEnd) ?? yearStart;
    if (!yearStart) yearStart = yearEnd;
    if (yearStart && yearEnd < yearStart) [yearStart, yearEnd] = [yearEnd, yearStart];
    const trim = str(c?.trim, 60);
    const conf = Number(c?.confidence);
    const confidence = Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0.5;
    const uncertain = new Set((Array.isArray(c?.uncertainFields) ? c.uncertainFields : []).filter((f) => FIELDS.includes(f)));
    if (!brand) uncertain.add('brand');
    if (!model) uncertain.add('model');
    if (!yearStart) uncertain.add('yearRange');
    if (!trim) uncertain.add('trim');
    if (confidence < 0.6) FIELDS.forEach((f) => uncertain.add(f));
    return {
      brand, model, yearStart, yearEnd, trim,
      confidence: Math.round(confidence * 100),
      uncertainFields: FIELDS.filter((f) => uncertain.has(f)),
      history: str(c?.history, 1500),
    };
  }).filter((c) => c.brand || c.model);
}

export class VisionClient {
  constructor(config) {
    this.config = config;
  }

  get available() {
    return Boolean(this.config.apiKey);
  }

  async chat(content, { maxTokens = 1800, timeout = this.config.timeout } = {}) {
    const res = await fetch(`${this.config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: [{ role: 'user', content }],
        max_tokens: maxTokens,
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) throw new Error(`vision api status ${res.status}`);
    const body = await res.json();
    const message = body?.choices?.[0]?.message?.content;
    if (Array.isArray(message)) return message.map((p) => p?.text || '').join('');
    if (typeof message !== 'string' || !message.trim()) throw new Error('empty vision response');
    return message;
  }

  async recognize(images) {
    if (!this.available) {
      return { status: 'unavailable', message: '识别暂不可用：服务器未配置视觉模型密钥。', candidates: [] };
    }
    const parts = [{ type: 'text', text: RECOGNITION_PROMPT }];
    let total = 0;
    for (const img of images.slice(0, MAX_IMAGES)) {
      if (total > 0 && total + img.buffer.length > MAX_PAYLOAD_BYTES) break;
      total += img.buffer.length;
      parts.push({ type: 'image_url', image_url: { url: `data:${img.mime};base64,${img.buffer.toString('base64')}` } });
    }
    try {
      const candidates = normalizeCandidates(parseJson(await this.chat(parts)));
      if (!candidates.length) {
        return { status: 'empty', message: '没有在照片中识别出汽车，请手动填写车辆信息。', candidates: [] };
      }
      return { status: 'ok', message: '', candidates };
    } catch (err) {
      console.warn(`[vision] recognition failed: ${err.message}`);
      return { status: 'failed', message: '识别失败，可以重试或手动填写车辆信息。', candidates: [] };
    }
  }

  async history(brand, model) {
    if (!this.available) return null;
    try {
      const prompt = `请用简体中文写一段约100到160字的 ${brand} ${model} 车型通史，介绍诞生时间、主要换代和特点。只输出一个 JSON 对象：{"history":"正文"}。如果不了解该车型，history 留空字符串。`;
      const reply = await this.chat(prompt, { maxTokens: 800, timeout: Math.min(this.config.timeout, 30000) });
      const text = str(parseJson(reply).history, 1500);
      return text.length >= 20 ? text : null;
    } catch (err) {
      console.warn(`[vision] history failed: ${err.message}`);
      return null;
    }
  }
}
