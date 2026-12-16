const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { loadAddon } = require(process.env.PKADDON_HARNESS);

test('a CSV becomes a deck with hints, and the hint field edits them', async () => {
  const h = await loadAddon(path.join(__dirname, '..'));
  try {
    const csv = 'question,answer,hint\n"What is 2,5 + 2,5?",5,"add the ""halves"""\nEmpty,,\n';
    const res = await h.main.importers.get('csv').run({ files: [{ name: 'maths.csv', path: 'maths.csv', bytes: Buffer.from(csv) }], target: { notebookId: null } });
    assert.strictEqual(res.success, true, res.message);
    const deck = h.deckList.find((d) => d.title === 'maths');
    assert.strictEqual(deck.cards.length, 2);
    assert.strictEqual(deck.cards[0].prompt, 'What is 2,5 + 2,5?');
    assert.strictEqual(deck.cards[0].ext['csv-deck-import'].hint, 'add the "halves"');

    const [ext] = h.app.cardExtensions;
    const el = h.app.document.createElement('div');
    ext.def.editor.render(el);
    ext.def.editor.populate(deck.cards[0]);
    assert.strictEqual(ext.def.editor.collect().ext.hint, 'add the "halves"');
    assert.strictEqual(ext.def.print(deck.cards[0])[0].text, 'Hint: add the "halves"');
    assert.strictEqual(ext.def.print(deck.cards[1]), null);
    assert.deepStrictEqual(h.problems.filter((p) => p.level === 'error'), []);
  } finally {
    await h.close();
  }
});
