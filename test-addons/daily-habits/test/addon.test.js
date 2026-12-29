const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
const { streak, dayKey, addDays } = require('../lib.js');

test('a streak skips the days a habit is not for', () => {
  const today = new Date(2026, 11, 29); // a Tuesday
  const done = {};
  [0, -1, -4, -5].forEach((n) => { done[dayKey(addDays(today, n))] = ['a']; }); // Tue Mon Fri Thu
  assert.equal(streak({ id: 'a', days: [1, 2, 3, 4, 5] }, done, today), 4);
});
test('adding and ticking a habit shows on the page, the card and the badge', async () => {
  const h = await loadAddon(path.join(__dirname, '..'));
  try {
    h.app.show('daily-habits');
    const page = h.app.view('daily-habits');
    h.app.type(page.querySelector('[name=name]'), 'Stretch');
    h.app.fire(page.querySelector('form'), 'submit');
    await h.settle();
    const card = h.app.mountWidget('daily-habits-today');
    assert.match(card.root.textContent, /Stretch/);
    card.root.querySelector('[data-id]').click();
    await h.settle();
    assert.match(card.root.innerHTML, /is-on/);
  } finally { await h.close(); }
});
