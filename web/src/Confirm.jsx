import { useCallback, useEffect, useRef, useState } from 'react';
import { api, yearText } from './api.js';
import { Link, navigate } from './router.jsx';
import { OwnerFields } from './OwnerFields.jsx';

const EMPTY = { brand: '', model: '', yearStart: '', yearEnd: '', trim: '' };

function noticeText(result, available) {
  if (!available) return '识别暂不可用：服务器未配置视觉模型密钥。请手动填写车辆信息。';
  if (!result) return '识别服务没有响应，可以重试或手动填写车辆信息。';
  if (result.status === 'unavailable') return '识别服务现已可用，可以重新识别或手动填写车辆信息。';
  if (result.status === 'empty') return '没有在照片中识别出汽车，可以重试或手动填写车辆信息。';
  return result.message;
}

function Pending({ show }) {
  return show ? <span className="pending">待确认</span> : null;
}

export default function Confirm({ id, recognitionAvailable }) {
  const [draft, setDraft] = useState(null);
  const [recognizing, setRecognizing] = useState(false);
  const [candidateIndex, setCandidateIndex] = useState(-1);
  const [form, setForm] = useState(EMPTY);
  const [touched, setTouched] = useState(new Set());
  const [owner, setOwner] = useState({ purchaseYear: '', color: '', notes: '' });
  const [error, setError] = useState('');
  const [fatal, setFatal] = useState('');
  const [saving, setSaving] = useState(false);
  const started = useRef(false);
  const mounted = useRef(true);

  const choose = useCallback((c, index) => {
    setCandidateIndex(index);
    setTouched(new Set());
    setForm({ brand: c.brand, model: c.model, yearStart: c.yearStart ?? '', yearEnd: c.yearEnd ?? '', trim: c.trim });
  }, []);

  const apply = useCallback((d) => {
    setDraft(d);
    const first = d.recognition?.candidates?.[0];
    if (first) choose(first, 0);
    else setCandidateIndex(-1);
  }, [choose]);

  const waitForRecognition = useCallback(async () => {
    setRecognizing(true);
    setError('');
    try {
      while (true) {
        await new Promise((r) => setTimeout(r, 1000));
        if (!mounted.current) return;
        const d = await api(`/drafts/${id}`);
        if (!mounted.current) return;
        if (!d.recognizing) {
          apply(d);
          return;
        }
      }
    } catch (err) {
      if (mounted.current) (err.status === 404 ? setFatal : setError)(err.message);
    } finally {
      if (mounted.current) setRecognizing(false);
    }
  }, [id, apply]);

  const recognize = useCallback(async () => {
    setRecognizing(true);
    setError('');
    try {
      apply(await api(`/drafts/${id}/recognize`, { method: 'POST' }));
    } catch (err) {
      if (err.status === 409) return await waitForRecognition();
      setError(err.message);
    } finally {
      setRecognizing(false);
    }
  }, [id, apply, waitForRecognition]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api(`/drafts/${id}`)
      .then((d) => {
        setDraft(d);
        if (d.recognizing) waitForRecognition();
        else if (d.recognition) apply(d);
        else recognize();
      })
      .catch((err) => setFatal(err.message));
  }, [id, apply, recognize, waitForRecognition]);

  if (fatal) return <main className="page narrow state"><p className="error">{fatal}</p><Link to="/upload" className="button secondary">重新上传</Link></main>;
  if (!draft) return <main className="page narrow"><p className="muted">加载中…</p></main>;

  const result = draft.recognition;
  const candidates = result?.candidates || [];
  const chosen = candidates[candidateIndex];
  const isPending = (field) => Boolean(chosen?.uncertainFields.includes(field)) && !touched.has(field);

  const edit = (key, field = key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setTouched((t) => new Set(t).add(field));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (Number(form.yearEnd) < Number(form.yearStart)) return setError('结束年份不能早于起始年份。');
    setSaving(true);
    setError('');
    try {
      const car = await api(`/drafts/${id}/confirm`, {
        method: 'POST',
        body: {
          ...form,
          yearStart: Number(form.yearStart),
          yearEnd: Number(form.yearEnd),
          candidateIndex,
          owner,
          confirmed: true,
        },
      });
      navigate(`/cars/${car.id}`, true);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  const cancel = async () => {
    await api(`/drafts/${id}`, { method: 'DELETE' }).catch(() => {});
    navigate('/upload', true);
  };

  const maxYear = new Date().getFullYear() + 2;

  return (
    <main className="page narrow confirm">
      <header className="intro">
        <p className="eyebrow">入藏 · 第二步</p>
        <h1>确认车辆信息</h1>
        <p className="lead">核对或修改下方信息，确认后才会正式入库。</p>
      </header>
      <ul className="strip">
        {draft.photos.map((p, i) => <li key={p.id}><img src={p.url} alt={`第 ${i + 1} 张照片`} /><span>{p.category}</span></li>)}
      </ul>

      {recognizing && <p className="notice loading" role="status">{recognitionAvailable ? '正在识别车辆，请稍候…' : '正在检查识别服务…'}</p>}
      {!recognizing && result?.status !== 'ok' && (
        <div className="notice" role="status">
          <p>{noticeText(result, recognitionAvailable)}</p>
          {recognitionAvailable && <button type="button" className="secondary" onClick={recognize}>重新识别</button>}
        </div>
      )}
      {!recognizing && candidates.length > 0 && (
        <section className="candidates" aria-label="识别候选">
          <h2>识别候选</h2>
          <div className="candidate-list">
            {candidates.map((c, i) => (
              <button type="button" key={i} className={`candidate${i === candidateIndex ? ' selected' : ''}`} aria-pressed={i === candidateIndex} onClick={() => choose(c, i)}>
                <strong>{c.brand || '未知品牌'} {c.model || '未知车型'}</strong>
                <span>{c.yearStart ? yearText(c.yearStart, c.yearEnd) : '年份待确认'}</span>
                <span>{c.trim ? `配置：${c.trim}${c.uncertainFields.includes('trim') ? '（待确认）' : ''}` : '配置待确认'}</span>
                <span className="muted confidence" style={{ '--level': `${c.confidence}%` }}>把握 {c.confidence}%</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <form className="panel" onSubmit={submit}>
        <fieldset disabled={recognizing || saving} className="fields">
          <div className="row">
            <label>
              <span>品牌 <Pending show={isPending('brand')} /></span>
              <input value={form.brand} onChange={edit('brand')} maxLength={40} required placeholder="如 保时捷" />
            </label>
            <label>
              <span>车型 <Pending show={isPending('model')} /></span>
              <input value={form.model} onChange={edit('model')} maxLength={60} required placeholder="如 911" />
            </label>
          </div>
          <div className="group">
            <span className="group-label">年份区间 <Pending show={isPending('yearRange')} /></span>
            <div className="row">
              <input type="number" aria-label="起始年份" min="1885" max={maxYear} value={form.yearStart} onChange={edit('yearStart', 'yearRange')} required placeholder="起始年份" />
              <input type="number" aria-label="结束年份" min="1885" max={maxYear} value={form.yearEnd} onChange={edit('yearEnd', 'yearRange')} required placeholder="结束年份" />
            </div>
          </div>
          <label>
            <span>配置 <Pending show={isPending('trim')} /></span>
            <input value={form.trim} onChange={edit('trim')} maxLength={60} placeholder="选填，留空则在展厅中标为待确认" />
          </label>

          <h2 className="section-title">车主备注</h2>
          <OwnerFields value={owner} onChange={setOwner} />

          {error && <p className="error" role="alert">{error}</p>}
          <div className="actions">
            <button className="primary">{saving ? '入库中…' : '确认并入库'}</button>
            <button type="button" className="linkish" onClick={cancel}>放弃并重新上传</button>
          </div>
        </fieldset>
      </form>
    </main>
  );
}
