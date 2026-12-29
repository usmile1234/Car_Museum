import { useEffect, useState } from 'react';
import { api, yearText } from './api.js';
import { Link } from './router.jsx';

export default function Collection() {
  const [cars, setCars] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/cars').then((d) => setCars(d.cars)).catch((e) => setError(e.message));
  }, []);

  return (
    <main className="page">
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
      {cars?.length === 0 && (
        <div className="empty">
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
