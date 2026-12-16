const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { loadAddon } = require(process.env.PKADDON_HARNESS);

test('the block draws, prints, suggests and is made from selected text', async () => {
  const h = await loadAddon(path.join(__dirname, '..'));
  try {
    const block = h.app.blocks.get('chart-block:chart');
    const el = h.app.document.createElement('div');
    block.render(el, 'Mon: 3\n<b>: 5\nnot a row');
    assert.match(el.innerHTML, /<svg/);
    assert.doesNotMatch(el.innerHTML, /<b>/);
    assert.match(block.print('Mon: 3')[0].svg, /^<svg/);
    assert.strictEqual(block.print('nothing'), null);
    assert.strictEqual(h.app.suggestions[0].items('tu')[0].text, 'Tuesday: ');

    const note = await h.app.api.notes.create({ title: 'Week', markdown: 'Hours' });
    const [action] = h.app.actions;
    assert.strictEqual(action.when({ kind: 'selection', ids: [note.id], text: 'Mon: 3\nTue: 4' }), true);
    await action.run({ kind: 'selection', ids: [note.id], text: 'Mon: 3\nTue: 4' });
    assert.match((await h.app.api.notes.read(note.id)).markdown, /```chart-block:chart\nMon: 3\nTue: 4\n```/);
    assert.deepStrictEqual(h.problems.filter((p) => p.level === 'error'), []);
  } finally {
    await h.close();
  }
});
