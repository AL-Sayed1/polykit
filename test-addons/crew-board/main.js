'use strict';
const fs = require('fs');
const path = require('path');
let timer = null;
exports.activate = async (api) => {
  // One file per person in the shared folder, so nobody writes over anybody. The newest version of a card wins.
  let folder = api.settings.get().folder || ''; let me = api.settings.get().me || ''; let seen = '';
  const file = (who) => path.join(folder, `crew-${who.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}.json`);
  const readAll = () => {
    if (!folder || !fs.existsSync(folder)) return { cards: [], people: [] };
    const cards = new Map(); const people = new Set(me ? [me] : []);
    for (const f of fs.readdirSync(folder).filter((x) => /^crew-.*\.json$/.test(x))) {
      try { const d = JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8')); people.add(d.who); for (const c of d.cards) { const old = cards.get(c.id); if (!old || old.at < c.at) cards.set(c.id, c); } } catch { api.log.warn('unreadable board file', f); }
    }
    return { cards: [...cards.values()].filter((c) => !c.gone), people: [...people].filter(Boolean).sort() };
  };
  const put = (card) => { const f = file(me); let d = { who: me, cards: [] }; try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* first card */ } d.cards = [...d.cards.filter((c) => c.id !== card.id), card]; fs.writeFileSync(`${f}.new`, JSON.stringify(d)); fs.renameSync(`${f}.new`, f); };

  // My cards are tasks too. ext says which card a task is.
  async function follow() {
    const { cards } = readAll(); const tasks = await Promise.all(api.tasks.list().map((t) => api.tasks.read(t.id)));
    const byCard = new Map(tasks.filter((t) => t?.ext?.['crew-board']?.card).map((t) => [t.ext['crew-board'].card, t]));
    for (const c of cards) {
      const t = byCard.get(c.id); const mine = c.who === me;
      if (mine && !t && c.lane !== 'done') { await api.tasks.create({ title: c.title, dueDate: c.due || '', notes: c.notes || '', ext: { card: c.id } }); if (c.by !== me) api.notify('A card is yours', c.title, { category: 'yours', once: `${c.id}:${me}` }); }
      if (mine && t && (t.title !== c.title || t.dueDate !== (c.due || '') || t.completed !== (c.lane === 'done'))) await api.tasks.update(t.id, { title: c.title, dueDate: c.due || '', completed: c.lane === 'done' }, { expectedRevision: t.rev });
      if (!mine && t) await api.tasks.remove(t.id);
    }
  }
  const news = async () => { const now = readAll(); const s = JSON.stringify(now); if (s === seen) return; seen = s; api.emit('board', { ...now, me, folder }); await follow().catch((e) => api.log.warn(e.message)); };

  api.ipc.handle('get', () => ({ ...readAll(), me, folder }));
  api.ipc.handle('setup', async ({ name }) => { const r = await api.electron.dialog.showOpenDialog({ title: 'The folder your group shares', properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return { success: false }; folder = r.filePaths[0]; me = String(name).trim().slice(0, 40); api.settings.set({ folder, me }); await news(); return { success: true }; });
  api.ipc.handle('put', async (c) => { if (!folder || !me) return { success: false, message: 'Pick your shared folder first.' }; put({ ...c, id: c.id || `c${Date.now().toString(36)}`, by: c.by || me, at: new Date().toISOString() }); await news(); return { success: true }; });
  api.tasks.onChange(async (ch) => { if (ch.origin === `addon:${api.id}` || !me) return; const t = await api.tasks.read(ch.id).catch(() => null); const card = t?.ext?.['crew-board']?.card && readAll().cards.find((c) => c.id === t.ext['crew-board'].card); if (card && (card.lane === 'done') !== t.completed) { put({ ...card, lane: t.completed ? 'done' : 'doing', at: new Date().toISOString() }); news(); } });
  timer = setInterval(news, 5000); timer.unref?.(); await news();
};
exports.deactivate = async () => clearInterval(timer);
