'use strict';

// Tags are one list across notes and decks, searched with `tag:` in Spotlight.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-tags-'));
process.env.POLYKIT_DATA_DIR = TMP;
const { NotebookStore } = require('../../src/services/notebookStore');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { buildTagIndex } = require('../../src/services/tagIndex');
const Tags = require('../../src/renderer/features/spotlight/tagSearch.js');
const { parseSpotlightQuery } = require('../../src/renderer/spotlightParser.js');
const { readSourceGroup } = require('../shared/sourceTree');

test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

function index() {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'd-'));
  const notes = new NotebookStore({ dataDir, now: () => new Date(2026, 11, 10, 9, 5).getTime() });
  const decks = new StudyDeckStore({ dataDir });
  const book = notes.createNode({ kind: 'notebook', title: 'Networks', courseCode: 'IT6011' });
  const page = notes.createNode({ parentId: book.id, title: 'TCP', markdown: 'for the #Exam and `#code`' });
  notes.capture({ text: 'ask about #IT6011 #[[week one]]' });
  const deck = decks.createDeck({ title: 'Ports', courseCode: 'it6011', tags: ['#exam', 'Labs'] });
  return { book, page, deck, tags: buildTagIndex({ notes: notes.taggedNotes(), decks: decks.listDecks() }) };
}

test('notes, journal days, notebooks and decks share one tag, whatever its case or "#"', () => {
  const { book, page, deck, tags } = index();
  const of = (key) => tags.find((t) => t.key === key);
  assert.deepEqual(tags.map((t) => t.tag), ['Exam', 'IT6011', 'labs', 'week one']);
  assert.deepEqual(of('exam').items.map((i) => [i.kind, i.id]), [['page', page.id], ['deck', deck.id]]);
  assert.deepEqual(of('it6011').items.map((i) => [i.kind, i.id]), [['journal', '2026-12-10'], ['notebook', book.id], ['deck', deck.id]]);
  assert.deepEqual(deck.tags, ['exam', 'labs']);
});

test('tag: lists tags, then what carries the one typed', () => {
  const { tags } = index();
  const opened = [];
  const filled = [];
  const run = (query) => Tags.rows(tags, query, { open: (i) => opened.push(i.title), fill: (q) => filled.push(q) });

  assert.deepEqual(run('').map((r) => r.label), ['#Exam', '#IT6011', '#labs', '#week one']);
  assert.equal(run('')[0].sub, '1 note · 1 deck');
  const exam = run('#exam');
  assert.deepEqual(exam.map((r) => [r.badge, r.label]), [['Note', 'TCP'], ['Deck', 'Ports']]);
  exam[1].action();
  run('week')[0].action();
  run('')[3].action();
  assert.deepEqual(opened, ['Ports', '2026-12-10']);
  assert.deepEqual(filled, ['tag:week one']);
  assert.deepEqual(run('nothing'), []);

  assert.deepEqual(parseSpotlightQuery('tag:week one'), { scope: 'tags', courseFilter: '', statusFilter: '', terms: ['week', 'one'] });
});

test('Focus Mode keeps the tag pills on the page', () => {
  const rule = /:scope\.is-focus :is\(([^)]*)\)/.exec(readSourceGroup('styles'))[1];
  assert.doesNotMatch(rule, /pk-nb-chips/);
});
