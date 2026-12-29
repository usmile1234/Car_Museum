import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api.js';
import Login from './Login.jsx';
import Collection from './Collection.jsx';
import Upload from './Upload.jsx';
import Confirm from './Confirm.jsx';
import Exhibition from './Exhibition.jsx';
import { Link, navigate } from './router.jsx';
import './styles.css';

function App() {
  const [path, setPath] = useState(window.location.pathname);
  const [session, setSession] = useState(undefined);
  const [bootError, setBootError] = useState('');

  const loadSession = useCallback(async () => {
    try {
      setSession(await api('/me'));
      setBootError('');
    } catch (err) {
      if (err.status === 401) setSession(null);
      else setBootError(err.message);
    }
  }, []);

  useEffect(() => {
    loadSession();
    const onNav = () => {
      setPath(window.location.pathname);
      window.scrollTo(0, 0);
    };
    const onLogout = () => setSession(null);
    window.addEventListener('popstate', onNav);
    window.addEventListener('museum:navigate', onNav);
    window.addEventListener('museum:logout', onLogout);
    return () => {
      window.removeEventListener('popstate', onNav);
      window.removeEventListener('museum:navigate', onNav);
      window.removeEventListener('museum:logout', onLogout);
    };
  }, [loadSession]);

  if (bootError) return <main className="center"><p className="error">{bootError}</p></main>;
  if (session === undefined) return <main className="center"><p className="muted">正在进入展馆…</p></main>;
  if (session === null) return <Login onLogin={loadSession} />;

  const logout = async () => {
    await api('/logout', { method: 'POST' }).catch(() => {});
    setSession(null);
    navigate('/', true);
  };

  let page;
  let m;
  if (path === '/upload') page = <Upload recognitionAvailable={session.recognitionAvailable} />;
  else if ((m = path.match(/^\/confirm\/([\w-]+)$/))) page = <Confirm key={m[1]} id={m[1]} recognitionAvailable={session.recognitionAvailable} />;
  else if ((m = path.match(/^\/cars\/([\w-]+)$/))) page = <Exhibition key={m[1]} id={m[1]} />;
  else if (path === '/') page = <Collection />;
  else page = <main className="page"><p>这里没有展厅。</p><Link to="/">返回我的馆藏</Link></main>;

  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">汽车个人博物馆</Link>
        <nav>
          <Link to="/">我的馆藏</Link>
          <Link to="/upload">入藏新车</Link>
          <button type="button" className="linkish" onClick={logout}>退出</button>
        </nav>
      </header>
      {page}
      <footer className="footer">仅本人可见的私人馆藏</footer>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
