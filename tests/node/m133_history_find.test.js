'use strict';

// Earlier versions of a note, the comparison between two of them, and find in a note.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { NotebookStore } = require('../../src/services/notebookStore');
const { expired, isCut } = require('../../src/services/notes/history');
const context = require('../../src/services/content/context');
const TextDiff = require('../../src/shared/textDiff');
const { hitsIn } = require('../../src/renderer/features/notebook/editor/find');
const { changeText, dayOf } = require('../../src/renderer/features/notebook/history');

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

function withStore(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-history-'));
  const clock = { at: new Date(2026, 4, 4, 9, 0, 0).getTime() };
  const store = new NotebookStore({ dataDir: dir, now: () => clock.at });
  const book = store.createNode({ kind: 'notebook', title: 'Biology' });
  const page = store.createNode({ kind: 'page', title: 'Cells', parentId: book.id, markdown: 'One line' });
  const write = (markdown, wait = MINUTE) => {
    clock.at += wait;
    return store.writePage({ id: page.id, markdown });
  };
  const texts = () => store.noteHistory({ id: page.id }).versions.map((v) => [store.readVersion({ id: page.id, version: v.version }).markdown.trim(), v.reason]);
  try {
    return fn({ dir, store, page, clock, write, texts });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('versions are kept every ten minutes of writing and after a pause, not at every save', () => withStore(({ store, page, clock, write, texts }) => {
  for (let i = 1; i <= 9; i += 1) write(`One line and ${i}`);
  assert.deepEqual(texts(), [], 'nine quick saves');
  write('One line and ten');
  assert.deepEqual(texts(), [['One line and 9', null]]);
  write('A later day', DAY);
  assert.deepEqual(texts(), [['One line and ten', null], ['One line and 9', null]]);
  const { current, versions } = store.noteHistory({ id: page.id });
  assert.equal(versions[0].saved, clock.at - DAY, 'a version is dated when it was written, not when it was replaced');
  assert.deepEqual([current.words, versions[0].words, current.change, versions[1].change], [3, 4, -1, null]);
}));

test('the text before an AI edit, an addon edit or a big deletion is always kept', () => withStore(({ store, page, clock, write, texts }) => {
  context.run({ origin: 'mcp' }, () => {
    write('Rewritten by AI');
    write('Rewritten again', 10 * 1000);
  });
  assert.deepEqual(texts(), [['One line', 'ai']], 'one version for a run of AI edits');
  context.run({ origin: 'addon:demo' }, () => write('Rewritten by an addon'));
  assert.deepEqual(texts()[0], ['Rewritten again', 'addon']);
  const long = 'Many words here. '.repeat(40);
  write(long);
  write('Gone');
  assert.deepEqual(texts()[0], [long.trim(), 'cut']);
  assert.equal(isCut('short', ''), false);
  store.keepVersion({ id: page.id });
  clock.at += MINUTE;
  store.keepVersion({ id: page.id });
  assert.deepEqual(texts().filter(([, reason]) => reason === 'restore'), [['Gone', 'restore']], 'the same text is not kept twice');
}));

test('Save keeps the page as it is now, once, and that version does not thin out', () => withStore(({ store, page, clock, write, texts }) => {
  write('A draft');
  clock.at += 5 * MINUTE;
  const save = () => store.keepVersion({ id: page.id, saved: true }).kept;
  assert.equal(save(), true);
  assert.equal(save(), false, 'the same text twice');
  assert.deepEqual(texts(), [['A draft', 'saved']]);
  assert.equal(store.noteHistory({ id: page.id }).versions[0].saved, clock.at, 'dated when Save was pressed');
  write('A draft and more', 20 * MINUTE);
  assert.deepEqual(texts(), [['A draft', 'saved']], 'the next edit does not keep it again');
  write('Something else', 20 * MINUTE);
  write('A draft and more', MINUTE);
  assert.deepEqual(texts()[0], ['A draft and more', null]);
  assert.equal(save(), true);
  assert.deepEqual(texts(), [['A draft and more', 'saved'], ['A draft', 'saved']], 'a version kept on its own becomes a saved one');
  const now = clock.at + 40 * DAY;
  const kept = [1, 2, 3].map((n) => ({ saved: clock.at + n, kept: clock.at + n, reason: n === 2 ? null : 'saved' })).reverse();
  assert.deepEqual(expired(kept, now), []);
  assert.deepEqual(expired([...kept, { saved: clock.at, kept: clock.at, reason: null }], now).length, 1);
  assert.equal(expired(kept, now + 60 * DAY).length, 3, 'ninety days is still the end');
}));

test('old versions thin out and go after ninety days', () => {
  const now = new Date(2026, 4, 30, 12, 0, 0).getTime();
  const at = (ago) => ({ saved: now - ago, kept: now - ago });
  const recent = [at(MINUTE), at(2 * MINUTE)];
  const hourly = [at(3 * DAY), at(3 * DAY + 5 * MINUTE + 60 * MINUTE), at(3 * DAY + 10 * MINUTE + 60 * MINUTE)];
  const daily = [at(20 * DAY), at(20 * DAY + 120 * MINUTE)];
  const old = [at(91 * DAY)];
  assert.deepEqual(expired([...recent, ...hourly, ...daily, ...old], now), [hourly[2], daily[1], old[0]]);
  assert.equal(expired(Array.from({ length: 300 }, (_, i) => at(i)), now).length, 50);
});

test('journal days have a history; clearing it or deleting a page for good removes it', () => withStore(({ dir, store, page, clock, write }) => {
  const date = '2026-05-04';
  store.writeJournal({ date, markdown: 'Morning' });
  clock.at += 20 * MINUTE;
  store.writeJournal({ date, markdown: 'Morning and noon' });
  assert.equal(store.noteHistory({ date }).versions.length, 1);
  assert.deepEqual(store.clearHistory({ date }), { removed: 1 });
  assert.equal(store.noteHistory({ date }).versions.length, 0);

  write('Later', DAY);
  const folder = path.join(dir, 'notes', '.history', page.id);
  assert.equal(fs.readdirSync(folder).length, 1);
  store.trashNode({ id: page.id });
  assert.ok(fs.existsSync(folder), 'a page in the trash can come back with its history');
  store.deleteForever({ id: page.id });
  assert.ok(!fs.existsSync(folder));
}));

test('a version that cannot be kept never stops a save, and names from outside open nothing else', () => withStore(({ dir, store, page, write }) => {
  fs.writeFileSync(path.join(dir, 'notes', '.history'), 'in the way');
  const res = write('Later', DAY);
  assert.ok(res.historyError);
  assert.match(store.readPage({ id: page.id }).markdown, /Later/);
  assert.throws(() => store.readVersion({ id: page.id, version: '../../index.json' }), /no longer here/);
  assert.throws(() => store._historyDir('../assets'), /Note not found/);
}));

test('two texts are compared by line and then by word', () => {
  const a = ['Same', 'One bigger server helps', 'Only then', 'End'];
  const b = ['Same', 'One bigger node helps', 'End', 'Only now, a much longer closing line'];
  const { entries, changes } = TextDiff.lines(a, b);
  assert.deepEqual(entries, [{ a: 1, b: 1 }, { a: 2 }, { b: 3, at: 4 }]);
  assert.equal(changes, 2);
  assert.deepEqual(TextDiff.words(a[1], b[1]), [
    { side: 'both', text: 'One bigger ' }, { side: 'b', text: 'node' }, { side: 'a', text: 'server' }, { side: 'both', text: ' helps' },
  ]);
  assert.deepEqual(TextDiff.lines(['Price'], ['Cost']).entries, [{ a: 0, b: 0 }], 'a short line that was swapped');
  assert.deepEqual(TextDiff.lines(a, a), { entries: [], changes: 0 });
  for (const [x, y] of [['كلمة أولى ثانية', 'كلمة ثانية'], ['', 'new'], ['a b c', 'c b a']]) {
    const parts = TextDiff.words(x, y);
    assert.equal(parts.filter((p) => p.side !== 'b').map((p) => p.text).join(''), x);
    assert.equal(parts.filter((p) => p.side !== 'a').map((p) => p.text).join(''), y);
  }
});

test('find matches across formatting, by case and whole word, and never a card’s hidden mark', () => {
  const text = (value) => ({ isText: true, text: value, nodeSize: value.length, type: { name: 'text' } });
  const doc = (...blocks) => ({ descendants: (fn) => blocks.forEach(([pos, ...kids]) => fn({ isTextblock: true, forEach: (each) => kids.forEach(each) }, pos)) });
  const at = (d, ...rest) => hitsIn(d, ...rest).map((h) => [h.from, h.to]);
  const d = doc([0, text('Ser'), text('ver and servers')], [30, text('front :: b-abc ^b-abc123')]);
  assert.deepEqual(at(d, 'server'), [[1, 7], [12, 18]]);
  assert.deepEqual(at(d, 'server', { matchCase: true }), [[12, 18]]);
  assert.deepEqual(at(d, 'server', { wholeWord: true }), [[1, 7]]);
  assert.deepEqual(at(d, 'abc'), [[42, 45]]);
  assert.deepEqual(at(d, '.*'), [], 'typed as is, not as a pattern');
  assert.deepEqual(at(doc([0, text('كتاب الكتاب')]), 'كتاب', { wholeWord: true }), [[1, 5]]);
  assert.deepEqual(at(d, ''), []);
});

test('the list says when and how much in plain words', () => {
  const now = new Date(2026, 4, 4, 9).getTime();
  assert.equal(dayOf(now - 5 * MINUTE, now), 'Today');
  assert.equal(dayOf(now - 10 * 60 * MINUTE, now), 'Yesterday');
  assert.match(dayOf(new Date(2025, 0, 2).getTime(), now), /2025/);
  assert.deepEqual([12, -1, 0, null].map(changeText), ['+12 words', '−1 word', 'Small edits', '']);
});
