'use strict';

// Printable deck: every question type prints, the question pages never give the answer away, and the
// export channel validates its input.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const Print = require('../../src/shared/deckPrintModel');
const { VALID_TYPES } = require('../../src/services/study/questionTypes');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const studyExport = require('../../src/main/ipc/studyExport');
const { CARDS, PIXEL } = require('../shared/deckCards');

function seedStore() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-deckpdf-'));
  const store = new StudyDeckStore({ dataDir });
  const cards = Object.entries(CARDS).map(([type, card]) => ({ type, ...card }));
  const deck = store.createDeck({ title: 'Networks: week 3?', courseCode: 'IT6001', cards });
  return { dataDir, store, deck, cleanup: () => fs.rmSync(dataDir, { recursive: true, force: true }) };
}

test('every question type has a printed question and an answer key entry', () => {
  const { store, deck, cleanup } = seedStore();
  try {
    assert.deepEqual(Object.keys(CARDS).sort(), [...VALID_TYPES].sort(), 'the fixture covers every type');
    assert.deepEqual(Object.keys(Print.LABELS).sort(), [...VALID_TYPES].sort());
    const model = Print.build(store.exportDeck(deck.id));
    assert.equal(model.title, 'Networks: week 3?');
    assert.equal(model.count, VALID_TYPES.size);
    for (const q of model.questions) {
      assert.ok(q.prompt || q.blocks.length, `${q.type} prints a question`);
      assert.ok(q.answer.length, `${q.type} has an answer`);
      assert.ok(JSON.stringify(q.answer).length > 20, `${q.type} answer is not empty: ${JSON.stringify(q.answer)}`);
    }
  } finally {
    cleanup();
  }
});

test('question pages do not give the answers away, and shuffles are stable', () => {
  const { store, deck, cleanup } = seedStore();
  try {
    const portable = store.exportDeck(deck.id);
    const model = Print.build(portable);
    assert.deepEqual(Print.build(portable), model, 'the same file every time');
    const of = (type) => model.questions.find((q) => q.type === type);
    const questions = JSON.stringify(model.questions.map(({ prompt, blocks }) => ({ prompt, blocks })));
    for (const secret of ['SECRET-flash', 'SECRET-short', 'SECRET-blank', 'SECRET-essay', 'SECRET-code', '4321']) {
      assert.ok(!questions.includes(secret), `${secret} is only in the key`);
      assert.ok(JSON.stringify(model.questions.map((q) => q.answer)).includes(secret), `${secret} is in the key`);
    }
    const order = of('ordering').blocks.find((b) => b.kind === 'options').items.map((i) => i.text);
    assert.notDeepEqual(order, ['first', 'second', 'third']);
    const match = of('match').blocks.find((b) => b.kind === 'match');
    assert.notDeepEqual(match.right.map((r) => r.text), ['80', '22', '53']);
    assert.deepEqual(of('ddmarker').blocks.find((b) => b.kind === 'figure').zones, [], 'marker zones stay in the key');
    assert.equal(of('ddmarker').answer[0].zones[0].label, 'Hub');
    assert.equal(of('calculated').prompt.text, 'Add 3 and 15');
    assert.match(of('calculated').answer[0].text, /^18\b/);
  } finally {
    cleanup();
  }
});

test('study:exportDeckPdf validates the id, honours cancel and prints stored pictures', async () => {
  const { dataDir, store, deck, cleanup } = seedStore();
  try {
    const media = store.saveMedia({ dataUrl: PIXEL });
    const pictured = store.createDeck({
      title: 'Pictures',
      cards: [{ type: 'flashcard', prompt: 'Look', prompt_html: `<p>Look <img src="${media.mediaId}"></p>`, answer_text: 'x' }],
    });
    assert.ok(studyExport.printableDeck(store, pictured.id).media[media.mediaId], 'pictures inside HTML travel too');

    let handler;
    let asked = 0;
    studyExport.register({
      ipcMain: { handle: (channel, fn) => { assert.equal(channel, 'study:exportDeckPdf'); handler = fn; } },
      dialog: { showSaveDialog: async () => { asked += 1; return { canceled: true }; } },
      BrowserWindow: class { constructor() { throw new Error('no window before a path is chosen'); } },
      studyDeckStore: store,
      store: { getDefaultDownloadsDir: () => dataDir },
      getMainWindow: () => null,
    });
    for (const bad of [undefined, 42, '../x', 'a'.repeat(81)]) {
      assert.deepEqual(await handler({}, bad), { success: false, message: 'Invalid deck id.' });
    }
    assert.equal((await handler({}, 'deck_missing')).success, false);
    assert.equal(asked, 0, 'no dialog for a deck that cannot be printed');
    assert.deepEqual(await handler({}, deck.id), { success: false, canceled: true });
  } finally {
    cleanup();
  }
});
