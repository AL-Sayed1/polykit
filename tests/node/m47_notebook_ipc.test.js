'use strict';

// Stage N3: the notebook:* IPC channels over the real stores, with card sync and pushes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m47-'));
process.env.POLYKIT_DATA_DIR = TMP;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const { NotebookStore } = require('../../src/services/notebookStore');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createNotebookCardSync } = require('../../src/services/notes/cardSync');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

function setup() {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'd-'));
  const notebookStore = new NotebookStore({ dataDir, now: () => new Date(2026, 11, 10, 9, 5).getTime() });
  const studyDeckStore = new StudyDeckStore({ dataDir });
  const notebookCardSync = createNotebookCardSync({ notebookStore, studyDeckStore });
  const handlers = new Map();
  const pushes = [];
  const picked = { path: null };
  const ctx = {
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
    app: { getPath: () => dataDir },
    dialog: { showOpenDialog: async () => (picked.path ? { filePaths: [picked.path] } : { canceled: true }) },
    offlineVault: { rootDir: path.join(dataDir, 'offline_vault'), getFilesDir: () => path.join(dataDir, 'offline_vault', 'files') },
    downloadManager: { readCacheDir: path.join(dataDir, 'read_cache') },
    notebookStore,
    studyDeckStore,
    notebookCardSync,
    getMainWindow: () => ({ webContents: { send: (channel, payload) => pushes.push([channel, payload]) } }),
  };
  for (const area of ['tree', 'pages', 'journal', 'transfer', 'materials']) require(`../../src/main/ipc/notebook/${area}`).register(ctx);
  require('../../src/main/ipc/study').register(ctx);
  const invoke = (channel, ...args) => handlers.get(channel)({}, ...args);
  return { dataDir, invoke, pushes, picked, notebookStore, studyDeckStore };
}

test('create, write, read and a stale write that reports a conflict', async () => {
  const { invoke, pushes, studyDeckStore } = setup();
  const { node: book } = await invoke('notebook:createNode', { kind: 'notebook', title: 'Databases' });
  const { node: page } = await invoke('notebook:createNode', { parentId: book.id, title: 'Joins' });
  const { page: opened } = await invoke('notebook:readPage', { id: page.id });
  pushes.length = 0;

  const saved = await invoke('notebook:writePage', { id: page.id, markdown: 'Inner join :: matching rows', expectedRevision: opened.revision });
  assert.equal(saved.success, true);
  assert.match(saved.markdown, /\^b-[0-9a-z]{6}$/);
  assert.equal(saved.sync.created, 1);
  assert.equal(studyDeckStore.listDecks()[0].title, 'Databases');
  assert.deepEqual(pushes.map((p) => p[0]), ['notebook:changed', 'study:changed']);

  const stale = await invoke('notebook:writePage', { id: page.id, markdown: 'other', expectedRevision: opened.revision });
  assert.deepEqual([stale.success, stale.code, stale.revision], [false, 'REVISION_CONFLICT', saved.revision]);

  const { results } = await invoke('notebook:search', { query: 'inner' });
  assert.equal(results[0].id, page.id);
});

test('a Study Hub edit of a note card is written into the note', async () => {
  const { invoke, studyDeckStore } = setup();
  const { node } = await invoke('notebook:createNode', { title: 'Loose', markdown: 'A :: 1' });
  const [deck] = studyDeckStore.listDecks();
  const [card] = studyDeckStore.getDeck(deck.id).cards;
  const res = await invoke('study:editDeck', deck.id, { action: 'update_card', cardId: card.id, card: { type: 'flashcard', prompt: 'A', answerText: 'one' } });
  assert.equal(res.success, true);
  assert.match((await invoke('notebook:readPage', { id: node.id })).page.markdown, /^A :: one \^b-/);
  const refused = await invoke('study:editDeck', deck.id, { action: 'update_card', cardId: card.id, card: { type: 'mcq', prompt: 'A', options: ['x', 'y'] } });
  assert.equal(refused.success, false);
  assert.match(refused.message, /lives in a note/);
});

test('journal capture, entries, promotion and references', async () => {
  const { invoke, studyDeckStore } = setup();
  const captured = await invoke('notebook:capture', { text: 'TCP :: reliable #IT6011' });
  assert.equal(captured.date, '2026-12-10');
  assert.equal(captured.sync.created, 1);
  const { journal, today, dates } = await invoke('notebook:readJournal', {});
  assert.equal(today, '2026-12-10');
  assert.deepEqual(dates, ['2026-12-10']);
  assert.match(journal.markdown, /^- 09:05 TCP :: reliable #IT6011 \^b-/);

  const cardId = studyDeckStore.getDeck(studyDeckStore.listDecks()[0].id).cards[0].id;
  const { node: book } = await invoke('notebook:createNode', { kind: 'notebook', title: 'Networks' });
  const { entries } = await invoke('notebook:journalEntries', { date: today });
  const filed = await invoke('notebook:promoteEntry', { date: today, key: entries[0].key, notebookId: book.id, title: 'TCP' });
  assert.equal(filed.success, true);
  const networks = studyDeckStore.listDecks().find((d) => d.title === 'Networks');
  assert.equal(studyDeckStore.getDeck(networks.id).cards[0].id, cardId);
  const { references } = await invoke('notebook:references', { tag: 'IT6011' });
  assert.equal(references[0].id, filed.node.id);
});

test('trash and restore archive and bring back the cards', async () => {
  const { invoke, studyDeckStore } = setup();
  const { node } = await invoke('notebook:createNode', { title: 'P', markdown: 'Q >> A' });
  const count = () => studyDeckStore.listDecks()[0].cardCount;
  await invoke('notebook:trashNode', { id: node.id });
  assert.equal(count(), 0);
  await invoke('notebook:restoreNode', { id: node.id });
  assert.equal(count(), 1);
});

test('attachments are stored and served through polykit-asset', async () => {
  const { invoke, picked, dataDir } = setup();
  assert.equal((await invoke('notebook:attach')).canceled, true);
  picked.path = path.join(dataDir, 'diagram.png');
  fs.writeFileSync(picked.path, PNG);
  const res = await invoke('notebook:attach');
  assert.match(res.ref, /^assets\/[a-f0-9]{40}\.png$/);
  assert.equal(res.url, `polykit-asset://notes/${res.attachmentId}`);
  assert.equal((await invoke('notebook:assetUrl', { attachmentId: res.attachmentId })).url, res.url);
  assert.equal((await invoke('notebook:assetUrl', { attachmentId: '../index.json' })).success, false);
});

test('pasted pictures are stored from their bytes, and anything else is refused', async () => {
  const { invoke } = setup();
  const saved = await invoke('notebook:attachData', { name: 'paste.png', mime: 'image/png', bytes: new Uint8Array(PNG) });
  assert.match(saved.ref, /^assets\/[a-f0-9]{40}\.png$/);
  assert.equal(saved.url, `polykit-asset://notes/${saved.attachmentId}`);
  for (const payload of [
    { mime: 'image/svg+xml', bytes: new Uint8Array([60]) },
    { mime: 'application/pdf', bytes: new Uint8Array(PNG) },
    { mime: 'image/png', bytes: 'data:image/png;base64,AAAA' },
    { mime: 'image/png', bytes: new Uint8Array(0) },
    { mime: 'image/png', bytes: new Uint8Array(10 * 1024 * 1024 + 1) },
    { mime: 'image/png', bytes: new Uint8Array(Buffer.from('%PDF-1.4 not a picture')) },
  ]) {
    const res = await invoke('notebook:attachData', payload);
    assert.equal(res.success, false, payload.mime);
    assert.ok(res.message);
  }
});

test('malformed arguments are refused with a message', async () => {
  const { invoke } = setup();
  const cases = [
    ['notebook:readPage', { id: '../x' }],
    ['notebook:writePage', { id: 'pg_0000000000000000', markdown: 5, expectedRevision: null }],
    ['notebook:writePage', { id: 'pg_0000000000000000', markdown: 'x' }],
    ['notebook:createNode', { title: 'x'.repeat(201) }],
    ['notebook:moveNode', { id: 'nb_0000000000000000', parentId: 'root' }],
    ['notebook:writeJournal', { date: '2026-13-01', markdown: '', expectedRevision: null }],
    ['notebook:capture', { text: '' }],
    ['notebook:linkMaterial', { target: { pageId: 'pg_0000000000000000' }, add: 'x' }],
    ['notebook:promoteEntry', null],
    ['notebook:transferBlocks', null],
    ['notebook:promoteSection', { date: '2026-12-10', line: 0, pageId: 'pg_0000000000000000' }],
    ['notebook:resolvePage', { title: 5 }],
  ];
  for (const [channel, payload] of cases) {
    const res = await invoke(channel, payload);
    assert.equal(res.success, false, channel);
    assert.ok(res.message, channel);
  }
});
