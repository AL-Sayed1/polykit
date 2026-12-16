'use strict';

// Question weights, what addons print, and addon cards seen again. Pure Node.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m111-'));
process.env.POLYKIT_DATA_DIR = TMP;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));

const { cardWeight, examMarks } = require('../../src/shared/questionTypes');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const configStore = require('../../src/services/configStore');
const { MoodleClient } = require('../../src/services/moodleClient');
const Print = require('../../src/shared/deckPrintModel');
const { printsInOrder } = require('../../src/main/ipc/studyExport');
const Official = require('../../src/shared/officialAddons');

const store = () => new StudyDeckStore({ dataDir: fs.mkdtempSync(path.join(TMP, 's-')) });

test('a question is worth 1 unless it says otherwise, and the exam score counts marks', () => {
  for (const [weight, worth] of [[undefined, 1], [0, 1], [-2, 1], ['3', 3], [0.5, 0.5], [1000, 100]]) assert.equal(cardWeight({ weight }), worth);
  assert.deepEqual(examMarks([{ kind: 'correct', weight: 3 }, { kind: 'wrong' }, { kind: 'ungraded', weight: 10 }]), { earned: 3, total: 4, percent: 75 });
});

test('weight survives saving, export and import, and saved exams are scored by it', () => {
  const s = store();
  const deck = s.createDeck({ title: 'W', cards: [{ type: 'essay', prompt: 'A', weight: 3 }, { type: 'essay', prompt: 'B', weight: 1 }] });
  assert.deepEqual(deck.cards.map((c) => c.weight), [3, undefined]);
  assert.equal(s.importDeck(s.exportDeck(deck.id)).cards[0].weight, 3);
  const res = s.saveExamAttempt(deck.id, { items: [{ cardId: deck.cards[0].id, kind: 'correct', weight: 3 }, { cardId: deck.cards[1].id, kind: 'wrong' }] });
  assert.equal(res.attempt.scorePct, 75);
  assert.equal(res.attempt.earnedMarks, 3);
  assert.equal(res.attempt.totalMarks, 4);
  const again = s.updateExamAttemptSelfGrade(deck.id, res.attempt.id, deck.cards[1].id, true);
  assert.equal(again.attempt.scorePct, 100);
});

test('Moodle marks become weights', async () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'c-'));
  const config = configStore.createConfigStore({ configPath: path.join(dir, 'config.json'), dataDir: dir });
  config.saveConfig({ moodle: { base_url: 'http://localhost:8080', token: 'tok' } });
  const client = new MoodleClient({ configStore: config });
  const q = (slot, maxmark) => ({ slot, type: 'essay', maxmark, html: '<div class="qtext">Question ' + slot + '</div>' });
  client.call = async () => ({ grade: 1, questions: [q(1, 3), q(2, '1.00'), q(3, '2,5'), q(4, undefined)] });
  const { questions } = await client.getQuizAttemptReview(5, true);
  assert.deepEqual(questions.map((x) => x.weight), [3, undefined, 2.5, undefined]);
});

test('an addon card pulled again gains what the new review shows, without a duplicate', () => {
  const s = store();
  const card = (tests, extra = {}) => ({ type: 'demo:code', prompt: 'Write it', data: { tests, solution: '', ...extra }, source: { kind: 'moodle_quiz', matchKey: 'k' } });
  const first = s.mergeQuizQuestions({ courseCode: 'IT1', title: 'Q', cards: [card([{ id: 'a' }])] });
  const id = first.deck?.id || first.deckId;
  s.mergeQuizQuestions({ courseCode: 'IT1', title: 'Q', targetDeckId: id, cards: [{ ...card([{ id: 'a' }, { id: 'b' }], { solution: 'x' }), weight: 4 }] });
  const cards = s.getDeck(id).cards;
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0].data.tests.map((t) => t.id), ['a', 'b']);
  assert.equal(cards[0].data.solution, 'x');
  assert.equal(cards[0].weight, 4);
});

test('what an addon prints is rebuilt block by block; unsafe or unknown blocks are dropped', () => {
  const deck = { title: 'P', cards: [{ type: 'demo:code', prompt: 'Draw', weight: 2 }, { type: 'demo:code', prompt: 'Off', answerText: 'plain' }] };
  const prints = [{ label: 'Demo', blocks: [{ kind: 'drawing', svg: '<svg viewBox="0 0 1 1"></svg>' }, { kind: 'rich', html: '<img onerror=x>' }, { kind: 'drawing', svg: '<img>' }, { kind: 'picture', src: 'https://example.org/a.png' }], answer: [{ kind: 'code', title: 'S', text: 'x' }] }, null];
  const [drawn, off] = Print.build(deck, prints).questions;
  assert.equal(drawn.label, 'Demo · 2 marks');
  assert.deepEqual(drawn.blocks.map((b) => b.kind), ['drawing']);
  assert.match(drawn.blocks[0].svg, /xmlns=/);
  assert.equal(drawn.answer[0].kind, 'code');
  assert.equal(off.label, 'Flashcard');
});

test('what addons drew is matched to the exported cards in order', () => {
  assert.deepEqual(printsInOrder([{ id: 'a' }, { id: 'b' }], { b: 1 }), [null, 1]);
  assert.deepEqual(printsInOrder([{ id: 'a' }], 'nonsense'), []);
  const cards = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}` }));
  const big = Object.fromEntries(cards.map((c) => [c.id, 'x'.repeat(5.5 * 1024 * 1024)]));
  const kept = printsInOrder(cards, { ...big, c0: 'y'.repeat(7 * 1024 * 1024) });
  assert.equal(kept[0], null, 'one oversized card is dropped');
  assert.equal(kept.filter(Boolean).length, 27, 'and the rest are kept up to the total');
});

test('a printed note carries what addons drew for its questions', () => {
  const { printable } = require('../../src/main/ipc/notebook/export');
  const card = { id: 'card_1', type: 'demo:code', prompt: 'Draw' };
  const ctx = {
    notebookStore: { readPage: () => ({ title: 'N', markdown: '' }), findPage: () => null, attachmentPath: () => '' },
    studyDeckStore: { notebookCardsForPage: () => [{ blockId: 'b-abc123', card }] },
  };
  const drawn = { blocks: [{ kind: 'lines', count: 2 }], answer: [] };
  assert.deepEqual(printable(ctx, { pageId: 'pg_abcdef1234567890' }, { card_1: drawn }).cards['b-abc123'].print, drawn);
  assert.equal(printable(ctx, { pageId: 'pg_abcdef1234567890' }).cards['b-abc123'].print, undefined);
});

test('the official addons catalog filters by category and words', () => {
  for (const addon of Official.LIST) assert.ok(Official.CATEGORIES.includes(addon.category), addon.id);
  const ids = (category, query) => Official.LIST.filter((a) => Official.matches(a, category, query)).map((a) => a.id);
  assert.equal(ids().length, Official.LIST.length);
  assert.deepEqual(ids('Games'), ['kip-arcade']);
  assert.deepEqual(ids('', 'MAP country'), ['atlas']);
  assert.deepEqual(ids('Games', 'map'), []);
});

test('CodeRunner is an official addon', () => {
  const addon = Official.find('coderunner');
  const pick = (...names) => Official.pickAsset(addon, names.map((name) => ({ name })))?.name;
  assert.equal(pick('anything at all.pkaddon', 'notes.txt'), 'anything at all.pkaddon');
  assert.equal(pick('atlas-1.0.0.pkaddon', 'coderunner-1.2.0.pkaddon'), 'coderunner-1.2.0.pkaddon');
  assert.equal(pick('atlas.pkaddon', 'coderunner-extra-1.0.0.pkaddon'), undefined);
  assert.equal(pick('coderunner.zip'), undefined);
});
