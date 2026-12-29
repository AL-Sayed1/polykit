'use strict';
const fs = require('fs');
exports.activate = async (api) => {
  const index = () => api.data.readJson('boards.json', []);
  const keep = (list) => { api.data.writeJson('boards.json', list); api.emit('boards', list); };
  const ok = (id) => /^b[a-z0-9]+$/.test(id);
  api.ipc.handle('list', index);
  api.ipc.handle('create', (title) => { const b = { id: `b${Date.now().toString(36)}`, title: String(title || 'Board').slice(0, 80), updatedAt: new Date().toISOString() }; api.data.writeJson(`${b.id}.json`, { items: [] }); keep([b, ...index()]); return b; });
  api.ipc.handle('load', (id) => (ok(id) ? api.data.readJson(`${id}.json`, null) : null));
  api.ipc.handle('save', ({ id, items }) => { if (!ok(id) || !index().some((b) => b.id === id)) return { success: false, message: 'That board is gone.' }; api.data.writeJson(`${id}.json`, { items }); keep(index().map((b) => (b.id === id ? { ...b, updatedAt: new Date().toISOString() } : b))); return { success: true }; });
  api.ipc.handle('rename', ({ id, title }) => { keep(index().map((b) => (b.id === id ? { ...b, title: String(title).slice(0, 80) } : b))); });
  api.ipc.handle('remove', (id) => { if (ok(id)) { api.data.deleteFile(`${id}.json`); keep(index().filter((b) => b.id !== id)); } });
  api.ipc.handle('picture', async ({ title, bytes }) => {
    const { dialog } = api.electron;
    const r = await dialog.showSaveDialog({ defaultPath: `${title}.png`, filters: [{ name: 'Picture', extensions: ['png'] }] });
    if (r.canceled) return { success: false };
    fs.writeFileSync(r.filePath, Buffer.from(bytes)); return { success: true };
  });
  api.links.handle(({ path }) => api.emit('goto', path.replace(/^\//, '')));
};
exports.deactivate = async () => {};
