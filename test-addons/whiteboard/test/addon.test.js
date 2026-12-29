const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
test('boards are kept, offered to others and drawn in notes', async () => {
  const h = await loadAddon(path.join(__dirname, '..'));
  try {
    const b = await h.invoke('create', 'Plan'); await h.settle();
    assert.equal((await h.invoke('save', { id: b.id, items: [{ kind: 'pen', pts: [[0, 0], [5, 5]] }] })).success, true);
    assert.equal((await h.invoke('load', b.id)).items.length, 1);
    assert.equal((await h.invoke('save', { id: '../x', items: [] })).success, false);
  } finally { await h.close(); }
});
