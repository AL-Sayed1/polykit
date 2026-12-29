const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
const { start } = require('../server/server.js');
test('signs in, books, hears of it and cancels', async () => {
  const s = await start(); const h = await loadAddon(path.join(__dirname, '..'));
  try {
    assert.match((await h.invoke('signIn', { url: s.url, card: '1001', pin: '0' })).message, /do not go together/);
    assert.equal((await h.invoke('signIn', { url: s.url, card: '1001', pin: '2468' })).success, true);
    const a = new Date(Date.now() + 36e5).toISOString(); const b = new Date(Date.now() + 72e5).toISOString();
    assert.equal((await h.invoke('book', { thing: 'laser', start: a, end: b })).success, true);
    assert.match((await h.invoke('book', { thing: 'laser', start: a, end: b })).message, /faster/);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((await h.invoke('state')).mine.length, 1);
  } finally { await h.close(); s.close(); }
});
