'use strict';

// Stage N6: recall blocks found in the editor document, and the channels behind badges and
// embedded questions.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m50-'));
process.env.POLYKIT_DATA_DIR = TMP;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const { NotebookStore } = require('../../src/services/notebookStore');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createNotebookCardSync } = require('../../src/services/notes/cardSync');
const blocks = require('../../src/shared/notebookBlocks');
const { recallBlocks } = require('../../src/renderer/features/notebook/editor/recall/badges.js');
const { textblockLines } = require('../../src/renderer/features/notebook/editor/createEditor.js');

const context = { console, URL };
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'renderer', 'vendor', 'editor', 'polykit-editor.js'), 'utf8'), context);
const Kit = context.PolyKitEditorKit;
const codec = Kit.createMarkdownCodec(Kit.getSchema(Kit.buildExtensions()));

function setup() {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'd-'));
  const notebookStore = new NotebookStore({ dataDir });
  const studyDeckStore = new StudyDeckStore({ dataDir });
  const notebookCardSync = createNotebookCardSync({ notebookStore, studyDeckStore });
  const handlers = new Map();
  const pushes = [];
  const ctx = {
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
    app: { getPath: () => dataDir },
    notebookStore,
    studyDeckStore,
    notebookCardSync,
    getMainWindow: () => ({ webContents: { send: (channel) => pushes.push(channel) } }),
  };
  for (const area of ['tree', 'journal', 'recall']) require(`../../src/main/ipc/notebook/${area}`).register(ctx);
  const invoke = (channel, payload) => handlers.get(channel)({}, payload);
  return { invoke, pushes, notebookCardSync, studyDeckStore, notebookStore };
}

test('card lines and question lines are found; code, headings and tables are not cards', () => {
  const doc = codec.parse([
    '## Not :: a card',
    'A :: 1 ^b-abc123',
    '- B >> 2',
    'The {{cell}} divides',
    '```\ncode :: no\n```',
    '| x :: y | z |\n| --- | --- |\n| 1 | 2 |',
    '<!-- pk:q id=b-zzz999 -->',
    '`a :: b` in code',
  ].join('\n\n'));
  const found = recallBlocks(doc, blocks.parse, textblockLines);
  assert.deepEqual(found.map((b) => [b.type, b.kind || null, b.id]), [
    ['card', 'flashcard', 'b-abc123'],
    ['card', 'reveal', null],
    ['card', 'cloze', null],
    ['embed', null, 'b-zzz999'],
  ]);
  // The anchor range covers exactly the anchor, so only it is dimmed.
  assert.equal(doc.textBetween(found[0].anchor.from, found[0].anchor.to), ' ^b-abc123');
});

test('a question comment is one atomic node and is written back unchanged', () => {
  const line = '<!-- pk:q id=b-abc123 -->';
  for (const source of [line, `Above\n\n${line}\n\nBelow`, `- ${line}`, `> ${line}`]) {
    assert.equal(codec.serialize(codec.parse(source)), source);
  }
  const doc = codec.parse(`Above\n${line}\nBelow`);
  assert.deepEqual([doc.child(1).type.name, doc.child(1).attrs.id, doc.child(1).isAtom], ['pkQuestion', 'b-abc123', true]);
  assert.ok(!doc.textContent.includes('pk:q'), 'the comment is not text');
  // A table cell holds inline text only, so a card pasted into one is still written out.
  const { schema } = doc.type;
  const cell = (child) => schema.nodes.tableCell.create(null, child);
  const table = schema.nodes.table.create(null, schema.nodes.tableRow.create(null, cell(doc.child(1))));
  assert.match(codec.serialize(schema.topNodeType.create(null, table)), /pk:q id=b-abc123/);
});

test('an embedded question lands in the note deck and survives the next save', async () => {
  const { invoke, pushes, notebookCardSync, studyDeckStore, notebookStore } = setup();
  const { node: book } = await invoke('notebook:createNode', { kind: 'notebook', title: 'Networks' });
  const { node: page } = await invoke('notebook:createNode', { parentId: book.id, title: 'Layers' });
  pushes.length = 0;

  const card = { type: 'mcq', prompt: 'Which layer routes?', options: ['2', '3'], correctIndices: [1], answerText: '3' };
  const made = await invoke('notebook:createQuestion', { pageId: page.id, card });
  assert.equal(made.success, true);
  assert.equal(made.line, `<!-- pk:q id=${made.blockId} -->`);
  assert.ok(pushes.includes('study:changed'));

  const { revision } = notebookStore.readPage({ id: page.id });
  const saved = notebookCardSync.save({ pageId: page.id, markdown: `A :: 1\n\n${made.line}`, expectedRevision: revision });
  assert.equal(saved.sync.archived, 0);

  const { cards } = await invoke('notebook:cards', { pageId: page.id });
  assert.deepEqual(cards.map((c) => c.deckTitle), ['Networks', 'Networks']);
  const question = cards.find((c) => c.blockId === made.blockId);
  assert.equal(question.card.type, 'mcq');
  assert.equal(studyDeckStore.getDeck(made.deckId).cards.length, 2);

  // Removing the line takes the question out of the queues.
  notebookCardSync.save({ pageId: page.id, markdown: 'A :: 1', expectedRevision: saved.revision });
  assert.equal((await invoke('notebook:cards', { pageId: page.id })).cards.length, 1);
});

test('the channels refuse unknown note ids and empty cards', async () => {
  const { invoke } = setup();
  for (const pageId of ['../x', 'pg_nope', 42, null]) {
    assert.equal((await invoke('notebook:cards', { pageId })).success, false);
  }
  const { journal } = await invoke('notebook:readJournal', {});
  assert.equal((await invoke('notebook:createQuestion', { pageId: journal.date, card: null })).success, false);
  assert.equal((await invoke('notebook:createQuestion', { pageId: journal.date, card: { type: 'mcq', prompt: '' } })).success, false);
});
