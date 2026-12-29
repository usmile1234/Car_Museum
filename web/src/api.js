export async function api(path, { method = 'GET', body } = {}) {
  const isForm = body instanceof FormData;
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
  } catch {
    throw new Error('无法连接服务器，请确认本地服务正在运行。');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/login' && path !== '/me') window.dispatchEvent(new Event('museum:logout'));
    const err = new Error(data.error || '请求失败，请稍后再试。');
    err.status = res.status;
    throw err;
  }
  return data;
}

export const yearText = (start, end) => (start === end ? `${start}` : `${start}–${end}`);
