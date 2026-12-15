'use strict';
// Kip reacts only to the student's own exam tasks and varies its mood.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const companion = require('../../src/renderer/deskCompanion');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const examCtx = { nextExam: { title: 'Databases Final', courseCode: 'IT9999' }, examHoursLeft: 9, examTag: '9h', urgentCount: 1, urgentTitle: 'Lab', hr: 14 };

test('the exam countdown reads exam tasks only, never Moodle quizzes or assignments', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src/renderer/features/today/widgets/kipCompanion.js'), 'utf8');
  const body = src.slice(src.indexOf('function findNearestUpcomingExam'), src.indexOf('function computeCompanionProgress'));
  assert.match(body, /t\.completed \|\| !t\.isExam/);
  assert.doesNotMatch(body, /quizzes|assignments/);
});

test('an urgent exam opens the rotation but does not pin the face or the line', () => {
  const faces = Array.from({ length: 12 }, (_, moodSlot) => companion.resolveExpression({ ...examCtx, moodSlot }, {}).expression);
  assert.equal(faces[0], 'exam_crunch');
  assert.ok(faces.filter((f) => f === 'exam_crunch').length <= 2, faces.join());
  assert.ok(new Set(faces).size >= 4, faces.join());
  for (let i = 1; i < faces.length; i++) assert.notEqual(faces[i], faces[i - 1]);

  const calm = Array.from({ length: 4 }, (_, moodSlot) => companion.resolveExpression({ hr: 19, moodSlot }, { weather: 'rain' }).expression);
  assert.ok(new Set(calm).size >= 2, calm.join());

  const lines = companion.buildContextMessages(examCtx);
  const aboutExam = lines.filter((m) => /Databases Final|IT9999/.test(m));
  assert.ok(aboutExam.length >= 1 && aboutExam.length <= lines.length / 3, `${aboutExam.length} of ${lines.length}`);
});

test('a deadline is raised in two turns, then dropped, while a new one is still raised', () => {
  let heard = {};
  let mentions = 0;
  for (let turn = 0; turn < 40; turn++) {
    const id = `s:${turn}`;
    const urgentCount = companion.hasUnheardDeadline(['moodle:1:100'], heard, id) ? 1 : 0;
    const mood = companion.resolveExpression({ urgentCount, moodSlot: turn, hr: 19 }, {}).expression;
    if (mood !== 'urgent_sweat') continue;
    mentions += 1;
    heard = companion.markDeadlinesHeard(['moodle:1:100'], heard, id);
    heard = companion.markDeadlinesHeard(['moodle:1:100'], heard, id); // re-render of the same turn
    assert.equal(companion.hasUnheardDeadline(['moodle:1:100'], heard, id), true, 'the face holds for its turn');
  }
  assert.equal(mentions, 2);
  assert.equal(companion.hasUnheardDeadline(['moodle:1:100', 'moodle:2:200'], heard, 'later'), true);

  const ctx = { urgentCount: 1, urgentTitle: 'Synthetic Lab', hr: 19 };
  assert.ok(companion.buildContextMessages({ ...ctx, mood: 'urgent_sweat' }).every((m) => !/chill/i.test(m)));
  assert.ok(companion.buildContextMessages({ ...ctx, mood: 'deep_think' }).every((m) => !m.includes('Synthetic Lab')));
});
