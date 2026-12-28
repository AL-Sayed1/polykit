'use strict';

// Asking Study Hub cards from an addon (api.study.queue, api.study.mountQuestion): how much of an answer is right, the
// queue an addon gets, and the addon skill's stand-ins. The panel itself is tried in the real app by
// tests/e2e/tier3_study_panel.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scoreAnswer, getMarking, getAnswerPoints, findNearMiss } = require('../../src/shared/answerCheck');
const StudyQueue = require('../../src/shared/studyQueue');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');

const mark = (card, answer, opts) => {
  const { score, tag, correct } = scoreAnswer(card, answer, opts);
  assert.equal(correct, score === 1, 'correct means all of it');
  return [Math.round(score * 100) / 100, tag];
};

test('each part of an answer counts, and wrong picks take away from right ones', () => {
  const multi = { type: 'mcq', options: ['a', 'b', 'c', 'd'], correctIndices: [0, 1] };
  assert.deepEqual(mark(multi, [0, 1]), [1, '']);
  assert.deepEqual(mark(multi, [0]), [0.5, 'partly']);
  assert.deepEqual(mark(multi, [0, 2]), [0, 'missed']);
  assert.deepEqual(mark(multi, [0, 1, 2, 3]), [0, 'missed'], 'ticking everything earns nothing');
  assert.deepEqual(mark({ type: 'truefalse', answerText: 'True' }, [0]), [1, '']);

  const match = { type: 'match', pairs: [{ prompt: 'x', match: '1' }, { prompt: 'y', match: '2' }, { prompt: 'z', match: '' }] };
  assert.deepEqual(mark(match, { 0: '1', 1: '1' }), [0.5, 'partly'], 'a row without an answer is not counted');

  const cloze = { type: 'cloze', blanks: [{ answer: 'Paris', acceptedAnswers: ['Paris', 'paris city'] }, { kind: 'numerical', answer: '3.14', tolerance: 0.01 }] };
  assert.deepEqual(mark(cloze, { 1: 'paris', 2: '3.145' }), [1, '']);
  assert.deepEqual(mark(cloze, { 1: 'paris', 2: '9' }), [0.5, 'partly']);
  assert.deepEqual(mark({ type: 'ddwtos', gaps: [{ answer: 'up' }, { answer: 'down' }] }, { 1: 'up', 2: 'up' }), [0.5, 'partly']);
});

test('ordering counts places, or neighbours when the card asks for relative order', () => {
  const card = { type: 'ordering', items: ['a', 'b', 'c', 'd'] };
  assert.deepEqual(mark(card, ['a', 'b', 'c', 'd']), [1, '']);
  assert.deepEqual(mark(card, ['d', 'a', 'b', 'c']), [0, 'order']);
  assert.deepEqual(mark({ ...card, gradingMode: 'relative' }, ['d', 'a', 'b', 'c']), [0.67, 'order'], 'one step out of place breaks one pair');
  assert.deepEqual(mark({ ...card, gradingMode: 'relative' }, ['a', 'b', 'c', 'd']), [1, '']);
});

test('numbers: right within the tolerance, and a wrong power of ten is named', () => {
  const card = { type: 'numerical', numericAnswer: 4500, tolerance: 5 };
  assert.deepEqual(mark(card, '4498'), [1, '']);
  assert.deepEqual(mark(card, '4.5'), [0, 'scale']);
  assert.deepEqual(mark(card, '4400'), [0, 'missed']);
  assert.deepEqual(mark({ type: 'calculated', formula: '{a}*2' }, '14', { calc: { expected: 14, tolerance: 0.01 } }), [1, '']);
  assert.deepEqual(mark({ type: 'numerical', numericAnswer: 0, tolerance: 0.01 }, '10'), [0, 'missed']);
});

test('a word one letter off is offered as a typo, never a formula or a year', () => {
  assert.equal(findNearMiss('mitocondria', ['Mitochondria']), 'Mitochondria');
  assert.equal(findNearMiss('mitohcondria', ['Mitochondria']), 'Mitochondria', 'two letters swapped');
  assert.equal(findNearMiss('Mitochondrai', ['Mitochondria']), 'Mitochondria');
  assert.equal(findNearMiss('ribosome', ['Mitochondria']), '');
  assert.equal(findNearMiss('1915', ['1914']), '');
  assert.equal(findNearMiss('H2SO3', ['H2SO4']), '');
  assert.equal(findNearMiss('cat', ['car']), '', 'short words are different words');
  const res = scoreAnswer({ type: 'shortanswer', acceptedAnswers: ['Cellulose'] }, 'celulose');
  assert.deepEqual([res.score, res.near], [0, 'Cellulose'], 'it counts only when the person says so');
});

test('no answer is a skip, and only the person marks what PolyKit cannot', () => {
  const card = { type: 'mcq', options: ['a', 'b'], correctIndices: [0] };
  for (const none of [undefined, [], '']) assert.deepEqual(mark(card, none), [0, 'skipped']);
  assert.deepEqual(mark({ type: 'cloze', blanks: [{ answer: 'x' }] }, { 1: ' ' }), [0, 'skipped']);
  assert.equal(getMarking({ type: 'flashcard' }), 'self');
  assert.equal(getMarking({ type: 'essay' }), 'self');
  assert.equal(getMarking({ type: 'mcq', options: ['a'] }), 'self', 'no answer key yet');
  assert.equal(getMarking({ type: 'ordering', items: ['a', 'b'], answerKnown: false }), 'self');
  assert.equal(getMarking({ type: 'quiz-demo:pin' }), 'addon');
  assert.equal(scoreAnswer({ type: 'essay' }, 'text').score, null);
  assert.deepEqual(getAnswerPoints({ answerText: 'Because:\n- light\n- water\n3. air' }), ['light', 'water', 'air']);
  assert.deepEqual(getAnswerPoints({ answerText: 'One sentence.\n- one dash' }), []);
});

const tempStore = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-study-hook-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return new StudyDeckStore({ dataDir: dir });
};

test('the queue follows the scheduler and the daily limits, and leaves the scheduling data out', (t) => {
  const store = tempStore(t);
  const cards = Array.from({ length: 30 }, (_, i) => ({ type: i % 2 ? 'flashcard' : 'shortanswer', prompt: `Q${i}`, answerText: `A${i}`, acceptedAnswers: i % 2 ? [] : [`A${i}`] }));
  const deck = store.createDeck({ title: 'Sample', courseCode: 'BIO101', cards });
  const ask = (opts) => StudyQueue.shape(store.buildStudyQueue(StudyQueue.toStoreOptions(opts)), opts);

  const all = ask({});
  assert.equal(all.total, 30);
  assert.equal(all.cards.length, 20, 'twenty new cards a day');
  assert.deepEqual(Object.keys(all.cards[0]).sort(), ['cardId', 'courseCode', 'deckId', 'deckTitle', 'marking', 'status', 'type']);
  assert.deepEqual([all.cards[0].status, all.cards[0].marking, all.cards[1].marking], ['new', 'auto', 'self']);

  store.reviewCard(deck.id, all.cards[0].cardId, 3);
  assert.equal(ask({}).left.new, 19);
  assert.equal(ask({ limit: 5 }).cards.length, 5);
  assert.equal(ask({ limit: 5 }).available, 19);
  assert.ok(ask({ types: ['flashcard'] }).cards.every((c) => c.type === 'flashcard'));
  assert.equal(ask({ due: false, deckIds: [deck.id] }).cards.length, 30, 'practice when nothing is due');
  assert.equal(ask({ deckIds: ['deck_none'] }).total, 0);
});

test('queue options are checked with a message that says what to write', () => {
  assert.throws(() => StudyQueue.toStoreOptions({ deckIds: [] }), /leave it out for all of them/);
  assert.throws(() => StudyQueue.toStoreOptions({ deckIds: 'deck_1' }), /deckIds is a list/);
  assert.throws(() => StudyQueue.toStoreOptions({ deck: 'deck_1' }), /no "deck" option \(deckIds, types, due, limit\)/);
  assert.throws(() => StudyQueue.toStoreOptions({ limit: 0 }), /1 to 500/);
  assert.throws(() => StudyQueue.toStoreOptions({ due: 'yes' }), /true or false/);
});

test('the addon skill can test an addon that asks cards', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-quiz-addon-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'quiz-demo', name: 'Quiz Demo', version: '1.0.0', polykit: '>=4.3.1', main: 'main.js', renderer: { scripts: ['app.js'] } }));
  fs.writeFileSync(path.join(dir, 'main.js'), "exports.activate = (api) => { api.ipc.handle('count', () => api.study.queue({ types: ['mcq'] }).total); };");
  fs.writeFileSync(path.join(dir, 'app.js'), `PolyKitAddons.register('quiz-demo', (api) => {
    const tell = (...r) => api.toast(JSON.stringify(r));
    api.views.add({ id: 'quiz-demo', title: 'Quiz', html: '<div id="quiz-demo-host"></div>', onShow: async () => {
      const { cards } = await api.study.queue({ limit: 2, deckIds: ['deck_bio'] });
      const host = document.getElementById('quiz-demo-host');
      for (const card of cards) await api.study.mountQuestion(host, { ...card, onAnswer: (r) => tell('answer', r.score), onRated: (r) => tell('rated', r.score, r.rating) });
    } });
  });`);
  const skill = path.join(__dirname, '..', '..', 'ai-skill', 'skills', 'polykit-addon', 'scripts', 'lib');
  const { check, format } = require(path.join(skill, 'check'));
  const checked = check(dir);
  assert.ok(checked.ok, format(checked));
  const { loadAddon } = require(path.join(skill, 'harness'));
  const h = await loadAddon(dir, { quiet: true });
  t.after(() => h.close());
  assert.equal(await h.invoke('count'), 1);
  h.app.api.views.show('quiz-demo');
  await h.settle();
  const [flashcard, typed] = h.app.questions;
  assert.deepEqual([flashcard.cardId, typed.cardId], ['card_b1', 'card_b2']);
  flashcard.answer('');
  flashcard.rate(1);
  typed.answer('Cellulose');
  typed.rate(3);
  typed.rate(4);
  assert.deepEqual(h.app.toasts.map((x) => JSON.parse(x)), [['answer', null], ['rated', 0, 1], ['answer', 1], ['rated', 1, 3]]);
  assert.equal((await h.app.api.study.queue({ deckIds: ['deck_bio'] })).cards.length, 1, 'rated cards leave the queue');
  await assert.rejects(h.app.api.study.queue({ deckIds: [] }), /leave it out/);
  await assert.rejects(h.app.api.study.mountQuestion(h.app.document.body, { deckId: 'deck_bio', cardId: 'nope' }), /no card "nope"/);
});

test('an addon over the older size limits has to ask for PolyKit 4.3.1', () => {
  const { allowsOldLimits } = require('../../ai-skill/skills/polykit-addon/scripts/lib/check');
  assert.equal(allowsOldLimits('>=4.3.0'), true);
  assert.equal(allowsOldLimits(undefined), true);
  assert.equal(allowsOldLimits('>=4.3.1'), false);
});
