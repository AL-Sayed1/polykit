'use strict';

// Stage N2: two-way card sync between PolyNotebooks blocks and Study Hub decks.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m45-'));
process.env.POLYKIT_DATA_DIR = TMP;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const { NotebookStore } = require('../../src/services/notebookStore');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createNotebookCardSync } = require('../../src/services/notes/cardSync');
const blocks = require('../../src/shared/notebookBlocks');

function setup() {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'd-'));
  const notes = new NotebookStore({ dataDir, now: () => new Date(2026, 11, 10, 14, 32).getTime() });
  const decks = new StudyDeckStore({ dataDir });
  const sync = createNotebookCardSync({ notebookStore: notes, studyDeckStore: decks });
  const book = notes.createNode({ kind: 'notebook', title: 'Networks', courseCode: 'IT6011' });
  const page = notes.createNode({ parentId: book.id, title: 'Week 1' });
  const save = (markdown, pageId = page.id) => {
    const revision = (/^\d/.test(pageId) ? notes.readJournal({ date: pageId }) : notes.readPage({ id: pageId })).revision;
    return sync.save({ pageId, markdown, expectedRevision: revision });
  };
  const all = () => decks.listDecks().map((d) => decks.getDeck(d.id));
  const deckNamed = (title) => all().find((d) => d.title === title);
  return { dataDir, notes, decks, sync, book, page, save, all, deckNamed };
}

test('a card line lands in a deck named after the notebook and keeps its history through edits', () => {
  const { save, decks, deckNamed, notes, page, book } = setup();
  const first = save('Layer 4 :: Transport');
  assert.equal(first.sync.created, 1);
  const deck = deckNamed('Networks');
  assert.equal(deck.courseCode, 'IT6011');
  assert.equal(notes.context({ id: book.id }).node.deckId, deck.id);
  const [card] = deck.cards;
  assert.deepEqual([card.prompt, card.answerText, card.source.kind, card.source.pageId], ['Layer 4', 'Transport', 'notebook', page.id]);
  decks.reviewCard(deck.id, card.id, 3);
  const fsrs = decks.getDeck(deck.id).cards[0].fsrs;

  const second = save(first.markdown.replace(':: Transport', ':: The transport layer'));
  assert.equal(second.sync.updated, 1);
  const after = decks.getDeck(deck.id).cards[0];
  assert.equal(after.id, card.id);
  assert.equal(after.answerText, 'The transport layer');
  assert.deepEqual(after.fsrs, fsrs);
  assert.equal(after.stats.reviews, 1);
  assert.equal(save(second.markdown).sync.updated, 0, 'an unchanged note changes nothing');
});

test('removing a block archives its card; putting it back restores the history', () => {
  const { save, decks, deckNamed } = setup();
  const first = save('A :: 1\nB :: 2');
  const deck = deckNamed('Networks');
  const card = deck.cards.find((c) => c.prompt === 'B');
  decks.reviewCard(deck.id, card.id, 4);

  const removed = save(first.markdown.split('\n')[0]);
  assert.equal(removed.sync.archived, 1);
  assert.deepEqual(decks.getDeck(deck.id).cards.map((c) => c.prompt), ['A']);
  assert.equal(decks.listDecks()[0].cardCount, 1);
  assert.equal(decks.buildStudyQueue({ scope: 'deck', deckIds: [deck.id], includeUpcoming: true }).items.length, 1);
  assert.equal(decks.exportDeck(deck.id).cards.length, 1);

  assert.equal(save(first.markdown).sync.restored, 1);
  const back = decks.getDeck(deck.id).cards.find((c) => c.prompt === 'B');
  assert.equal(back.id, card.id);
  assert.equal(back.stats.reviews, 1);
});

test('renaming the notebook renames its deck, found by id and not by title', () => {
  const { save, notes, sync, book, deckNamed, all } = setup();
  save('A :: 1');
  const { id } = deckNamed('Networks');
  notes.renameNode({ id: book.id, title: 'Data Networks' });
  sync.renameNotebook(book.id);
  assert.equal(deckNamed('Data Networks').id, id);
  assert.equal(all().length, 1);
});

test('a Study Hub edit rewrites exactly its block and keeps history', () => {
  const { save, decks, sync, deckNamed, notes, page } = setup();
  const first = save('# Title\nA :: 1\nport {{80}} is HTTP\ntext');
  const deck = deckNamed('Networks');
  const flash = deck.cards.find((c) => c.type === 'flashcard');
  const cloze = deck.cards.find((c) => c.type === 'cloze');
  decks.reviewCard(deck.id, flash.id, 3);

  sync.writeBack({ deckId: deck.id, cardId: flash.id, card: { type: 'flashcard', prompt: 'A', answerText: 'one', explanation: 'why' } });
  const lines = notes.readPage({ id: page.id }).markdown.split('\n');
  const before = first.markdown.split('\n');
  assert.equal(lines[1], before[1].replace(':: 1', ':: one'));
  assert.deepEqual(lines.filter((_, i) => i !== 1), before.filter((_, i) => i !== 1));
  const updated = decks.getDeck(deck.id).cards.find((c) => c.id === flash.id);
  assert.equal(updated.answerText, 'one');
  assert.equal(updated.explanation, 'why');
  assert.equal(updated.stats.reviews, 1);

  sync.writeBack({ deckId: deck.id, cardId: cloze.id, card: { type: 'cloze', template: 'port {{1}} is HTTPS', blanks: [{ index: 1, answer: '443' }] } });
  assert.match(notes.readPage({ id: page.id }).markdown, /port \{\{443\}\} is HTTPS \^b-/);
});

test('a Study Hub edit of a block the note has since changed is a conflict, never an overwrite', () => {
  const { save, decks, sync, deckNamed, notes, page } = setup();
  const first = save('A :: 1');
  const deck = deckNamed('Networks');
  // The note changes without a sync (another process, or a hand edit).
  notes.writePage({ id: page.id, markdown: first.markdown.replace(':: 1', ':: edited in the note'), expectedRevision: first.revision });
  assert.throws(
    () => sync.writeBack({ deckId: deck.id, cardId: deck.cards[0].id, card: { type: 'flashcard', prompt: 'A', answerText: 'from deck' } }),
    (err) => err.code === 'REVISION_CONFLICT'
  );
  assert.match(notes.readPage({ id: page.id }).markdown, /edited in the note/);
  assert.equal(decks.getDeck(deck.id).cards[0].answerText, '1');
});

test('promoting a journal quick note keeps the card id and FSRS state', () => {
  const { notes, sync, decks, deckNamed, book } = setup();
  const { date, key } = notes.capture({ text: 'DNS port :: 53' });
  sync.sync(date);
  const journal = deckNamed('Journal');
  const card = journal.cards[0];
  assert.equal(card.prompt, 'DNS port');
  decks.reviewCard(journal.id, card.id, 4);
  const fsrs = decks.getDeck(journal.id).cards[0].fsrs;

  const [entry] = notes.journalEntries({ date });
  assert.notEqual(entry.key, key, 'the anchor changed the entry');
  const filed = notes.promoteEntry({ date, key: entry.key, notebookId: book.id, title: 'DNS' });
  sync.afterPromote(date, filed.id);

  const moved = deckNamed('Networks').cards[0];
  assert.equal(moved.id, card.id);
  assert.deepEqual(moved.fsrs, fsrs);
  assert.equal(moved.source.pageId, filed.id);
  assert.equal(decks.getDeck(journal.id).cards.length, 0);
});

test('moving a page moves its cards; trashing archives them; a pasted copy gets its own card', () => {
  const { save, notes, sync, decks, deckNamed, page, all } = setup();
  const first = save('A :: 1');
  const original = deckNamed('Networks').cards[0];
  decks.reviewCard(deckNamed('Networks').id, original.id, 3);

  const other = notes.createNode({ kind: 'notebook', title: 'Security' });
  notes.moveNode({ id: page.id, parentId: other.id });
  sync.syncSubtree(page.id);
  assert.equal(deckNamed('Security').cards[0].id, original.id);
  assert.equal(deckNamed('Networks').cards.length, 0);

  const copy = notes.createNode({ parentId: other.id, title: 'Copy' });
  const pasted = save(first.markdown, copy.id);
  assert.equal(pasted.sync.created, 1);
  assert.notEqual(blocks.parse(pasted.markdown).blocks[0].id, original.source.blockId);
  assert.equal(deckNamed('Security').cards.length, 2);

  sync.archiveSubtree(page.id);
  notes.trashNode({ id: page.id });
  assert.deepEqual(deckNamed('Security').cards.map((c) => c.source.pageId), [copy.id]);
  notes.restoreNode({ id: page.id });
  sync.syncSubtree(page.id);
  assert.equal(deckNamed('Security').cards.find((c) => c.id === original.id).stats.reviews, 1);
  assert.equal(all().length, 2);
});

test('an embedded question lives in the deck; the note holds only its anchor', () => {
  const { sync, save, page, decks, deckNamed } = setup();
  const embed = sync.createEmbed({ pageId: page.id, card: { type: 'mcq', prompt: 'Which?', options: ['a', 'b'], correct_indices: [1] } });
  assert.equal(embed.line, `<!-- pk:q id=${embed.blockId} -->`);
  const saved = save(`Intro\n\n${embed.line}`);
  assert.equal(saved.sync.archived, 0);
  const [card] = deckNamed('Networks').cards;
  assert.equal(card.type, 'mcq');
  assert.deepEqual(card.options, ['a', 'b']);
  assert.equal(save('Intro').sync.archived, 1);
  assert.equal(decks.listDecks()[0].cardCount, 0);
});

test('a damaged deck file never stops a note from being saved', () => {
  const { dataDir, save, notes, page } = setup();
  fs.writeFileSync(path.join(dataDir, 'study_decks.json'), '{broken');
  const result = save('A :: 1');
  assert.ok(result.sync.error);
  assert.match(notes.readPage({ id: page.id }).markdown, /^A :: 1/);
});
