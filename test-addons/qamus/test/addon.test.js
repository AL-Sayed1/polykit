const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
test('finds words in both languages and in their other forms', async () => {
  const h = await loadAddon(path.join(__dirname, '..'));
  try {
    assert.equal((await h.invoke('exact', 'Hypotheses'))?.en ?? 'none', 'none');
    assert.equal((await h.invoke('exact', 'required')).en, 'require');
    assert.equal((await h.invoke('find', 'شبكة'))[0].en, 'subnet');
    assert.equal((await h.invoke('save', { en: 'query', ar: 'استعلام' })).success, true);
  } finally { await h.close(); }
});
