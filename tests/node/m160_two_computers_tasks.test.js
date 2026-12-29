'use strict';

// One person, two computers that sync their tasks. The course account on each can be another one, at the same school or at
// another. A task of the other account stays an ordinary task, and a reminder rings once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const Plan = require('../../src/shared/taskPlan');
const Schema = require('../../src/shared/courseworkSchema');
const Coursework = require('../../src/shared/taskCoursework');
const { createTodoStore } = require('../../src/services/todoStore');
const { DeadlineNotifier } = require('../../src/services/notifier');
const { tasksFeature } = require('../shared/taskModel');

const NOW = new Date(2031, 4, 14, 10, 0).getTime();
const DUE = Math.floor(new Date(2031, 4, 20, 17, 0) / 1000);
const [ME, OTHER, ELSEWHERE] = [['https://a.edu', 7], ['https://a.edu/', 8], ['https://b.edu', 7]].map(([site, user]) => Schema.accountKey({ site, user }));
const work = (account, more = {}) => ({ provider: 'campus', kind: 'assignments', id: '4', title: 'Essay', due: DUE, status: 'pending', account, asOf: 1000, ...more });
const taskFor = (item, more = {}) => ({ id: 'a', title: item.title, dueDate: '2031-05-20', dueTime: '17:00', completed: false, coursework: Plan.coursework(item), ...more });
const merge = (tasks, ...items) => Coursework.merge(tasks, items, NOW);

test('an account is a short code: the same for one person at one site, and it says neither', () => {
  assert.equal(ME, Schema.accountKey({ site: 'https://a.edu/', user: '7' }));
  assert.equal(new Set([ME, OTHER, ELSEWHERE]).size, 3);
  assert.equal(ME.split('.')[0], OTHER.split('.')[0], 'the school can be told apart from the person');
  assert.ok(!/a\.edu/.test(ME) && Plan.coursework(work(ME)).account === ME);
  for (const nobody of [null, undefined, {}, { site: 'https://a.edu' }, { user: 7 }]) assert.equal(Schema.accountKey(nobody), '');
});

test('a task of another account at the same school keeps its own date and status, and shows once', () => {
  const task = taskFor(work(ME));
  const theirs = work(OTHER, { status: 'submitted', due: DUE + 86400 });
  assert.deepEqual([merge([task], theirs).patches, merge([task], theirs).tasks.length], [[], 1]);
  assert.equal(merge([task], work(OTHER)).tasks.length, 1, 'the same essay is not listed beside it');
  assert.equal(Coursework.taskOf([task], work(OTHER)), task, 'its assignment opens that task');
  // Finished in one account says nothing about the other: this one still has it to do.
  const after = merge([{ ...task, completed: true }], work(OTHER));
  assert.deepEqual([after.patches, after.tasks.map((t) => Boolean(t.virtual))], [[], [false, true]]);
});

test('the same number at another school is other work', () => {
  const task = taskFor(work(ME));
  const there = work(ELSEWHERE, { title: 'Lab 2', due: DUE + 3600, status: 'submitted' });
  assert.deepEqual([merge([task], there).patches, merge([task], { ...there, status: 'pending' }).tasks.length], [[], 2]);
  assert.equal(Coursework.taskOf([task], there), null);
  // A task made by hand is only taken for work that looks like it.
  const old = { id: 'b', title: 'Essay', assignmentId: 4, dueDate: '2031-05-20', completed: false };
  assert.equal(merge([old], { ...there, status: 'pending', due: DUE + 9 * 86400 }).patches.length, 0);
  assert.equal(merge([old], work(ME)).patches[0].patch.coursework.account, ME);
});

test('a task from before courses said whose they are takes the account of the work it plainly is', () => {
  const before = taskFor(work(''));
  assert.equal(merge([before], work(ME)).patches[0].patch.coursework.account, ME);
  assert.deepEqual(merge([before], work(ME, { title: 'Lab 2', due: DUE + 3600 })).patches, []);
});

test('a computer that read the course earlier never undoes what the other one heard since', () => {
  const handedIn = taskFor(work(ME, { status: 'submitted', asOf: 2000 }), { completed: true });
  assert.deepEqual(merge([handedIn], work(ME, { asOf: 1000 })).patches, []);
  assert.equal(merge([handedIn], work(ME, { asOf: 3000 })).patches[0].patch.completed, false, 'handed back since');
  assert.deepEqual(merge([handedIn], work(ME, { status: 'submitted', asOf: 9000 })).patches, [], 'a sync alone changes no task');
});

test('two computers that share their tasks come to rest', () => {
  const [a, b] = [[work(ME, { status: 'submitted', asOf: 2000 })], [work(OTHER, { due: DUE + 86400, asOf: 3000 }), work(ELSEWHERE, { title: 'Lab 2' })]];
  let tasks = [taskFor(work(ME)), { ...taskFor(work(OTHER)), id: 'b' }];
  const changes = [];
  for (let round = 0; round < 6; round += 1) {
    const { patches } = Coursework.merge(tasks, round % 2 ? b : a, NOW);
    changes.push(patches.length);
    tasks = tasks.map((t) => ({ ...t, ...patches.find((p) => p.id === t.id)?.patch }));
  }
  assert.deepEqual(changes, [1, 1, 0, 0, 0, 0]);
  assert.deepEqual(tasks.map((t) => [t.completed, t.dueDate]), [[true, '2031-05-20'], [false, '2031-05-21']]);
});

test('the store keeps one task for each account, and an addon that names no account finds the one there is', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-two-'));
  try {
    const store = createTodoStore({ dataDir });
    const make = (item, more) => store.createTodo({ title: item.title, coursework: item, ...more }).todo;
    const [mine, theirs] = [make(work(ME)), make(work(OTHER))];
    assert.notEqual(mine.id, theirs.id);
    assert.equal(make(work(ME), { notes: 'page 4' }).id, mine.id);
    assert.equal(store.listTodos().length, 2);
    store.deleteTodos([theirs.id]);
    const { account: _none, ...plain } = work(ME);
    assert.equal(make(plain, { notes: 'page 5' }).id, mine.id);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('a task from the other account can be deleted, and does not offer a page that is not here', () => {
  const before = globalThis.PolyKitAddonSlots;
  try {
    const at = (here, account) => {
      globalThis.PolyKitAddonSlots = { courseworkAccount: () => here };
      const { model } = tasksFeature({ state: { todos: [], tasksLoaded: true } });
      return [model.placeOf({ provider: 'campus', account }), model.isOwn({ id: 'a', coursework: { provider: 'campus', account } })];
    };
    assert.deepEqual(at(ME, ME), ['here', false]);
    assert.deepEqual(at(ME, OTHER), ['other', true]);
    assert.deepEqual(at('', OTHER), ['away', true]);
    assert.deepEqual(at(null, OTHER), ['away', true]);
    assert.deepEqual(at('', ''), ['here', false], 'an addon that names no account works as before');
  } finally {
    if (before) globalThis.PolyKitAddonSlots = before;
    else delete globalThis.PolyKitAddonSlots;
  }
});

/** The notifier of one computer. Its tasks are the ones it is given. */
function computer(tasks) {
  const said = [];
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-ring-'));
  const store = { listTodos: () => tasks, updateTodo: (id, patch) => Object.assign(tasks.find((t) => t.id === id), patch) };
  const notifier = new DeadlineNotifier(null, { statePath: path.join(dataDir, 'notified.json'), todoStore: store, notifyFn: (title) => said.push(title) });
  return { said, look: (at, opts) => notifier.checkTaskReminders(true, new Date(at).getTime(), opts), done: () => fs.rmSync(dataDir, { recursive: true, force: true }) };
}

test('a reminder given on one computer does not ring again on the other', () => {
  const tasks = [{ id: 'a', title: 'Essay', dueDate: '2031-05-20', completed: false, reminders: [{ at: '2031-05-14T09:00' }, { at: '2031-05-14T18:00' }] }];
  const [desk, laptop] = [computer(tasks), computer(tasks)];
  desk.look('2031-05-14T09:00:05');
  assert.equal(tasks[0].reminded, '2031-05-14T09:00');
  laptop.look('2031-05-14T14:00');
  assert.deepEqual([desk.said, laptop.said], [['Essay'], []]);
  laptop.look('2031-05-14T18:00:05');
  assert.deepEqual(laptop.said, ['Essay'], 'the next one rings where the person is');
  for (const c of [desk, laptop]) c.done();
});

test('a computer that just woke lets a sync come first, then says what nobody gave', () => {
  const tasks = [{ id: 'a', title: 'Essay', completed: false, reminders: [{ at: '2031-05-14T09:00' }] }];
  const c = computer(tasks);
  c.look('2031-05-14T14:00', { settling: true });
  assert.deepEqual(c.said, []);
  c.look('2031-05-14T14:03');
  assert.deepEqual(c.said, ['Essay']);
  tasks.push({ id: 'b', title: 'Call', completed: false, reminders: [{ at: '2031-05-14T14:05' }] });
  c.look('2031-05-14T14:05:05', { settling: true });
  assert.deepEqual(c.said, ['Essay', 'Call'], 'one that is due right now does not wait');
  c.done();
});
