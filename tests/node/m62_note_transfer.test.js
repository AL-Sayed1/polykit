'use strict';

// Stage N11: blocks sent to a page, journal sections promoted, and what Linked References shows.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-transfer-'));
process.env.POLYKIT_DATA_DIR = TMP;
const { NotebookStore } = require('../../src/services/notebookStore');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createNotebookCardSync } = require('../../src/services/notes/cardSync');

test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const DAY = '2026-12-10';
const md = (...lines) => lines.join('\n');

function setup(journal, pageText = 'Existing') {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'd-'));
  const notes = new NotebookStore({ dataDir, now: () => new Date(2026, 11, 10, 9, 5).getTime() });
  const decks = new StudyDeckStore({ dataDir });
  const sync = createNotebookCardSync({ notebookStore: notes, studyDeckStore: decks });
  const page = notes.createNode({ title: 'Algorithms', markdown: pageText });
  if (journal) sync.save({ pageId: DAY, markdown: journal, expectedRevision: null });
  const day = () => notes.readJournal({ date: DAY }).markdown;
  const body = () => notes.readPage({ id: page.id }).markdown;
  const send = (start, end, extra = {}) => {
    const expected = day().split('\n').slice(start - 1, end).join('\n');
    const args = { from: { kind: 'journal', id: DAY }, start, end, expected, toPageId: page.id, ...extra };
    const { questions } = notes.transferBlocks(args);
    sync.afterTransfer(DAY, page.id, questions);
  };
  return { notes, decks, sync, page, day, body, send };
}

test('a move appends at the bottom, drops the capture time and leaves a link', () => {
  const { day, body, send } = setup(md('- 09:00 first', '- 09:01 second', '  - child', '- 09:02 third'));
  send(2, 3);
  assert.equal(body(), md('Existing', '', '- second', '  - child'));
  assert.equal(day(), md('- 09:00 first', '- 09:01 Moved to [[Algorithms]]', '- 09:02 third'));
});

test('a paragraph leaves a plain link, or nothing, and a copy leaves the source alone', () => {
  const a = setup(md('one', '', 'two', '', 'three'), '');
  a.send(3, 3);
  assert.equal(a.day(), md('one', '', 'Moved to [[Algorithms]]', '', 'three'));
  assert.equal(a.body(), 'two');
  a.send(1, 1, { breadcrumb: false });
  assert.equal(a.day(), md('Moved to [[Algorithms]]', '', 'three'));
  const before = a.day();
  a.send(3, 3, { mode: 'copy' });
  assert.equal(a.day(), before);
  assert.equal(a.body(), md('two', '', 'one', '', 'three'));
});

test('lines that changed since they were read are refused and nothing is written', () => {
  const { notes, page, day, body } = setup('- 09:00 first');
  const args = { from: { kind: 'journal', id: DAY }, start: 1, end: 1, expected: '- 09:00 other', toPageId: page.id };
  assert.throws(() => notes.transferBlocks(args), /reload/);
  assert.throws(() => notes.transferBlocks({ ...args, from: { kind: 'page', id: page.id } }), /already on this page/);
  assert.deepEqual([day(), body()], ['- 09:00 first', 'Existing']);
});

test('a moved card keeps its history; a copied card and question get their own', () => {
  const { decks, sync, page, day, body, send } = setup('RTO :: time to restore');
  const moved = decks.notebookCardsForPage(DAY)[0];
  send(1, 1);
  assert.deepEqual(decks.notebookCardsForPage(page.id).map((c) => c.card.id), [moved.card.id]);
  assert.equal(decks.notebookCardsForPage(DAY).length, 0);

  const { line, blockId } = sync.createEmbed({ pageId: DAY, card: { type: 'mcq', prompt: 'Pick', options: ['a', 'b'], correctIndices: [0] } });
  sync.save({ pageId: DAY, markdown: md('X :: y', '', line), expectedRevision: undefined });
  send(1, 3, { mode: 'copy' });
  assert.match(day(), new RegExp(blockId));
  assert.doesNotMatch(body(), new RegExp(blockId));
  const ids = (pageId) => decks.notebookCardsForPage(pageId).map((c) => c.blockId);
  assert.equal(ids(DAY).length, 2);
  assert.equal(ids(page.id).length, 3);
  assert.equal(ids(page.id).filter((id) => ids(DAY).includes(id)).length, 0);
});

test('a section is listed with its blocks and promoted into the page, keeping the link', () => {
  const journal = md('- 09:00 [[Algorithms]]', '- 09:01 Dijkstra', '- 09:02 see [[Algorithms]] again', '', '---', '', 'other');
  const { notes, page, day, body } = setup(journal);
  const refs = notes.references({ id: page.id });
  assert.deepEqual(refs.map((r) => [r.line, r.section?.blocks]), [[1, ['- 09:01 Dijkstra', '- 09:02 see [[Algorithms]] again']]]);
  assert.throws(() => notes.promoteSection({ date: DAY, line: 2, pageId: page.id }), /reload/);
  notes.promoteSection({ date: DAY, line: 1, pageId: page.id });
  assert.equal(body(), md('Existing', '', '- Dijkstra', '- see [[Algorithms]] again'));
  assert.equal(day(), md('- 09:00 Moved to [[Algorithms]]', '', '---', '', 'other'));
});

test('@Notebook lists journal captures, and a page is found by its old title', () => {
  const { notes, page } = setup(md('- 09:00 revise @CS', '- 09:01 @[[Data Structures]] heaps'));
  assert.deepEqual(notes.references({ notebook: 'cs' }).map((r) => [r.id, r.text]), [[DAY, 'revise @CS']]);
  assert.deepEqual(notes.references({ notebook: 'Data Structures' }).map((r) => r.line), [2]);
  notes.renameNode({ id: page.id, title: 'Algorithms II' });
  assert.equal(notes.findPage('algorithms').id, page.id);
  assert.equal(notes.findPage('nothing'), null);
});
