const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os');
const path = require('node:path');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
test('two people share a board through a folder', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-'));
  fs.writeFileSync(path.join(dir, 'crew-noor.json'), JSON.stringify({ who: 'Noor', cards: [{ id: 'c1', title: 'Write the introduction', who: 'Sam', by: 'Noor', lane: 'todo', at: '2026-12-29T08:00:00Z' }] }));
  const h = await loadAddon(path.join(__dirname, '..'), { settings: { folder: dir, me: 'Sam' } });
  try {
    await h.settle();
    const t = h.app.api.tasks.list().find((x) => x.title === 'Write the introduction');
    assert.ok(t, 'my card became a task');
    assert.match(h.app.view('crew-board').textContent, /Write the introduction/);
  } finally { await h.close(); fs.rmSync(dir, { recursive: true }); }
});
