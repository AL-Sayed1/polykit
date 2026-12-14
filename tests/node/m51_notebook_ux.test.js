'use strict';

// PolyNotebooks UX fixes: permanent delete, the caret around hidden anchors, picture resizing and the
// Overview's radar and mastery models.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m51-'));
process.env.POLYKIT_DATA_DIR = TMP;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const { NotebookStore } = require('../../src/services/notebookStore');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createNotebookCardSync } = require('../../src/services/notes/cardSync');
const { courseCodeOf } = require('../../src/shared/notebookTreeModel');
const { sections } = require('../../src/renderer/features/notebook/editor/fold.js');
const { guardSelection } = require('../../src/renderer/features/notebook/editor/recall/badges.js');
const { dragged } = require('../../src/renderer/features/notebook/editor/image.js');
const { radarItems, masteryByCourse, journalLine, goalOf, streakMilestone, timelineGroups, ago } = require('../../src/renderer/features/notebook/overview.js');

function setup() {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'd-'));
  const notebookStore = new NotebookStore({ dataDir });
  const studyDeckStore = new StudyDeckStore({ dataDir });
  const notebookCardSync = createNotebookCardSync({ notebookStore, studyDeckStore });
  const handlers = new Map();
  const ctx = {
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
    notebookStore,
    studyDeckStore,
    notebookCardSync,
    getMainWindow: () => null,
  };
  require('../../src/main/ipc/notebook/tree').register(ctx);
  const invoke = (channel, payload) => handlers.get(channel)({}, payload);
  const deckCards = () => studyDeckStore._loadRaw().decks.flatMap((d) => [...(d.cards || []), ...(d.archivedCards || [])]);
  return { dataDir, invoke, notebookStore, deckCards };
}

test('delete forever removes one trashed item, its files and its archived cards only', async () => {
  const { dataDir, invoke, notebookStore, deckCards } = setup();
  const { node: book } = await invoke('notebook:createNode', { kind: 'notebook', title: 'Book' });
  const { node: inside } = await invoke('notebook:createNode', { parentId: book.id, title: 'Inside', markdown: 'A :: 1' });
  const { node: other } = await invoke('notebook:createNode', { title: 'Other', markdown: 'B :: 2' });
  assert.equal(deckCards().length, 2);

  // A live item is refused.
  assert.equal((await invoke('notebook:deleteForever', { id: other.id })).success, false);
  await invoke('notebook:trashNode', { id: book.id });
  await invoke('notebook:trashNode', { id: other.id });

  assert.deepEqual(await invoke('notebook:deleteForever', { id: book.id }), { success: true, purged: 2 });
  assert.equal(fs.existsSync(path.join(dataDir, 'notes', '.trash', `${inside.id}.md`)), false);
  assert.deepEqual(notebookStore.getTree({ includeTrashed: true }).nodes.map((n) => n.id), [other.id]);
  assert.deepEqual(deckCards().map((c) => c.prompt), ['B']);

  assert.deepEqual(await invoke('notebook:emptyTrash'), { success: true, purged: 1 });
  assert.deepEqual(notebookStore.getTree({ includeTrashed: true }).nodes, []);
  assert.deepEqual(deckCards(), []);
});

test('the caret never rests inside a hidden anchor', () => {
  const anchors = [{ from: 10, to: 20, line: 1 }];
  const options = { from: null, nextStart: () => 22 };
  const at = (anchor, head = anchor, extra = {}) => guardSelection({ anchor, head }, anchors, { ...options, ...extra });
  assert.equal(at(10), null);
  assert.deepEqual(at(20), { anchor: 10, head: 10 });
  // Moving right from the end of the text goes to the next line.
  assert.deepEqual(at(11, 11, { from: 10 }), { anchor: 22, head: 22 });
  // Taking the tail of a line leaves the anchor; taking the whole line takes it.
  assert.deepEqual(at(5, 20), { anchor: 5, head: 10 });
  assert.deepEqual(at(20, 5), { anchor: 10, head: 5 });
  assert.equal(at(1, 20), null);
});

test('a heading folds up to the next heading of its level or higher', () => {
  const blocks = [['heading', 1, 'A'], ['paragraph', null, 'x'], ['heading', 2, 'B'], ['paragraph', null, 'y'], ['heading', 1, 'A']];
  const nodes = blocks.map(([name, level, textContent]) => ({ type: { name }, attrs: { level }, textContent, nodeSize: 10 }));
  const doc = { content: { size: 50 }, forEach: (fn) => nodes.forEach((n, i) => fn(n, i * 10)) };
  assert.deepEqual(sections(doc).map((s) => [s.key, s.from, s.to]), [['1 A 1', 10, 40], ['2 B 1', 30, 40], ['1 A 2', 50, 50]]);
});

test('a drag changes a picture width within the column', () => {
  assert.deepEqual([dragged(400, -200, 800), dragged(400, 4000, 800), dragged(400, -4000, 800)], [25, 100, 10]);
});

test('the radar lists what is ahead with the deck and notebook to prepare with', () => {
  const now = Date.parse('2026-12-11T09:00:00');
  const sec = (days) => now / 1000 + days * 86400;
  const items = radarItems({
    now,
    codeOf: courseCodeOf,
    assignments: [{ name: 'Lab 3', course_shortname: 'IT6011-A', duedate: sec(5) }, { name: 'Old', duedate: sec(-1) }, { name: 'Far', duedate: sec(90) }],
    quizzes: [{ name: 'Quiz 2', course_shortname: 'IT7005', timeclose: sec(2) }],
    tasks: [{ title: 'Final', isExam: true, dueDate: '2027-01-20', linkedDeckIds: ['d2'] }, { title: 'Chores', dueDate: '2026-12-12' }],
    decks: [{ id: 'd1', title: 'Net', courseCode: 'IT6011' }, { id: 'd2', title: 'Revision', courseCode: 'GENERAL' }],
    notebooks: [{ id: 'nb_1', title: 'IT6011 Networks' }],
  });
  assert.deepEqual(items.map((i) => [i.title, i.kind, i.days, i.deckId, i.notebookId]), [
    ['Quiz 2', 'Quiz', 2, null, null],
    ['Lab 3', 'Assignment', 5, 'd1', 'nb_1'],
    ['Final', 'Exam', 40, 'd2', null],
  ]);
});

test('mastery groups decks by course, most waiting first, and paused decks wait for nothing', () => {
  const courses = masteryByCourse([
    { courseCode: 'A', dueCount: 1, newCount: 0, cardCount: 4, masteredCount: 2 },
    { courseCode: 'B', dueCount: 9, newCount: 1, cardCount: 10, priority: 'paused' },
    { courseCode: 'B', dueCount: 3, newCount: 2, cardCount: 5 },
  ]);
  assert.deepEqual(courses.map((c) => [c.code, c.due, c.fresh, c.cards]), [['B', 3, 2, 15], ['A', 1, 0, 4]]);
});

test('journal preview lines read as prose', () => {
  assert.equal(journalLine('- 09:05 TCP :: [[Transport]] {{reliable}} ^b-abc123'), '09:05 TCP → Transport reliable');
});

test('the daily goal counts what was reviewed and what the daily limits still allow', () => {
  const goal = goalOf({
    dueCount: 12, learningCount: 2, newCount: 38,
    todayCounts: { reviewedToday: 8, newToday: 3 },
    limits: { daily_new_limit: 20, daily_review_limit: 200 },
  });
  assert.deepEqual(goal, { reviewed: 8, learning: 2, due: 10, fresh: 38, remaining: 29, target: 37, percent: 22 });
  // Over the limit nothing more is asked for, and the ring is full only if something was reviewed.
  assert.equal(goalOf({ dueCount: 5, todayCounts: { reviewedToday: 9 }, limits: { daily_review_limit: 4 } }).percent, 100);
  assert.equal(goalOf({}).percent, 0);
});

test('streak badges, the radar timeline and relative times', () => {
  assert.deepEqual(streakMilestone(0), { reached: null, next: 3, toGo: 3 });
  assert.deepEqual(streakMilestone(7), { reached: 7, next: 14, toGo: 7 });
  assert.deepEqual(streakMilestone(400), { reached: 365, next: null, toGo: 0 });
  assert.deepEqual(timelineGroups([{ days: 0 }, { days: 7 }, { days: 8 }]).map((g) => [g.label, g.items.length]), [['Today', 1], ['This week', 1], ['Later', 1]]);
  assert.deepEqual(timelineGroups([{ days: 20 }]).map((g) => g.label), ['Later']);
  const now = Date.parse('2026-03-10T12:00:00Z');
  assert.deepEqual(['2026-03-10T12:00:00Z', '2026-03-10T11:55:00Z', '2026-03-10T09:00:00Z', '2026-03-08T12:00:00Z'].map((t) => ago(t, now)), ['just now', '5m ago', '3h ago', '2d ago']);
});

test('an exam with no course finds the deck made for it by name', () => {
  const [item] = radarItems({
    tasks: [{ isExam: true, title: 'Capstone viva', dueDate: '2026-03-12' }],
    decks: [{ id: 'd1', title: 'Capstone viva' }],
    now: Date.parse('2026-03-10T12:00:00'),
    codeOf: () => null,
  });
  assert.equal(item.deckId, 'd1');
});

