'use strict';

// The change journal, revisions, ext and beforeSave that the addon content API is built on.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const { createChangeJournal } = require('../../src/services/content/journal');
const { createSaveGateway, MAX_FAILURES } = require('../../src/services/content/gateway');
const { createContentApi } = require('../../src/services/content/api');
const context = require('../../src/services/content/context');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createTodoStore } = require('../../src/services/todoStore');
const { NotebookStore } = require('../../src/services/notebookStore');
const { createNotebookCardSync } = require('../../src/services/notes/cardSync');

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `pk-content-${name}-`));

function stores(dataDir) {
  const study = new StudyDeckStore({ dataDir });
  const tasks = createTodoStore({ dataDir });
  const notebook = new NotebookStore({ dataDir });
  const cardSync = createNotebookCardSync({ notebookStore: notebook, studyDeckStore: study });
  return { study, tasks, notebook, cardSync };
}

function api(dataDir, { gateway, guard } = {}) {
  const s = stores(dataDir);
  const journal = createChangeJournal({ dataDir });
  const content = createContentApi({
    addonId: 'probe',
    stores: { study: () => s.study, tasks: () => s.tasks, notebook: () => s.notebook, cardSync: () => s.cardSync },
    gateway,
    guard,
    journal,
  });
  return { ...s, journal, content };
}

const entries = (journal, from) => journal.since(from).changes;

test('every store write is journaled, with origin, revision and the deleted item', async () => {
  const dir = tmp('events');
  const { content, journal } = api(dir, { gateway: createSaveGateway({}) });
  const start = journal.cursor();

  const task = await content.tasks.create({ title: 'Read chapter 1', ext: 'r1' });
  await content.tasks.update(task.id, { completed: true }, { expectedRevision: task.rev });
  await content.tasks.remove(task.id);
  const deck = await content.decks.create({ title: 'Bio', cards: [{ type: 'flashcard', prompt: 'ATP?', answerText: 'Energy' }] });
  await content.decks.remove(deck.id);

  const seen = entries(journal, start).map((r) => `${r.entity}:${r.kind}`);
  assert.deepEqual(seen, ['task:created', 'task:updated', 'task:deleted', 'deck:created', 'card:created', 'deck:trashed']);
  const all = entries(journal, start);
  assert.ok(all.every((r) => r.origin === 'addon:probe'));
  // What was written went through the checks; a removal has nothing to check.
  assert.deepEqual(all.filter((r) => r.checked).map((r) => r.kind), ['created', 'updated', 'created', 'created']);
  assert.equal(all[2].before.title, 'Read chapter 1');
  assert.equal(all[2].before.ext.probe, 'r1');

});

test('stale writes are refused and a change counts once', async () => {
  const dir = tmp('rev');
  const { content, study } = api(dir);
  const deck = await content.decks.create({ title: 'Chem', cards: [{ type: 'flashcard', prompt: 'H2O?', answerText: 'Water' }] });
  const card = deck.cards[0];
  assert.equal(card.rev, 1);

  const next = await content.cards.update(deck.id, card.id, { answerText: 'Water!' }, { expectedRevision: card.rev });
  assert.equal(next.rev, 2);
  await assert.rejects(content.cards.update(deck.id, card.id, { answerText: 'x' }, { expectedRevision: card.rev }), { code: 'REVISION_CONFLICT' });
  await assert.rejects(content.cards.update(deck.id, card.id, { answerText: 'x' }), /expectedRevision/);

  // A review changes scheduling, not the card's content, so the revision stays.
  study.reviewCard(deck.id, card.id, 3);
  assert.equal(content.cards.read(deck.id, card.id).rev, 2);
});

test('ext stays through edits, export and import', async () => {
  const dir = tmp('ext');
  const { content, study } = api(dir);
  const deck = await content.decks.create({ title: 'E', ext: { k: 1 }, cards: [{ type: 'flashcard', prompt: 'Q', answerText: 'A', ext: { n: 2 } }] });
  study.editDeck(deck.id, { action: 'update_card', cardId: deck.cards[0].id, card: { type: 'flashcard', prompt: 'Q2', answerText: 'A' } });
  assert.deepEqual(content.cards.read(deck.id, deck.cards[0].id).ext, { probe: { n: 2 } });

  const other = stores(tmp('ext-import'));
  const copy = other.study.importDeck(JSON.parse(JSON.stringify(study.exportDeck(deck.id))));
  assert.deepEqual(copy.ext, { probe: { k: 1 } });
  assert.deepEqual(copy.cards[0].ext, { probe: { n: 2 } });
});

test('notes: create, write with a revision, trash, and journal entries', async () => {
  const dir = tmp('notes');
  const { content, journal } = api(dir);
  const start = journal.cursor();
  const node = await content.notes.create({ title: 'Cells', markdown: 'one' });
  const page = content.notes.read(node.id);
  const saved = await content.notes.write(node.id, { markdown: 'two', expectedRevision: page.revision });
  await assert.rejects(content.notes.write(node.id, { markdown: 'three', expectedRevision: page.revision }), { code: 'REVISION_CONFLICT' });
  await content.notes.update(node.id, { ext: { tag: 'x' } });
  assert.deepEqual(content.notes.read(node.id).ext, { probe: { tag: 'x' } });
  assert.equal(content.notes.read(node.id).revision, saved.revision, 'ext does not change the text revision');
  await content.notes.remove(node.id);
  const kinds = entries(journal, start).filter((r) => r.entity === 'page').map((r) => r.kind);
  assert.deepEqual(kinds, ['created', 'updated', 'updated', 'trashed']);
});

test('attachments keep only what their bytes prove', async () => {
  const dir = tmp('files');
  const { content } = api(dir);
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108020000009077', 'hex');
  const added = await content.attachments.add({ name: 'a.png', bytes: png });
  assert.match(added.ref, /^assets\/[a-f0-9]{40}\.png$/);
  assert.equal(content.attachments.read(added.ref).bytes.length, png.length);
  await assert.rejects(content.attachments.add({ name: 'a.png', bytes: Buffer.from('not a picture') }), /does not match/);
  const mp3 = await content.attachments.add({ name: 'a.mp3', bytes: Buffer.from('ID3\u0003\u0000\u0000', 'latin1') });
  assert.match(mp3.ref, /\.mp3$/);
});

test('a cursor expires after compaction and after a reset', () => {
  const dir = tmp('cursor');
  let now = Date.parse('2026-01-01T00:00:00Z');
  const journal = createChangeJournal({ dataDir: dir, now: () => now });
  const first = journal.cursor();
  journal.append([{ entity: 'task', kind: 'created', id: 'a' }]);
  assert.equal(journal.since(first).changes.length, 1);

  // Force compaction: 30 days later the old record is dropped, so the first cursor can no longer be answered.
  now += 40 * 86400000;
  fs.appendFileSync(journal.file, ' '.repeat(9 * 1024 * 1024) + '\n');
  journal.append([{ entity: 'task', kind: 'created', id: 'b' }]);
  assert.throws(() => journal.since(first), { code: 'CURSOR_EXPIRED' });

  const second = journal.cursor();
  journal.reset();
  assert.throws(() => journal.since(second), { code: 'CURSOR_EXPIRED' });
});

test('a second process writing the same files is journaled in order and cannot overwrite blindly', () => {
  const dir = tmp('cross');
  const { study, journal } = api(dir);
  const start = journal.cursor();
  const deck = study.createDeck({ title: 'Shared' });
  const script = `
    const context = require(${JSON.stringify(path.resolve('src/services/content/context'))});
    context.setProcessDefault({ origin: 'mcp', checked: false });
    const { StudyDeckStore } = require(${JSON.stringify(path.resolve('src/services/studyDeckStore'))});
    new StudyDeckStore({ dataDir: ${JSON.stringify(dir)} }).editDeck(${JSON.stringify(deck.id)}, { action: 'add_cards', cards: [{ type: 'flashcard', prompt: 'P', answerText: 'A' }] });
  `;
  execFileSync(process.execPath, ['-e', script], { env: { ...process.env } });
  const found = entries(journal, start);
  assert.deepEqual(found.map((r) => `${r.entity}:${r.kind}:${r.origin}`), ['deck:created:user', 'card:created:mcp']);
  assert.equal(found[1].checked, false);
  assert.deepEqual(found.map((r) => r.seq), [...found.map((r) => r.seq)].sort((a, b) => a - b));
  assert.equal(study.getDeck(deck.id).cards.length, 1);
});

test('beforeSave transforms, may refuse addon writes but never the person, and switches off a failing hook', async () => {
  const notices = [];
  const gateway = createSaveGateway({ onDisabled: (id, message) => notices.push([id, message]) });
  gateway.register('check', 'task', null, (task) => ({ item: { ...task, title: `${task.title}!` }, problems: ['shouted'], refuse: task.title === 'no' }));

  assert.equal((await gateway.run('task', { id: '1', title: 'hi' }, { origin: 'addon:x' })).item.title, 'hi!');
  await assert.rejects(gateway.run('task', { id: '1', title: 'no' }, { origin: 'addon:x' }), { code: 'REFUSED' });
  const mine = await gateway.run('task', { id: '1', title: 'no' }, { origin: 'user' });
  assert.equal(mine.item.title, 'no!');
  assert.deepEqual(mine.problems, ['check: shouted']);
  assert.equal((await gateway.run('task', { id: '1', title: 'hi' }, { origin: 'user', transform: false })).item.title, 'hi');

  gateway.register('slow', 'card', null, () => new Promise(() => {}));
  for (let i = 0; i < MAX_FAILURES; i += 1) assert.equal((await gateway.run('card', { id: 'c' }, { origin: 'user' })).item.id, 'c');
  assert.equal(gateway.has('card'), false);
  assert.deepEqual(notices.map((n) => n[0]), ['slow']);
});

test('the guard stops writes and removals, and the addon origin does not leak', async () => {
  const dir = tmp('guard');
  const { content } = api(dir, { guard: (op) => { if (op !== 'read') throw new Error(`${op} not allowed`); } });
  assert.deepEqual(content.notes.tree(), []);
  await assert.rejects(content.tasks.create({ title: 'x' }), /write not allowed/);
  await assert.rejects(content.notes.remove('pg_0000000000000000'), /remove not allowed/);
  assert.equal(context.current().origin, 'user');
});
