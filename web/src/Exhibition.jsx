import { useCallback, useEffect, useState } from 'react';
import { api, yearText } from './api.js';
import { Link, navigate } from './router.jsx';
import { OwnerFields } from './OwnerFields.jsx';

function Gallery({ car }) {
  const photos = car.photos;
  const [index, setIndex] = useState(() => Math.max(0, photos.findIndex((p) => p.category === '外观')));
  const [open, setOpen] = useState(false);
  const step = useCallback((d) => setIndex((i) => (i + d + photos.length) % photos.length), [photos.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, step]);

  const current = photos[index];
  const alt = `${car.brand} ${car.model} ${current.category}照片 ${index + 1}`;

  return (
    <section className="gallery" aria-label="图集">
      <div className="stage">
        <button type="button" className="stage-img" onClick={() => setOpen(true)} aria-label="放大查看照片">
          <img src={current.url} alt={alt} />
        </button>
        {photos.length > 1 && (
          <>
            <button type="button" className="nav-arrow prev" onClick={() => step(-1)} aria-label="上一张">‹</button>
            <button type="button" className="nav-arrow next" onClick={() => step(1)} aria-label="下一张">›</button>
          </>
        )}
      </div>
      <p className="caption muted">{current.category} · {index + 1} / {photos.length}</p>
      {photos.length > 1 && (
        <ul className="thumbs">
          {photos.map((p, i) => (
            <li key={p.id}>
              <button type="button" className={i === index ? 'active' : ''} onClick={() => setIndex(i)} aria-label={`查看第 ${i + 1} 张照片（${p.category}）`} aria-current={i === index}>
                <img src={p.url} alt="" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="照片大图" onClick={() => setOpen(false)}>
          <img src={current.url} alt={alt} onClick={(e) => e.stopPropagation()} />
          <button type="button" className="close" onClick={() => setOpen(false)} autoFocus>关闭</button>
          {photos.length > 1 && (
            <>
              <button type="button" className="nav-arrow prev" onClick={(e) => { e.stopPropagation(); step(-1); }} aria-label="上一张">‹</button>
              <button type="button" className="nav-arrow next" onClick={(e) => { e.stopPropagation(); step(1); }} aria-label="下一张">›</button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Editor({ initial, onSave, render }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!editing) {
    return <button type="button" className="linkish edit" onClick={() => { setValue(initial); setError(''); setEditing(true); }}>编辑</button>;
  }
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave(value);
      setEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="editor" onSubmit={submit}>
      {render(value, setValue)}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="primary" disabled={busy}>{busy ? '保存中…' : '保存'}</button>
        <button type="button" className="linkish" onClick={() => setEditing(false)}>取消</button>
      </div>
    </form>
  );
}

export default function Exhibition({ id }) {
  const [car, setCar] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/cars/${id}`).then(setCar).catch((e) => setError(e.message));
  }, [id]);

  const patch = async (body) => setCar(await api(`/cars/${id}`, { method: 'PATCH', body }));

  const remove = async () => {
    if (!window.confirm('确定将这辆车移出馆藏吗？相关照片也会被删除。')) return;
    try {
      await api(`/cars/${id}`, { method: 'DELETE' });
      navigate('/', true);
    } catch (err) {
      setError(err.message);
    }
  };

  if (!car) {
    return (
      <main className="page state">
        {error ? <><p className="error">{error}</p><Link to="/" className="button secondary">返回我的馆藏</Link></> : <p className="muted">正在打开展厅…</p>}
      </main>
    );
  }

  return (
    <main className="page exhibition">
      <div className="showcase">
        <div className="showcase-inner">
          <header className="exhibit-head">
            <Link to="/" className="back">← 返回我的馆藏</Link>
            <div className="exhibit-title">
              <p className="eyebrow">{car.brand}</p>
              <h1>{car.model}</h1>
              <p className="years">{yearText(car.yearStart, car.yearEnd)}</p>
            </div>
          </header>

          <Gallery car={car} />
        </div>
      </div>

      <div className="exhibit-body">
        <section className="history">
          <h2>车型通史</h2>
          <p className="prose">{car.history}</p>
          <p className="disclaimer">
            {car.historySource === 'owner' ? '此介绍由车主编辑，内容可能存在误差，仅供参考。' : '历史介绍由系统整理，可能存在误差，仅供参考。'}
          </p>
          <Editor
            initial={car.historySource === 'none' ? '' : car.history}
            onSave={(history) => patch({ history })}
            render={(v, set) => (
              <label>车型通史<textarea rows={7} maxLength={3000} required value={v} onChange={(e) => set(e.target.value)} /></label>
            )}
          />
        </section>

        <section className="label-card">
          <h2>车主备注</h2>
          <dl>
            <div><dt>配置</dt><dd>{car.trimPending ? <span className="pending">待确认</span> : car.trim}</dd></div>
            <div><dt>购车年份</dt><dd>{car.owner.purchaseYear || '未填写'}</dd></div>
            <div><dt>颜色</dt><dd>{car.owner.color || '未填写'}</dd></div>
          </dl>
          <p className="prose notes">{car.owner.notes || '尚未留下备注。'}</p>
          <Editor
            initial={{ owner: car.owner, trim: car.trim }}
            onSave={({ owner, trim }) => patch({ owner, trim })}
            render={(v, set) => (
              <div className="fields">
                <label>配置<input maxLength={60} value={v.trim} onChange={(e) => set({ ...v, trim: e.target.value })} placeholder="留空则标为待确认" /></label>
                <OwnerFields value={v.owner} onChange={(owner) => set({ ...v, owner })} />
              </div>
            )}
          />
        </section>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      <div className="exhibit-foot">
        <button type="button" className="linkish danger" onClick={remove}>移出馆藏</button>
      </div>
    </main>
  );
}
