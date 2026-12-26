'use strict';

// Study Hub → Import → Paste or open a list: what counts as a card, and where the cards go.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseCards, toCards, decodeText, MAX_CARDS } = require('../../src/services/study/textImport');
const { cardFingerprint } = require('../../src/services/study/questionTypes/dedup');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');

const pairs = (text, opts) => parseCards(text, opts).rows.map((r) => [r.front, r.back]);

test('finds the separator, and tab wins a tie', () => {
  const list = (sep) => `cat${sep}a small animal\ndog${sep}a loyal one\nbat${sep}flies`;
  for (const [sep, name] of [['\t', 'tab'], [',', 'comma'], [';', 'semicolon'], [' - ', 'dash'], [' – ', 'dash']]) {
    const res = parseCards(list(sep));
    assert.equal(res.separator, name);
    assert.deepEqual(res.rows[0], { front: 'cat', back: 'a small animal', tags: [] });
    assert.equal(res.rows.length, 3);
  }
  assert.equal(parseCards('a\tone, two\nb\tthree, four').separator, 'tab');
  assert.equal(parseCards('osmosis - water moving, through a membrane').separator, 'dash');
  assert.equal(parseCards('Cold War,1947 - 1991').separator, 'comma');
  assert.deepEqual(pairs('well-known - famous - and liked\nshy - quiet'), [['well-known', 'famous - and liked'], ['shy', 'quiet']]);
  assert.deepEqual(pairs('a,b;c', { separator: 'semicolon' }), [['a,b', 'c']], 'a choice is not second-guessed');
});

test('a Quizlet export pasted as it is', () => {
  const text = 'la casa\tthe house\r\nel perro\tthe "good" dog\r\n"hola"\t"hi" or "hello"\r\n';
  assert.deepEqual(pairs(text), [['la casa', 'the house'], ['el perro', 'the "good" dog'], ['hola', '"hi" or "hello"']]);
});

test('spreadsheet quoting: separators, line breaks and doubled quotes inside a cell', () => {
  const csv = 'term,definition\r\n"Paris, France","The capital\r\nof ""France"""\r\nRome,Italy\r\n';
  assert.deepEqual(pairs(csv), [['Paris, France', 'The capital\nof "France"'], ['Rome', 'Italy']]);
  assert.deepEqual(pairs('front,back,tags\nH2O,water,chem basics\n'), [['H2O', 'water']]);
  assert.deepEqual(parseCards('front,back,tags\nH2O,water,chem basics\n').rows[0].tags, ['chem', 'basics']);
  assert.deepEqual(pairs('dog,a pet, often loud\ncat,a pet'), [['dog', 'a pet, often loud'], ['cat', 'a pet']], 'a comma in the definition stays in it');
  assert.deepEqual(pairs('"open quote,rest\nnext,line'), [['"open quote', 'rest'], ['next', 'line']], 'a stray quote does not swallow the list');
});

test('a header row goes only when it is a known pair', () => {
  assert.deepEqual(pairs('Question,Answer\n1+1,2'), [['1+1', '2']]);
  assert.deepEqual(pairs('Capital,City\n1+1,2'), [['Capital', 'City'], ['1+1', '2']]);
});

test('lines without two sides are skipped and counted, blank ones are not', () => {
  const res = parseCards(`a\tb\n\n\tonly a back\nonly a front\t\nno separator\n${'x'.repeat(5001)}\ty\nc\td\n   \n`);
  assert.equal(res.rows.length, 2);
  assert.equal(res.skipped, 4);
  const many = parseCards(Array.from({ length: MAX_CARDS + 1 }, (_, i) => `f${i}\tb${i}`).join('\n'));
  assert.equal(many.tooMany, true);
  assert.deepEqual(parseCards('').rows, []);
});

test('reads the encodings spreadsheets and phones save', () => {
  const text = 'قطة\tcat\ncafé\tcoffee';
  assert.equal(decodeText(Buffer.from(text)), text);
  assert.equal(decodeText(Buffer.from(`\uFEFF${text}`)), text);
  assert.equal(decodeText(Buffer.from(`\uFEFF${text}`, 'utf16le')), text);
  assert.equal(decodeText(Buffer.from(`\uFEFF${text}`, 'utf16le').swap16()), text);
  assert.equal(decodeText(Buffer.from('caf\xe9,coffee', 'latin1')), 'café,coffee', 'what Excel calls CSV');
  assert.deepEqual(pairs(text)[0], ['قطة', 'cat']);
});

test('cards a deck already has are left out, in every script', () => {
  const { rows } = parseCards('猫\tcat\n犬\tdog\n猫\tcat\nbank\tmoney\nbank\triver side\n');
  const { cards, repeated } = toCards(rows, [{ prompt: ' 犬 ', answerText: 'DOG' }]);
  assert.deepEqual(cards.map((c) => [c.prompt, c.answerText]), [['猫', 'cat'], ['bank', 'money'], ['bank', 'river side']]);
  assert.equal(repeated, 2);
  // The comparison merged decks and quiz banks use had only Latin and Arabic letters, so all others looked alike.
  const fp = (prompt) => cardFingerprint({ type: 'flashcard', prompt });
  assert.notEqual(fp('猫'), fp('犬'));
  assert.notEqual(fp('Что такое клетка?'), fp('Что такое ядро?'));
  assert.notEqual(fp('≤'), fp('≥'));
  assert.equal(fp('What is  DNA?'), fp('what is dna'));
});

function app(t, files = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m141-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const store = new StudyDeckStore({ dataDir });
  const handlers = {};
  const checked = [];
  require('../../src/main/ipc/studyImport').register({
    ipcMain: { handle: (name, fn) => { handlers[name] = (...a) => fn({}, ...a); } },
    dialog: { showOpenDialog: async () => files.pick || { canceled: true } },
    studyDeckStore: store,
    getMainWindow: () => null,
    addonContent: { gateway: { has: () => true }, beforeUserSave: async (_, card) => { checked.push(card.prompt); return card; } },
  });
  return { store, dataDir, checked, call: (name, payload) => handlers[`studyImport:${name}`](payload) };
}

test('a list becomes a new deck, or goes into one', async (t) => {
  const { store, call, checked } = app(t);
  const made = await call('save', { text: 'a\tb\nc\td', title: 'Letters' });
  assert.equal(made.success, true, made.message);
  assert.equal(store.getDeck(made.deckId).cards.length, 2);
  assert.equal(store.getDeck(made.deckId).cards[0].type, 'flashcard');
  assert.deepEqual(checked, ['a', 'c'], 'addons that check cards see these too');
  const more = await call('save', { text: 'a\tb\ne\tf', deckId: made.deckId });
  assert.deepEqual([more.added, more.repeated, store.getDeck(made.deckId).cards.length], [1, 1, 3]);
  assert.match((await call('save', { text: 'a\tb', deckId: made.deckId })).message, /already has all/);
  assert.match((await call('save', { text: 'nothing here' })).message, /no cards/);
  assert.match((await call('save', { text: 'a\tb', deckId: 'gone' })).message, /no longer there/);
  assert.match((await call('preview', { text: 'x'.repeat(5 * 1024 * 1024 + 1) })).message, /larger than 5 MB/);
  assert.match((await call('preview', { text: 5 })).message, /Paste a list/);
  assert.equal(store.listDecks().length, 1);
});

test('a file is read by its name and never written', async (t) => {
  const files = {};
  const { dataDir, call } = app(t, files);
  assert.equal((await call('openFile')).canceled, true);
  const file = path.join(dataDir, 'Week 3.csv');
  fs.writeFileSync(file, 'term,definition\na,b');
  files.pick = { canceled: false, filePaths: [file] };
  const res = await call('openFile');
  assert.equal(res.name, 'Week 3');
  const shown = await call('preview', { text: res.text });
  assert.deepEqual([shown.count, shown.separator, shown.rows], [1, 'comma', [{ front: 'a', back: 'b', tags: [] }]]);
});
