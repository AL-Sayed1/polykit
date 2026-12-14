'use strict';

// Phase 2 regression tests: Study Deck 30-day Trash parity, cross-link cleanup, zero window.confirm, modal Escape & Tab trap.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { readSourceGroup, REPO_ROOT } = require('../shared/sourceTree');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { NotebookStore } = require('../../src/services/notebookStore');
const { createTodoStore } = require('../../src/services/todoStore');
const studyTrashIpc = require('../../src/main/ipc/studyTrash');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m76-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('StudyDeckStore supports 30-day soft-delete Trash, Restore, permanent purge, and safe merge', () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'decks-'));
  const store = new StudyDeckStore({ dataDir: dir });
  const d1 = store.createDeck({ title: 'Networks', courseCode: 'IT6011', cards: [{ type: 'flashcard', prompt: 'TCP?', answerText: 'Reliable' }] });
  const d2 = store.createDeck({ title: 'Security', courseCode: 'IT6024', cards: [{ type: 'flashcard', prompt: 'AES?', answerText: 'Symmetric' }] });

  const trashed = store.trashDecks([d1.id], new Date('2026-01-01T00:00:00Z'));
  assert.equal(trashed.trashedCount, 1);
  assert.equal(store.listDecks().length, 1);
  assert.equal(store.listTrashedDecks().length, 1);
  assert.equal(store.listTrashedDecks()[0].id, d1.id);

  // Restore brings it right back with its cards intact.
  const restored = store.restoreDeck(d1.id);
  assert.equal(restored.restored, true);
  assert.equal(store.listDecks().length, 2);
  assert.equal(store.listTrashedDecks().length, 0);

  // Auto-purge expires trashed decks older than 30 days.
  store.trashDecks([d1.id], new Date('2026-01-01T00:00:00Z'));
  assert.equal(store.purgeDeckTrash({ nowMs: Date.parse('2026-01-15T00:00:00Z') }).purged, 0);
  const purged = store.purgeDeckTrash({ nowMs: Date.parse('2026-02-05T00:00:00Z') });
  assert.deepEqual(purged.deletedIds, [d1.id]);
  assert.equal(store.listTrashedDecks().length, 0);

  // mergeDecks with deleteSources: false never duplicates notebook blockIds or archivedCards.
  const d3 = store.createDeck({ title: 'Notes A', courseCode: 'IT6011', cards: [{ type: 'flashcard', prompt: 'P', answerText: 'A' }] });
  const raw = store._loadRaw();
  raw.decks.find((d) => d.id === d3.id).cards[0].source = { kind: 'notebook', pageId: 'pg_1', blockId: 'b-1' };
  raw.decks.find((d) => d.id === d3.id).archivedCards = [{ id: 'arc_1', source: { kind: 'notebook', pageId: 'pg_1', blockId: 'b-old' } }];
  store._saveRaw(raw);
  const merged = store.mergeDecks({ deckIds: [d2.id, d3.id], title: 'Merged', deleteSources: false });
  assert.equal(merged.deck.archivedCards.length, 0);
  assert.equal(merged.deck.cards.some((c) => c.source?.kind === 'notebook'), false);
});

test('Permanent deck deletion cleans up linked PolyNotebooks and Exam Tasks, and Notebook purgeTrash returns pageIds', async () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'links-'));
  const studyDeckStore = new StudyDeckStore({ dataDir: dir });
  const notebookStore = new NotebookStore({ dataDir: dir });
  const todoStore = createTodoStore({ dataDir: dir });

  const deck = studyDeckStore.createDeck({ title: 'OS Notes', courseCode: 'IT6011', cards: [{ type: 'flashcard', prompt: 'Q', answerText: 'A' }] });
  const book = notebookStore.createNode({ kind: 'notebook', title: 'IT6011 OS' });
  notebookStore.updateNode({ id: book.id, deckId: deck.id });
  const task = todoStore.createTodo({ title: 'OS Midterm', isExam: true, linkedDeckIds: [deck.id] }).todo;

  const handlers = {};
  const sent = [];
  studyTrashIpc.register({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; } },
    studyDeckStore,
    notebookStore,
    todoStore,
    getMainWindow: () => ({ webContents: { send: (ch, p) => sent.push({ ch, p }) } }),
  });

  await handlers['study:trashDecks']({}, [deck.id]);
  const perm = await handlers['study:deleteTrashedDeck']({}, deck.id);
  assert.equal(perm.success, true);
  assert.equal(notebookStore.context({ id: book.id }).node.deckId, undefined, 'notebook deckId cleared');
  assert.deepEqual(todoStore.listTodos().find((t) => t.id === task.id).linkedDeckIds, [], 'exam task linkedDeckIds pruned');
  assert.ok(sent.some((m) => m.ch === 'notebook:changed'));

  // Notebook purgeTrash returns purged pageIds so startup can drop archived cards.
  const pg = notebookStore.createNode({ kind: 'page', parentId: book.id, title: 'Ch1', markdown: 'hi' });
  notebookStore.trashNode({ id: pg.id });
  const purged = notebookStore.purgeTrash({ olderThanDays: -1 });
  assert.ok(purged.pageIds.includes(pg.id));
});

test('Zero native window.confirm calls remain in renderer, and destructive dialogs + Tab focus trap are wired', () => {
  const rendererSrc = readSourceGroup('renderer');
  assert.doesNotMatch(rendererSrc, /\bwindow\.confirm\s*\(/, 'no native window.confirm() anywhere in renderer');
  const sheetSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/renderer/features/today/bento/sheet.js'), 'utf8');
  assert.match(sheetSrc, /e\.key === 'Tab'/, 'PolyKitSheet traps Tab focus');
  const disp = fs.readFileSync(path.join(REPO_ROOT, 'src/renderer/features/shortcuts/dispatcher.js'), 'utf8');
  assert.match(disp, /const modalStack = \[/, 'Escape closes only the topmost visible modal');
});
