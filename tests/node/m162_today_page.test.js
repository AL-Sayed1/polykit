'use strict';
// Today's page: every card keeps the place and size it was given, pages from earlier versions look as they did, course
// cards follow the course addons, and what the cards that need no addon work out.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const grid = require('../../src/shared/bentoGrid');
const { DashboardLayoutStore } = require('../../src/services/dashboardLayoutStore');
const { createTodayApi } = require('../../src/services/content/today');
const { create: createCourseCards } = require('../../src/renderer/features/today/bento/courseCards');
const { SHAPES, CATEGORIES } = require('../../src/renderer/features/today/bento/dock');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m162-'));
const dir = () => fs.mkdtempSync(path.join(TMP, 'd-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const COURSE = grid.COURSE_WIDGETS;
const card = (widget, x, y, w, h) => ({ i: widget, widget, x, y, w, h });
const page = (items, extra = {}) => ({ version: grid.VERSION, breakpoints: { lg: items }, customWidgets: [], ...extra });
const at = (layout, bp = 'lg') => Object.fromEntries(grid.layoutForBreakpoint(layout, bp).map((it) => [it.i, [it.x, it.y, it.w, it.h]]));
const noCourses = (it) => COURSE.includes(it.widget) || it.widget === 'pinned-strip';

/** What PolyKit 4.4.0 drew of a layout, from its own source: no hidden cards, and their neighbour wider. */
function drawnBefore(layout, bp, hidden) {
  const items = grid.layoutForBreakpoint({ ...layout, before: true }, bp);
  return Object.fromEntries(grid.compact(grid.withoutHidden(items, hidden), grid.COLS[bp]).map((it) => [it.i, [it.x, it.y, it.w, it.h]]));
}

test('a page saved by an earlier version is drawn as it was, at every width, and what was hidden stays in the file', () => {
  const pages = [
    grid.formerDefaultLayout(),
    page([card('kip-companion', 0, 0, 6, 10), card('coursework-updates', 6, 0, 6, 10), card('timetable', 0, 10, 8, 13), card('quick-tasks', 8, 10, 4, 6), card('deadlines', 8, 16, 4, 7)]),
  ];
  for (const old of pages) {
    for (const hidden of [noCourses, () => false]) {
      const now = grid.settle(old, hidden);
      for (const bp of ['lg', 'md', 'sm']) assert.deepEqual(at(now, bp), drawnBefore(old, bp, hidden), bp);
      assert.deepEqual(now.breakpoints, old.breakpoints);
      assert.equal(grid.settle(now, () => true), now, 'settled once');
      // The first change makes what is on screen the saved page.
      const own = grid.addItem(now, { i: 'sticky-note', widget: 'sticky-note', w: 3, h: 4 });
      assert.equal(own.before, undefined);
      assert.deepEqual(own.breakpoints.lg.map((it) => it.i).sort(), ['sticky-note', ...old.breakpoints.lg.map((it) => it.i)].sort(), 'what is away stays in the file for a computer that has courses');
      assert.equal(own.base, undefined);
      const { 'sticky-note': _note, ...rest } = at(own);
      assert.deepEqual(rest, at(now));
    }
  }
});

test('a card put away can be added again, and an arranged page gives it a place below', () => {
  const page = grid.takeOver(grid.settle(grid.formerDefaultLayout(), noCourses));
  const before = at(page);
  const pinned = grid.addItem(page, { i: 'pinned-strip', widget: 'pinned-strip', w: 12, h: 2 });
  assert.equal(grid.isAway(pinned, 'pinned-strip'), false);
  assert.equal(pinned.breakpoints.lg.filter((it) => it.i === 'pinned-strip').length, 1);
  const full = grid.addCourseCards(pinned);
  const { deadlines, announcements, 'coursework-updates': updates, 'pinned-strip': strip, ...rest } = at(full);
  assert.deepEqual(rest, before, 'nothing the person placed moves');
  assert.ok([deadlines, updates, announcements, strip].every(([, y]) => y >= 26), 'below the rest');
  assert.deepEqual(full.away, []);
});

test('a narrow window keeps every height, puts cards side by side where they fit and never overlaps', () => {
  const layout = grid.defaultLayout();
  const heights = Object.fromEntries(layout.breakpoints.lg.map((it) => [it.i, it.h]));
  for (const bp of ['md', 'sm']) {
    const items = grid.layoutForBreakpoint(layout, bp);
    for (const it of items) assert.equal(it.h, heights[it.i], `${bp} ${it.i}`);
    assert.ok(!items.some((a) => items.some((b) => grid.collides(a, b))));
  }
  const md = at(layout, 'md');
  assert.equal(md['quick-tasks'][1], md['next-exam'][1], 'side by side in the wide page, side by side here');
});

test('the first page: the new default for a new person, the page they know for everybody else', () => {
  const fresh = new DashboardLayoutStore({ dataDir: dir() });
  fresh.begin({ newPerson: true });
  assert.deepEqual(fresh.get().layout, grid.defaultLayout());
  assert.equal(fresh.get().isDefault, true);

  const known = new DashboardLayoutStore({ dataDir: dir() });
  known.begin({ newPerson: false });
  assert.deepEqual(known.get().layout, grid.formerDefaultLayout());
  assert.equal(known.get().isDefault, true, 'PolyKit Sync leaves a page nobody arranged alone');
  known.begin({ newPerson: true });
  assert.equal(known.get().layout.base, grid.BASE.former, 'written once');
  assert.deepEqual(known.reset().layout, grid.defaultLayout(), 'Reset gives the new page');
});

test('a layout from another program keeps what this computer knows about its own page', async () => {
  const layout = new DashboardLayoutStore({ dataDir: dir() });
  layout.begin();
  const first = layout.get();
  layout.save(grid.settle(first.layout, noCourses), { expectedRevision: first.revision });
  const { today: api } = createTodayApi({ stores: { today: () => ({ layout }) }, prepare: async () => {}, read() {}, write: (fn) => fn() });
  const seen = api.read();
  assert.deepEqual(Object.keys(seen.layout).sort(), ['breakpoints', 'customWidgets', 'version']);
  const items = seen.layout.breakpoints.lg.filter((it) => it.i !== 'announcements').map((it) => (it.i === 'quick-tasks' ? { ...it, h: 9 } : it));
  await api.write({ ...seen.layout, breakpoints: { lg: items } }, { expectedRevision: seen.revision });
  const now = layout.get();
  assert.equal(now.layout.exact, true);
  assert.deepEqual(now.layout.away, ['pinned-strip', 'coursework-updates', 'deadlines']);
  assert.equal(now.isDefault, false);
});

function courseCardsOn(layout) {
  const memory = new Map();
  const before = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k) };
  const state = { layout, courses: false, line: null, saves: 0, later: [] };
  const element = () => {
    const on = {};
    return { setAttribute() {}, addEventListener: (type, fn) => { on[type] = fn; }, remove() { state.line = null; }, press: (answer) => on.click({ target: { closest: () => ({ dataset: { ask: answer } }) } }) };
  };
  const cards = createCourseCards({
    host: { ownerDocument: { createElement: element }, before: (el) => { state.line = el; } },
    grid,
    hasCourses: () => state.courses,
    layout: () => state.layout,
    save: (next) => { state.layout = next; state.saves += 1; },
    refresh() {},
    reveal() {},
    later: (fn) => state.later.push(fn),
  });
  const turn = (courses) => {
    state.courses = courses;
    cards.follow();
    for (const fn of state.later.splice(0)) fn();
  };
  return { state, turn, done: () => { globalThis.localStorage = before; } };
}

test('course cards join an untouched page by themselves, below the rest, and leave with the addon', () => {
  const { state, turn, done } = courseCardsOn(grid.defaultLayout());
  try {
    const own = at(state.layout);
    turn(true);
    const { deadlines, announcements, 'coursework-updates': updates, ...rest } = at(state.layout);
    assert.deepEqual(rest, own, 'nothing else moves');
    assert.deepEqual([deadlines[1], updates[1], announcements[1]], [16, 16, 16]);
    assert.equal(grid.isUntouched(state.layout), true);
    assert.equal(state.line, null, 'nobody is asked');
    turn(false);
    assert.deepEqual(state.layout, grid.defaultLayout());
  } finally { done(); }
});

test('a page somebody arranged is asked once, and nothing on it moves', () => {
  const mine = page([card('timetable', 0, 0, 8, 10), card('quick-tasks', 8, 0, 4, 10)], { exact: true });
  const { state, turn, done } = courseCardsOn(mine);
  try {
    turn(true);
    assert.ok(state.line);
    assert.equal(state.saves, 0);
    state.line.press('no');
    turn(true);
    assert.equal(state.line, null, 'an answer holds');
    turn(false);
    turn(true);
    state.line.press('add');
    const { timetable, 'quick-tasks': tasks, ...added } = at(state.layout);
    assert.deepEqual([timetable, tasks], [[0, 0, 8, 10], [8, 0, 4, 10]]);
    assert.deepEqual(Object.keys(added).sort(), [...COURSE].sort());
    const saved = state.layout;
    turn(false);
    assert.equal(state.layout, saved, 'the addon is gone, the cards stay where they were put');
  } finally { done(); }
});

test('an addon that is a moment late at a start changes nothing', () => {
  const { state, done } = courseCardsOn(grid.addCourseCards(grid.defaultLayout()));
  try {
    const before = state.layout;
    const cards = createCourseCards({ host: null, grid, hasCourses: () => state.courses, layout: () => state.layout, save: () => { state.saves += 1; }, refresh() {}, reveal() {}, later: (fn) => state.later.push(fn) });
    cards.follow();
    state.courses = true;
    for (const fn of state.later) fn();
    assert.equal(state.saves, 0);
    assert.equal(state.layout, before);
  } finally { done(); }
});

test('every built-in card can be found in Customize, with a drawing of its own', () => {
  const widgets = path.join(__dirname, '../../src/renderer/features/today/widgets');
  const ids = fs.readdirSync(widgets).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(widgets, f), 'utf8').match(/registerWidget\(\{\s+id: '([a-z-]+)'/)?.[1]).filter(Boolean);
  const listed = CATEGORIES.flatMap((c) => c.widgets);
  for (const id of ids.filter((x) => !grid.FIXED_WIDGETS.includes(x))) {
    assert.ok(listed.includes(id), `${id} has a section`);
    assert.ok(SHAPES[id], `${id} has a drawing`);
  }
});

/* ---------------------------------------------------------------- the cards */

const Day = require('../../src/renderer/features/today/widgets/myDay');
const Week = require('../../src/renderer/features/today/widgets/weekAhead');
const Exam = require('../../src/renderer/features/today/widgets/nextExam');
const now = new Date(2026, 9, 14, 10, 30).getTime(); // a Wednesday
const TODAY = '2026-10-14';
const lesson = (title, sortTime, endTime, dateKey = TODAY) => ({ type: 'schedule', title, sortTime, endTime, dateKey, allDay: false });

test('Your Day: what is on, the free time up to the next class, and tasks at their hour or any time', () => {
  const tasks = [{ id: 'a', title: 'Hand in', dueDate: TODAY, dueTime: '15:00' }, { id: 'b', title: 'Read', planDate: TODAY }, { id: 'c', title: 'Later', dueDate: '2026-11-20' }];
  const day = Day.arrange({
    now,
    tasks,
    items: [lesson('Maths', '08:00', '09:00'), lesson('Physics', '12:00', '13:00'), { type: 'todo', todoId: 'a', title: 'Hand in', dateKey: TODAY, sortTime: '15:00' }, lesson('Art', '09:00', '10:00', '2026-10-15')],
  });
  assert.deepEqual(day.earlier.map((e) => e.item.title), ['Maths']);
  assert.deepEqual(day.line.map((e) => [e.kind, e.at]), [['free', 630], ['class', 720], ['task', 900]]);
  assert.deepEqual([day.line[0].until, day.line[0].now], [720, true]);
  assert.deepEqual(day.anytime.map((t) => t.id), ['b']);
  assert.deepEqual(day.tomorrow.map((it) => it.title), ['Art']);
  assert.equal(Day.arrange({ now, tasks: [], items: [lesson('Lab', '10:00', '12:00')] }).line[0].on, true);
});

test('Week Ahead: seven days from today, exams first, classes as a count', () => {
  const tasks = [{ id: 'x', isExam: true }, { id: 'y' }];
  const list = Week.days({
    today: TODAY,
    tasks,
    items: [lesson('Maths', '08:00', '09:00'), lesson('Art', '11:00', '12:00'),
      { type: 'todo', todoId: 'y', title: 'Essay', dateKey: '2026-10-16', allDay: true }, { type: 'todo', todoId: 'x', title: 'Midterm', dateKey: '2026-10-16', sortTime: '14:00' },
      { type: 'todo', todoId: 'y', title: 'Essay', dateKey: TODAY, planned: true, allDay: true }],
  });
  assert.equal(list.length, 7);
  assert.deepEqual([list[0].classes, list[0].first, list[0].entries.map((e) => e.kind)], [2, '08:00', ['plan']]);
  assert.deepEqual(list[2].entries.map((e) => [e.title, e.kind]), [['Midterm', 'exam'], ['Essay', 'task']]);
});

test('Next Exam: its linked decks or its course\'s, and new cards shared out over the days before it', () => {
  const decks = [{ id: 'd1', courseCode: 'IT 6011', cardCount: 20, newCount: 9, dueCount: 3 }, { id: 'd2', courseCode: 'EN1', cardCount: 4, newCount: 4, dueCount: 0 }];
  const exam = (extra) => ({ id: 'e', isExam: true, title: 'Midterm', courseCode: 'IT6011', dueDate: '2026-10-18', dueTime: '09:00', ...extra });
  const [x] = Exam.exams({ now, decks, tasks: [exam()] });
  assert.deepEqual([x.days, x.cards, x.ready, x.due, x.fresh, x.pace], [4, 20, 8, 3, 9, 3]);
  assert.deepEqual(Exam.exams({ now, decks, tasks: [exam({ linkedDeckIds: ['d2'] })] })[0].decks.map((d) => d.id), ['d2']);
  // On the day and the day before there is nothing to share out, and without cards nothing to count.
  assert.equal(Exam.exams({ now, decks, tasks: [exam({ dueDate: TODAY, dueTime: '15:00' })] })[0].pace, 0);
  assert.equal(Exam.exams({ now, decks, tasks: [exam({ dueDate: '2026-10-15' })] })[0].pace, 0);
  assert.deepEqual(Exam.exams({ now, decks: [], tasks: [exam()] }).map((e) => [e.cards, e.ready, e.pace]), [[0, 0, 0]]);
  assert.equal(Exam.exams({ now, decks, tasks: [exam({ dueDate: TODAY, dueTime: '09:00' }), exam({ completed: true })] }).length, 0, 'over or done');
});
