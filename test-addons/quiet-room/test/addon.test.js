const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
test('has its button', async () => {
  const h = await loadAddon(path.join(__dirname, '..'));
  try { assert.equal(h.topbarButtons().length, 1); } finally { await h.close(); }
});
