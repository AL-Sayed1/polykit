'use strict';

// Marking typed numbers, and cards whose answer is only text or not known at all (src/shared/answerCheck.js).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Answers = require('../../src/shared/answerCheck');
const widgets = require('../../src/renderer/studyQuestionWidgets.js');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');

test('a minus before a power is not part of what is raised', () => {
  const cases = { '-2^2': -4, '(-2)^2': 4, '2^-1': 0.5, '2^3^2': 512, '3-2^2': -1, '-2*-3': 6, '-{x}^2': -9, '2*-x^2': -18 };
  for (const [formula, value] of Object.entries(cases)) assert.equal(Answers.evaluateFormula(formula, { x: 3 }), value, formula);
});

test('typed numbers are read the way people write them', () => {
  const right = { '.5': 0.5, '+5': 5, '−4': -4, '1,000': 1000, '1,250.5': 1250.5, '3,14': 3.14, '6.02e23': 6.02e23, '6.02 × 10^23': 6.02e23, '1.6x10⁻¹⁹': 1.6e-19 };
  for (const [typed, value] of Object.entries(right)) assert.equal(Answers.checkNumericInput(typed, value, 0).ok, true, typed);
  assert.equal(Answers.checkNumericInput('12 kg', 12, 0, 'kg').ok, true);
  assert.equal(Answers.checkNumericInput('5 /s', 5, 0, '/s').ok, true);
  assert.equal(Answers.checkNumericInput('12 g', 12, 0, 'kg').ok, false);
  for (const typed of ['1/2', '1 000', '1.2.3', '1-3', 'one', '']) assert.equal(Answers.checkNumericInput(typed, 1, 0).ok, false, `${typed} is not 1`);
});

test('the number in an answer written as text', () => {
  const cases = { '1/2': 0.5, '9.8 m/s2': 9.8, 'x = 5': 5, 'about 5 kg': 5, '3 x 10^8 m/s': 3e8, '25 degrees': 25, '-5': -5 };
  for (const [text, value] of Object.entries(cases)) assert.equal(Answers.numberFromText(text), value, text);
  for (const text of ['', 'see the notes', '12 or 14']) assert.ok(Number.isNaN(Answers.numberFromText(text)), text);
});

test('small results are shown as they are, never as 0', () => {
  assert.deepEqual([1.6e-19, 0.00012345678, 2 / 3, 1234.56789, 0].map((n) => Answers.roundAnswer(n)), [1.6e-19, 0.0001235, 0.6667, 1234.5679, 0]);
});

test('a number card whose answer is not known is not marked against 0', () => {
  for (const type of ['numerical', 'calculated']) {
    const card = { id: 'c1', type, prompt: 'How long?', numericAnswer: null, answerText: '', tolerance: 0 };
    assert.equal(Answers.getMarking(card), 'self');
    assert.equal(widgets.gradeExamType(card, new Map([['c1', '0']]), new Map()).kind, 'ungraded');
    assert.equal(widgets.gradeExamType(card, new Map([['c1', '7']]), new Map([['c1', true]])).kind, 'correct', 'the person says so');
  }
  assert.equal(Answers.getMarking({ type: 'numerical', numericAnswer: 0 }), 'auto', '0 itself is an answer');
});

test('options named by the answer text: the whole option, not a part of it', () => {
  const named = (answerText, options) => [...Answers.getCorrectOptions({ type: 'mcq', answerText, options })];
  assert.deepEqual(named('10', ['1', '10', '']), [1]);
  assert.deepEqual(named('A, C', ['A', 'B', 'C']), [0, 2]);
  assert.deepEqual(named('The answer is Paris.', ['Par', 'Paris', 'London']), [1]);
  assert.deepEqual(named('C++', ['C', 'C++']), [1]);
});

test('saving a deck keeps the right option and reads numbers out of the answer', () => {
  const store = new StudyDeckStore({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m153-')) });
  const deck = store.createDeck({
    title: 'Numbers',
    cards: [
      { type: 'mcq', prompt: 'Pick C', options: ['A', '', 'C', 'D'], correctIndices: [2] },
      { type: 'numerical', prompt: 'Half', answerText: '1/2' },
      { type: 'numerical', prompt: 'Gravity', answerText: '9.8 m/s2' },
      { type: 'numerical', prompt: 'Unknown', numericAnswer: null, answerText: '' },
    ],
  });
  const [mcq, half, gravity, unknown] = store.getDeck(deck.id).cards;
  assert.deepEqual([mcq.options, mcq.correctIndices], [['A', 'C', 'D'], [1]]);
  assert.deepEqual([half.numericAnswer, gravity.numericAnswer, unknown.numericAnswer], [0.5, 9.8, null]);
});
