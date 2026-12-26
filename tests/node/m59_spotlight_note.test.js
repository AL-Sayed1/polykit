const test = require('node:test');
const assert = require('node:assert/strict');
const note = require('../../src/renderer/features/spotlight/noteCommand');
const Spotlight = require('../../src/renderer/spotlightParser');

const known = note.knownCourses({
  courses: [{ code: 'IT6011', title: 'Software Engineering Studio' }],
  classSchedule: { courses: [{ subject: 'EN', courseNumber: '5010', title: 'Technical Communication' }] },
});

test('+note is a Spotlight command, with partial typing offering it', () => {
  assert.deepEqual(Spotlight.detectSpotlightCommand('+note  hello'), { kind: 'note', body: 'hello' });
  assert.deepEqual(Spotlight.detectSpotlightCommand('+notes'), { kind: 'note', body: '' });
  assert.equal(Spotlight.detectSpotlightCommand('+no').kind, 'menu');
});

test('course codes become tags a course notebook can find; other text is untouched', () => {
  const parsed = note.parse('it 6011 and EN5010: ask about #exam {{IT6011}} https://x.test/IT6011 in May 2026', known);
  assert.equal(parsed.text, '#IT6011 and #EN5010: ask about #exam {{IT6011}} https://x.test/IT6011 in May 2026');
  assert.deepEqual(parsed.courses.map((c) => c.code), ['IT6011', 'EN5010']);
  assert.deepEqual(parsed.tags, ['exam']);
  assert.equal(parsed.isCard, true);
  assert.equal(note.parse('#IT6011 already tagged', known).text, '#IT6011 already tagged');
  assert.equal(note.parse('RTO :: time to restore', known).isCard, true);
  assert.equal(note.parse('plain thought', known).isCard, false);
});

test('Enter on an empty +note opens the journal; with text it saves, and Edit prefills the sheet', () => {
  const calls = [];
  const deps = {
    state: { classSchedule: { courses: [{ subject: 'IT', courseNumber: '6011', title: 'Software Engineering Studio' }] } },
    capture: (text) => calls.push(['capture', text]),
    openJournal: () => calls.push(['journal']),
    openSheet: (text) => calls.push(['sheet', text]),
  };
  const empty = note.previewItem('   ', deps);
  assert.equal(empty.edit, undefined);
  empty.action();
  const typed = note.previewItem('IT6011 rubric', deps);
  assert.equal(typed.footer, 'Linked to Software Engineering Studio');
  typed.action();
  typed.edit();
  assert.deepEqual(calls, [['journal'], ['capture', '#IT6011 rubric'], ['sheet', '#IT6011 rubric']]);
});

test('@Notebook gives a pill, brackets a two-word name and is not read as a course code', () => {
  const notebooks = ['IT6011', 'Data Structures'];
  const parsed = note.parse('@IT6011 and @data structures heaps @nobody', known, notebooks);
  assert.equal(parsed.text, '@IT6011 and @[[Data Structures]] heaps @nobody');
  assert.deepEqual(parsed.notebooks, ['Data Structures', 'IT6011']);
  assert.deepEqual(parsed.courses, []);
  const item = note.previewItem('@Data Structures heaps', { state: {}, notebooks, capture() {}, openJournal() {}, openSheet() {} });
  assert.deepEqual(item.chips.map((c) => c.text), ['@Data Structures']);
  assert.equal(item.footer, 'Tagged to notebook Data Structures');
});
