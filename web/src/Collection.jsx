import { useEffect, useState } from 'react';
import { api, yearText } from './api.js';
import { Link } from './router.jsx';
import { CarSketch } from './Decor.jsx';

export default function Collection() {
  const [cars, setCars] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api('/cars'), api('/drafts')])
      .then(([c, d]) => {
        setCars(c.cars);
        setDrafts(d.drafts);
      })
      .catch((e) => setError(e.message));
  }, []);

  const discard = async (draftId) => {
    if (!window.confirm('确定放弃这份待确认的档案吗？已上传的照片也会被删除。')) return;
    try {
      await api(`/drafts/${draftId}`, { method: 'DELETE' });
      setDrafts((list) => list.filter((d) => d.id !== draftId));
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <main className="page collection">
      <div className="page-head">
        <div>
          <p className="eyebrow">常设展</p>
          <h1>我的馆藏</h1>
          {cars && <p className="muted">共 {cars.length} 件展品</p>}
        </div>
        {cars?.length > 0 && <Link to="/upload" className="button primary">入藏新车</Link>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!cars && !error && <p className="muted">正在整理馆藏…</p>}
      {drafts.length > 0 && (
        <section className="pending-drafts" aria-label="待确认的档案">
          <h2>待确认的档案</h2>
          <ul>
            {drafts.map((d) => {
              const cover = d.photos.find((p) => p.category === '外观') || d.photos[0];
              const guess = d.recognition?.candidates?.[0];
              const title = guess ? `${guess.brand} ${guess.model}`.trim() : '尚未确认的车辆';
              return (
                <li key={d.id}>
                  <img src={cover.url} alt={title} />
                  <div className="draft-info">
                    <strong>{title}</strong>
                    <p className="muted">{d.photos.length} 张照片 · 上传于 {new Date(d.createdAt).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })}</p>
                  </div>
                  <div className="draft-actions">
                    <Link to={`/confirm/${d.id}`} className="button secondary">继续确认</Link>
                    <button type="button" className="linkish danger" onClick={() => discard(d.id)}>放弃</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {cars?.length === 0 && (
        <div className="empty">
          <CarSketch />
          <p>墙上还空着。上传几张车的照片，为它布置第一间展厅。</p>
          <Link to="/upload" className="button primary">入藏第一辆车</Link>
        </div>
      )}
      {cars?.length > 0 && (
        <ul className="grid">
          {cars.map((car, i) => {
            const cover = car.photos.find((p) => p.category === '外观') || car.photos[0];
            return (
              <li key={car.id}>
                <Link to={`/cars/${car.id}`} className="card">
                  <div className="frame">
                    <img src={cover.url} alt={`${car.brand} ${car.model}`} loading="lazy" />
                  </div>
                  <div className="placard">
                    <span className="index">No. {String(cars.length - i).padStart(2, '0')}</span>
                    <h2>{car.brand} {car.model}</h2>
                    <p className="muted">{yearText(car.yearStart, car.yearEnd)}{car.owner.color ? ` · ${car.owner.color}` : ''} · {car.photos.length} 张照片</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
