'use strict';
// Stage K3: Moodle qtype_coderunner attempt-review import (synthetic fixture reproducing the CodeRunner 5.x DOM).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m23-'));
process.env.POLYKIT_DATA_DIR = TMP;
process.on('exit', () => {
  try {
    fs.rmSync(TMP, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
});

const configStore = require('../../src/services/configStore');
const { MoodleClient } = require('../../src/services/moodleClient');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { CODERUNNER_REVIEW_QUESTIONS, FUNCTION_PRELOAD, FUNCTION_SAMPLE, JAVA_SAMPLE } = require('../e2e/fixtures/coderunnerReview');

async function parseReview(questions) {
  const dir = fs.mkdtempSync(path.join(TMP, 'c-'));
  const store = configStore.createConfigStore({ configPath: path.join(dir, 'config.json'), dataDir: dir });
  store.saveConfig({ moodle: { base_url: 'http://localhost:8080', token: 'tok123' } });
  const client = new MoodleClient({ configStore: store });
  client.call = async (fn) => {
    assert.equal(fn, 'mod_quiz_get_attempt_review');
    return { grade: 1, questions };
  };
  return client.getQuizAttemptReview(9001, true);
}

test('function-style Python review → coderunner card with examples, visible tests, preload and sample', async () => {
  const { questions } = await parseReview([CODERUNNER_REVIEW_QUESTIONS[0]]);
  assert.equal(questions.length, 1);
  const c = questions[0];
  assert.equal(c.type, 'coderunner');
  assert.equal(c.language, 'python3');
  assert.equal(c.codeTemplate, 'function');
  assert.match(c.prompt, /count_vowels\(text\)/);
  assert.equal(c.answerPreload, FUNCTION_PRELOAD);
  assert.equal(c.sampleAnswer, FUNCTION_SAMPLE);
  assert.deepEqual(
    c.testCases.map((t) => [t.code, t.expected, t.useAsExample]),
    [
      ['print(count_vowels("banana"))', '3', true],
      ['print(count_vowels("xyz"))', '0', true],
      ['print(count_vowels("AEIOU"))', '5', false],
    ]
  );
  assert.ok(c.testCases.every((t) => !t.hidden), 'hidden tests are never invented');
  assert.match(c.source.lastAnswer, /len\(\[c for c in text/);
  assert.match(c.explanation, /Lower-case the text/);
  assert.doesNotMatch(c.promptHtml || '', /<script|<textarea|<input/);
});

test('program-style C++ review uses stdin tests and no sample answer', async () => {
  const { questions } = await parseReview([CODERUNNER_REVIEW_QUESTIONS[1]]);
  const c = questions[0];
  assert.equal(c.type, 'coderunner');
  assert.equal(c.language, 'cpp');
  assert.equal(c.codeTemplate, 'program');
  assert.equal(c.sampleAnswer, '');
  assert.deepEqual(c.testCases.map((t) => [t.stdin, t.expected]), [['3 4', '7'], ['10 -2', '8']]);
  assert.match(c.answerPreload, /#include <iostream>\nint main\(\)/);
});

test('Java review with a syntax-error block keeps the examples and the author solution', async () => {
  const { questions } = await parseReview([CODERUNNER_REVIEW_QUESTIONS[2]]);
  const c = questions[0];
  assert.equal(c.language, 'java');
  assert.equal(c.codeTemplate, 'function');
  assert.equal(c.sampleAnswer, JAVA_SAMPLE);
  assert.deepEqual(c.testCases.map((t) => t.code), ['System.out.println(doubled(21))']);
});

test('coderunner without CodeRunner markup and unknown qtypes still use the generic fallback', async () => {
  const { questions } = await parseReview([
    { slot: 1, type: 'coderunner', html: '<div class="qtext">Write sum()</div><div class="answer"><textarea>x</textarea></div>' },
    { slot: 2, type: 'stack', html: '<div class="qtext">Differentiate x^2</div><div class="answer"><input type="text" value="2x" /></div>' },
  ]);
  assert.equal(questions[0].type, 'essay');
  assert.equal(questions[1].type, 'shortanswer');
});

test('imported coderunner questions normalize into a deck and dedup on re-import', async () => {
  const { questions } = await parseReview(CODERUNNER_REVIEW_QUESTIONS);
  const store = new StudyDeckStore({ dataDir: fs.mkdtempSync(path.join(TMP, 's-')) });
  const first = store.mergeQuizQuestions({ courseCode: 'IT1000', title: 'Code bank', cards: questions });
  const deckId = first.deck?.id || first.deckId;
  const code = store.getDeck(deckId).cards.filter((c) => c.type === 'coderunner');
  assert.equal(code.length, 3);
  assert.equal(code[0].testCases.length, 3);
  store.mergeQuizQuestions({ courseCode: 'IT1000', title: 'Code bank', targetDeckId: deckId, cards: questions });
  assert.equal(store.getDeck(deckId).cards.filter((c) => c.type === 'coderunner').length, 3);
});
