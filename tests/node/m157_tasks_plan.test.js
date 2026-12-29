'use strict';

// Tasks from 4.4.0 on: the day to do one, its reminders and links, the coursework it stands for, and one list for all of it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const Plan = require('../../src/shared/taskPlan');
const Coursework = require('../../src/shared/taskCoursework');
const Words = require('../../src/renderer/taskWords');
const { createTodoStore } = require('../../src/services/todoStore');
const { tasksFeature } = require('../shared/taskModel');

const NOW = new Date(2031, 4, 14, 10, 0); // a Wednesday
const HOUR = 3600000;
const secs = (y, m, d, h = 0, min = 0) => Math.floor(new Date(y, m - 1, d, h, min) / 1000);

async function withStore(work) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-plan-'));
  try {
    await work(createTodoStore({ dataDir }), dataDir);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

test('the day to do a task decides where it stands, and never hides a deadline that comes first', () => {
  const at = (fields) => Plan.sectionOf({ title: 'x', ...fields }, NOW);
  assert.equal(at({ dueDate: '2031-05-16' }), 'week');
  assert.equal(at({ dueDate: '2031-05-16', planDate: '2031-05-14' }), 'today');
  assert.equal(at({ planDate: '2031-05-12' }), 'today', 'a planned day that passed moves on to today');
  assert.equal(at({ dueDate: '2031-05-13' }), 'overdue');
  assert.equal(at({ dueDate: '2031-05-13', planDate: '2031-05-15' }), 'week', 'late work planned for tomorrow waits there');
  assert.equal(at({ dueDate: '2031-05-15', planDate: '2031-05-30' }), 'week', 'a later plan does not hide the deadline');
  assert.equal(at({ dueDate: '2031-06-30' }), 'later');
  assert.equal(at({}), 'none');
  assert.equal(Plan.isForToday({ dueDate: '2031-05-13', completed: true }, NOW), false);
});

test('reminders follow the due date or keep their own moment; what is no reminder is refused', () => {
  const task = { dueDate: '2031-05-20', reminders: [{ daysBefore: 1, time: '18:00' }, { at: '2031-05-15T09:00' }] };
  assert.deepEqual(Plan.reminderTimes(task).map((r) => r.at), ['2031-05-15T09:00', '2031-05-19T18:00']);
  assert.deepEqual(Plan.reminderTimes({ ...task, dueDate: '' }).map((r) => r.at), ['2031-05-15T09:00']);
  assert.throws(() => Plan.reminders([{ at: '2031-02-30T09:00' }]));
  assert.throws(() => Plan.reminders([{ daysBefore: 40, time: '09:00' }]));
  assert.equal(Plan.reminderChoices(task, NOW).some((c) => c.at === '2031-05-19T18:00'), false, 'one that is set is not offered again');
  assert.throws(() => Plan.links([{ kind: 'web', url: 'javascript:alert(1)' }]));
});

test('one typed line: due date, day to do it and reminder, each only when it was said', () => {
  const read = (text) => Words.parse(text, { now: NOW });
  const full = read('Lab report friday 5pm !high, do wednesday, remind me tomorrow at 7pm');
  assert.equal(full.title, 'Lab report');
  assert.deepEqual([full.dueDate, full.dueTime, full.priority, full.reminders], ['2031-05-16', '17:00', 'high', [{ at: '2031-05-15T19:00' }]]);
  assert.ok(['2031-05-14', '2031-05-21'].includes(full.planDate));
  assert.deepEqual(read('Essay monday, remind me 2 days before').reminders, [{ daysBefore: 2, time: '18:00' }]);
  const call = read('remind me to call the library at 4pm');
  assert.deepEqual([call.title, call.planDate, call.reminders, call.dueDate], ['Call the library', '2031-05-14', [{ at: '2031-05-14T16:00' }], '']);
  assert.equal(read('Decide what to do friday').planDate, undefined, 'a title that only sounds like a plan');
  assert.equal(read('Buy milk').planDate, undefined);
  assert.deepEqual(Words.said(read('Quiz tomorrow 8pm'), NOW).map((s) => s.kind), ['due']);
});

test('the store keeps the new fields, takes them away again, and moves them on with a repeating task', () => withStore((store, dataDir) => {
  const { todo } = store.createTodo({
    title: 'Weekly quiz', dueDate: '2031-05-16', planDate: '2031-05-15', repeat: { every: 1, unit: 'week' },
    reminders: [{ at: '2031-05-15T18:00' }], links: [{ kind: 'web', url: 'https://example.com/quiz' }],
  });
  const { next } = store.updateTodo(todo.id, { completed: true });
  assert.deepEqual([next.dueDate, next.planDate, next.reminders, next.links.length], ['2031-05-23', '2031-05-22', [{ at: '2031-05-22T18:00' }], 1]);
  const done = store.listTodos().find((t) => t.id === todo.id);
  assert.ok(done.completedAt);
  store.updateTodo(todo.id, { completed: false });
  assert.deepEqual(store.listTodos().map((t) => t.id), [todo.id], 'taking the tick back takes the next one back');
  store.updateTodo(todo.id, { planDate: '', reminders: [], links: [] });
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'todos.json'), 'utf8')).todos[0];
  for (const field of ['planDate', 'reminders', 'links', 'coursework', 'completedAt']) assert.equal(field in saved, false, `${field} is absent when empty`);
  assert.throws(() => store.createTodo({ title: 'x', planDate: 'soon' }));
}));

const work = (over = {}) => ({ provider: 'campus', kind: 'assignments', id: '7', title: 'Essay', due: secs(2031, 5, 20, 17), status: 'pending', courseCode: 'EN5010', url: '', ...over });

test('coursework is in the list by itself, once, and only while there is something to do', () => {
  const shown = (list, tasks = []) => Coursework.merge(tasks, list, NOW.getTime()).tasks;
  const [task] = shown([work()]);
  assert.deepEqual([task.virtual, task.title, task.dueDate, task.dueTime, task.courseCode], [true, 'Essay', '2031-05-20', '17:00', 'EN5010']);
  for (const status of ['submitted', 'graded']) assert.equal(shown([work({ status })]).length, 0);
  assert.equal(shown([work({ due: secs(2031, 4, 1) })]).length, 0, 'long past');
  assert.equal(shown([work({ due: 0 })]).length, 0, 'without a date');
  assert.equal(shown([work({ kind: 'assessments', due: secs(2031, 5, 13) })]).length, 0, 'a closed quiz cannot be done');
  // the same work as a task from an older version, made with "Add to Tasks"
  const old = { id: 'a', title: 'Essay', assignmentId: 7, dueDate: '2031-05-20', completed: false };
  const merged = Coursework.merge([old], [work()], NOW.getTime());
  assert.equal(merged.tasks.length, 1);
  assert.equal(merged.patches[0].patch.coursework.id, '7');
  const quiz = work({ kind: 'assessments', id: '30', title: 'Quiz 4: joins', courseCode: 'IT6012' });
  assert.equal(shown([quiz], [{ id: 'b', title: 'IT6012: Quiz 4: joins', courseCode: 'IT6012', dueDate: '2031-05-20', dueTime: '17:00' }]).length, 1, 'a quiz the Moodle addon copied');
});

test('a task follows its course: a moved date, a hand-in, and work handed back', () => {
  const own = { id: 'a', title: 'My essay', dueDate: '2031-05-20', dueTime: '17:00', completed: false, coursework: Plan.coursework(work()) };
  const patch = (task, item) => Coursework.merge([task], [item], NOW.getTime()).patches[0]?.patch;
  assert.equal(patch(own, work()), undefined);
  const moved = patch(own, work({ due: secs(2031, 5, 22, 12), title: 'Essay (new)' }));
  assert.deepEqual([moved.dueDate, moved.dueTime, 'title' in moved], ['2031-05-22', '12:00', false], 'a title the person gave stays');
  assert.equal(patch(own, work({ status: 'submitted' })).completed, true);
  const handed = { ...own, completed: true, coursework: Plan.coursework(work({ status: 'submitted' })) };
  assert.equal(patch(handed, work({ status: 'pending' })).completed, false);
  assert.equal(patch(handed, work({ status: 'unknown' })), undefined);
});

/** The real model over the real store, with what one course addon supplies. */
async function withModel(items, use) {
  await withStore(async (store) => {
    const before = globalThis.PolyKitAddonSlots;
    globalThis.PolyKitAddonSlots = { courseworkData: (kind) => items.filter((i) => i.kind === kind).map((i) => ({ providerId: i.provider, id: i.id, key: `${i.provider}:${i.id}`, title: i.title, dueAt: i.due, closeAt: i.due, status: i.status, courseCode: i.courseCode })) };
    const toasts = [];
    const state = { todos: store.listTodos(), tasksLoaded: true };
    const ok = (res) => ({ success: true, ...res });
    const polykit = { tasks: {
      create: async (f) => ok(store.createTodo(f)),
      update: async (id, p) => ok(store.updateTodo(id, p)),
      deleteMany: async (ids) => ok(store.deleteTodos(ids)),
      planMany: async (days) => ok(store.planTodos(days)),
    } };
    const { model } = tasksFeature({ state, polykit, toast: (text, opts) => toasts.push({ text, ...opts }) });
    try {
      await use({ model, store, toasts, state });
    } finally {
      if (before) globalThis.PolyKitAddonSlots = before;
      else delete globalThis.PolyKitAddonSlots;
    }
  });
}

test('any assignment has a task to open, also one without a date, handed in, or graded through a quiz', () => withModel(
  [work({ id: '1', due: 0 }), work({ id: '2', status: 'submitted' })],
  async ({ model, store }) => {
    assert.equal(model.all().length, 0, 'neither is something to do');
    const undated = model.findWork({ provider: 'campus', kind: 'assignments', id: 1 });
    assert.deepEqual([undated.virtual, model.find(undated.id).title], [true, 'Essay']);
    await model.change(undated.id, { notes: 'start early' });
    assert.equal(model.findWork({ provider: 'campus', kind: 'assignments', id: 1 }).notes, 'start early');
    await model.change(model.findWork({ provider: 'campus', kind: 'assignments', id: 2 }).id, { notes: 'done well' });
    assert.equal(store.listTodos().find((t) => t.notes === 'done well').completed, true, 'handed in stays finished');
    assert.equal(model.findWork({ provider: 'campus', kind: 'assignments', id: 9 }), null);
    const quiz = Coursework.items([], [{ providerId: 'campus', id: '30', assignmentId: 10, title: 'Quiz', closeAt: 0, status: 'pending' }]);
    assert.equal(Coursework.itemOf(quiz, { provider: 'campus', kind: 'assignments', id: '10' }).id, '30');
  }));

test('planning or ticking coursework makes it a task; Undo leaves it plain coursework again', () => withModel(
  [work({ due: Math.floor((Date.now() + 30 * HOUR) / 1000) })],
  async ({ model, store, toasts }) => {
    const [item] = model.all();
    await model.setDone(item.id, true);
    assert.deepEqual([store.listTodos().length, model.all().length, model.all()[0].completed], [1, 1, true]);
    await toasts.at(-1).onAction();
    assert.deepEqual([store.listTodos().length, model.all()[0].id], [0, item.id]);
    await model.plan([item.id], Plan.dayOf(Date.now()));
    assert.equal(model.forToday().length, 1);
    const [made] = store.listTodos();
    await model.change(made.id, { notes: 'page 4' });
    await toasts.at(-1).onAction();
    assert.deepEqual([store.listTodos()[0].notes, 'planDate' in store.listTodos()[0]], ['page 4', false], 'what was added since stays');
  }));

test('a day for several tasks is one write, and Undo gives each its own day back', () => withModel(
  [work({ due: Math.floor((Date.now() + 30 * HOUR) / 1000) })],
  async ({ model, store, toasts, state }) => {
    const today = Plan.dayOf(Date.now());
    const [a, b] = [store.createTodo({ title: 'One', planDate: '2031-05-20' }).todo, store.createTodo({ title: 'Two' }).todo];
    state.todos = store.listTodos();
    const course = model.all().find((t) => t.virtual);
    await model.plan([a.id, b.id, course.id, 'gone'], today);
    assert.deepEqual(model.all().map((t) => t.planDate), [today, today, today]);
    assert.equal(toasts.at(-1).text, 'Planned 3 tasks for today');
    const rev = store.listTodos().find((t) => t.id === a.id).rev;
    store.planTodos([{ id: a.id, planDate: today }]);
    assert.equal(store.listTodos().find((t) => t.id === a.id).rev, rev, 'the same day again is no change');
    assert.throws(() => store.planTodos([{ id: a.id, planDate: 'soon' }]), /YYYY-MM-DD/);
    await toasts.at(-1).onAction();
    const now = store.listTodos();
    assert.deepEqual([now.length, now.find((t) => t.id === a.id).planDate, 'planDate' in now.find((t) => t.id === b.id)], [2, '2031-05-20', false]);
  }));

test('something half written on any page is there again after the page loads again for an addon', () => {
  const file = require.resolve('../../src/renderer/core/addonChanges.js');
  const g = globalThis;
  const before = Object.fromEntries(['document', 'sessionStorage', 'location', 'requestAnimationFrame', 'PolyKitAddonChanges'].map((k) => [k, Object.getOwnPropertyDescriptor(g, k)]));
  const set = (key, value) => Object.defineProperty(g, key, { value, configurable: true, writable: true });
  const kept = new Map();
  let loads = 0;
  set('document', { getElementById: () => null });
  set('sessionStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) });
  set('location', { reload: () => { loads += 1; } });
  set('requestAnimationFrame', (fn) => fn());
  try {
    const load = () => { delete require.cache[file]; require(file); return g.PolyKitAddonChanges; };
    const shown = [];
    const ctx = { state: { view: 'tasks' }, views: new Set(['tasks']), api: { switchView: (v) => shown.push(v) }, toast: () => {} };
    const page = load();
    page.attach(ctx);
    page.keepDraft('new-task', { save: () => ({ title: 'Half' }), restore: () => {} });
    page.keepDraft('nothing', { save: () => null, restore: () => assert.fail('nothing was kept') });
    page.apply([{ id: 'x', page: 'reload' }]);
    assert.equal(loads, 1);
    const again = load();
    again.attach(ctx);
    let draft = null;
    again.keepDraft('new-task', { save: () => null, restore: (data) => { draft = data; } });
    again.keepDraft('nothing', { save: () => null, restore: () => assert.fail('nothing was kept') });
    assert.equal(again.restore(), true);
    assert.deepEqual([draft, shown], [{ title: 'Half' }, ['tasks']]);
  } finally {
    delete require.cache[file];
    for (const [k, d] of Object.entries(before)) if (d) Object.defineProperty(g, k, d); else delete g[k];
  }
});
