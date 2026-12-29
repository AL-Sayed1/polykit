'use strict';
const { dayKey, isFor, streak } = require('./lib.js');

let timer = null;
let state = { habits: [], done: {} };

exports.activate = async (api) => {
  const load = () => { state = api.data.readJson('habits.json', { habits: [], done: {} }); };
  const save = () => { api.data.writeJson('habits.json', state); api.emit('changed', view()); };
  const view = () => ({
    habits: state.habits.map((h) => ({ ...h, streak: streak(h, state.done) })),
    done: state.done,
  });
  load();

  api.ipc.handle('get', () => view());
  api.ipc.handle('add', ({ name, color, days, at }) => {
    const title = String(name || '').trim().slice(0, 60);
    if (!title) return { success: false, message: 'Give the habit a name.' };
    state.habits.push({ id: `h${Date.now().toString(36)}`, name: title, color, days: days || [], at: at || '' });
    save();
    return { success: true };
  });
  api.ipc.handle('remove', (id) => { state.habits = state.habits.filter((h) => h.id !== id); save(); return { success: true }; });
  api.ipc.handle('tick', ({ id, day }) => {
    const list = state.done[day] || [];
    state.done[day] = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    if (!state.done[day].length) delete state.done[day];
    save();
    return { success: true };
  });

  // Reminders. PolyKit cannot take "tell me at 18:00", so look every half minute while it runs.
  let lastDay = dayKey(new Date());
  const look = () => {
    const now = new Date();
    const today = dayKey(now);
    const time = now.toTimeString().slice(0, 5);
    if (today !== lastDay) { lastDay = today; api.emit('changed', view()); }
    for (const h of state.habits) {
      if (!h.at || h.at > time || !isFor(h, now) || state.done[today]?.includes(h.id)) continue;
      api.notify(h.name, `Time for it. ${streak(h, state.done)} days in a row so far.`, { category: 'nudge', once: `${h.id}:${today}`, onClick: () => api.emit('open') });
    }
  };
  timer = setInterval(look, 30000);
  timer.unref?.();
  look();

  api.data.onArrive(() => () => { load(); api.emit('changed', view()); });
};

exports.deactivate = async () => { clearInterval(timer); };
