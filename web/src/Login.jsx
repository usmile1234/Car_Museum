import { useState } from 'react';
import { api } from './api.js';
import { CarSketch, Emblem } from './Decor.jsx';

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/login', { method: 'POST', body: { username: username.trim(), password } });
      await onLogin();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <div className="login-intro">
        <Emblem />
        <div className="login-copy">
          <p className="eyebrow">私人展馆</p>
          <h1>汽车个人博物馆</h1>
          <p className="lead">把陪伴过你的车，安静地挂在一面白墙上。</p>
        </div>
        <CarSketch />
      </div>
      <div className="login-side">
        <form className="login-form" onSubmit={submit}>
          <h2>登录展馆</h2>
          <label>
            用户名
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
          </label>
          <label>
            密码
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? '登录中…' : '进入展馆'}</button>
          <div className="demo">
            <p>本地演示账号：demo　密码：museum123</p>
            <button type="button" className="linkish" onClick={() => { setUsername('demo'); setPassword('museum123'); setError(''); }}>填入演示账号</button>
          </div>
        </form>
      </div>
    </main>
  );
}
