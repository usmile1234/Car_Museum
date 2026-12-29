import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { navigate } from './router.jsx';
import { UploadIcon } from './Decor.jsx';

const CATEGORIES = ['外观', '内饰', '细节', '其他'];
const MAX = 12;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

async function prepare(file) {
  if (file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 2 * 1024 * 1024) {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.86));
    return blob && blob.size < file.size ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

export default function Upload({ recognitionAvailable }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef(null);
  const urls = useRef([]);

  useEffect(() => () => urls.current.forEach(URL.revokeObjectURL), []);

  const add = (fileList) => {
    const files = Array.from(fileList);
    const valid = files.filter((f) => TYPES.includes(f.type));
    const room = MAX - items.length;
    let msg = '';
    if (valid.length < files.length) msg = '已跳过不支持的文件，请使用 JPG、PNG、WebP 或 GIF 图片。';
    if (valid.length > room) msg = `每辆车最多上传 ${MAX} 张照片。`;
    setError(msg);
    const next = valid.slice(0, Math.max(0, room)).map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { key: url, file, url, category: '外观' };
    });
    setItems((prev) => [...prev, ...next]);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!items.length) return setError('请至少选择一张照片。');
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      const files = await Promise.all(items.map((it) => prepare(it.file)));
      files.forEach((f, i) => form.append('photos', f, `photo-${i + 1}`));
      form.append('categories', JSON.stringify(items.map((it) => it.category)));
      const draft = await api('/drafts', { method: 'POST', body: form });
      navigate(`/confirm/${draft.id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <main className="page narrow">
      <header className="intro">
        <p className="eyebrow">入藏 · 第一步</p>
        <h1>上传车辆照片</h1>
        <p className="lead">一次上传同一辆车的多张照片，外观和内饰都可以。最多 {MAX} 张。</p>
      </header>
      {!recognitionAvailable && (
        <p className="notice" role="status">识别暂不可用：服务器未配置视觉模型密钥。上传后请手动填写车辆信息。</p>
      )}
      <form onSubmit={submit}>
        <div
          className={`dropzone${dragging ? ' over' : ''}${items.length ? ' compact' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}
        >
          <UploadIcon />
          <p>把照片拖到这里</p>
          <button type="button" className="secondary" onClick={() => input.current.click()} disabled={busy || items.length >= MAX}>选择照片</button>
          <input
            ref={input}
            type="file"
            accept={TYPES.join(',')}
            multiple
            hidden
            aria-label="选择车辆照片"
            onChange={(e) => { add(e.target.files); e.target.value = ''; }}
          />
        </div>
        {items.length > 0 && (
          <ul className="previews">
            {items.map((it, i) => (
              <li key={it.key}>
                <img src={it.url} alt={`第 ${i + 1} 张照片`} />
                <div className="preview-actions">
                  <select
                    aria-label={`第 ${i + 1} 张照片的类别`}
                    value={it.category}
                    onChange={(e) => setItems((prev) => prev.map((p) => (p.key === it.key ? { ...p, category: e.target.value } : p)))}
                  >
                    {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <button type="button" className="linkish" onClick={() => setItems((prev) => prev.filter((p) => p.key !== it.key))}>移除</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions upload-actions">
          <button className="primary" disabled={busy || !items.length}>
            {busy ? '上传中…' : recognitionAvailable ? '上传并识别' : '上传并填写信息'}
          </button>
          <span className="muted">已选 {items.length} 张</span>
        </div>
      </form>
    </main>
  );
}
