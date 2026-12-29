'use strict';
let stop = () => {};
exports.activate = async (api) => {
  let live = null; let online = false; let mine = []; let again = null; let ended = false;
  const site = () => api.secrets.get('site');
  const ask = async (path, opts = {}) => {
    const res = await fetch(site() + path, { ...opts, signal: AbortSignal.timeout(10000), headers: { 'content-type': 'application/json', authorization: `Bearer ${api.secrets.get('token')}` }, body: opts.body && JSON.stringify(opts.body) });
    const out = await res.json();
    if (res.status === 401) { api.secrets.set('token', null); state(false); }
    if (!res.ok) throw new Error(out.message);
    return out;
  };
  const state = (on) => { online = on; api.emit('state', { on, name: api.secrets.get('name'), signedIn: !!api.secrets.get('token') }); };
  const loadMine = async () => { const now = new Date(); mine = (await ask(`/bookings?from=${now.toISOString()}&to=${new Date(+now + 14 * 864e5).toISOString()}`)).filter((b) => b.mine); api.emit('mine', mine); };

  async function listen() {
    clearTimeout(again); live?.abort(); if (ended || !api.secrets.get('token')) return;
    live = new AbortController(); const me = live;
    try {
      const res = await fetch(`${site()}/live`, { headers: { authorization: `Bearer ${api.secrets.get('token')}` }, signal: me.signal });
      if (!res.ok) throw new Error('refused');
      state(true); await loadMine();
      for await (const part of res.body) { if (String(Buffer.from(part)).includes('data:')) { await loadMine(); api.emit('news'); } }
      throw new Error('ended');
    } catch { if (me === live && !ended) { state(false); again = setTimeout(listen, 15000); again.unref?.(); } }
  }

  api.ipc.handle('state', () => ({ on: online, name: api.secrets.get('name'), signedIn: !!api.secrets.get('token'), mine }));
  api.ipc.handle('signIn', async ({ url, card, pin }) => {
    const base = String(url).replace(/\/+$/, '');
    const res = await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ card, pin }), signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (!res) return { success: false, message: 'Your makerspace does not answer. Is the address right?' };
    const out = await res.json(); if (!res.ok) return { success: false, message: out.message };
    api.log.redact(out.token); api.secrets.set('site', base); api.secrets.set('token', out.token); api.secrets.set('name', out.name);
    listen(); return { success: true };
  });
  const signOut = () => { live?.abort(); api.secrets.clear(); mine = []; state(false); api.emit('mine', mine); };
  api.ipc.handle('signOut', signOut); api.onSignOut(signOut);
  api.ipc.handle('things', () => ask('/things'));
  api.ipc.handle('bookings', ({ from, to }) => ask(`/bookings?from=${from}&to=${to}`));
  api.ipc.handle('book', async (b) => { await ask('/bookings', { method: 'POST', body: b }); return { success: true }; });
  api.ipc.handle('cancel', async (id) => { await ask(`/bookings/${id}`, { method: 'DELETE' }); return { success: true }; });

  api.notifier.addSource({ id: 'soon', check: async ({ now }) => mine.filter((b) => { const m = (new Date(b.start) - now) / 60000; return m > 0 && m <= 15; }).map((b) => ({ key: `b${b.id}`, title: 'Your booking starts soon', body: new Date(b.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })) });
  api.links.handle(({ path }) => { api.emit('goto', path); });
  listen();
  stop = () => { ended = true; clearTimeout(again); live?.abort(); };
};
exports.deactivate = async () => stop();
