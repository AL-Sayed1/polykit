'use strict';

// Repeating tasks (src/shared/repeat.js, src/services/todoStore.js, the quick entry words and the calendar rule) and the
// checklist inside a task.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const R = require('../../src/shared/repeat');
const { createTodoStore } = require('../../src/services/todoStore');
const { buildIcsCalendar } = require('../../src/services/outlookCalendar');
const { parseSpotlightTaskInput } = require('../../src/renderer/spotlightParser');

const tmp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-m142-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const ymd = (ahead = 0) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + ahead);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const run = (from, rule, times) => {
  const out = [];
  let at = from;
  for (let i = 0; i < times && at; i++) out.push(at = R.nextDue(at, rule));
  return out;
};

test('the next date: days, chosen weekdays, every other week, and an end date', () => {
  assert.deepEqual(run('2026-12-30', { every: 3, unit: 'day' }, 2), ['2027-01-02', '2027-01-05']);
  assert.deepEqual(run('2027-01-04', { every: 1, unit: 'week', days: ['WED', 'MON'] }, 3), ['2027-01-06', '2027-01-11', '2027-01-13']);
  assert.deepEqual(run('2027-01-04', { every: 2, unit: 'week', days: ['MON', 'WED'] }, 3), ['2027-01-06', '2027-01-18', '2027-01-20']);
  assert.deepEqual(run('2027-03-26', { every: 1, unit: 'week' }, 2), ['2027-04-02', '2027-04-09'], 'over a clock change, on the weekday it is due');
  assert.equal(R.nextDue('2027-01-05', { every: 1, unit: 'week', days: ['MON'] }), '2027-01-11', 'moved by a day once, it goes back to Monday');
  assert.deepEqual(run('2027-01-04', { every: 1, unit: 'week', until: '2027-01-18' }, 5), ['2027-01-11', '2027-01-18', null]);
});

test('the form: moving the date of a monthly task moves its day; weekdays someone picked stay', () => {
  const { create } = require('../../src/renderer/features/tasks/repeat');
  const element = () => {
    const on = {};
    const el = {
      on, value: '', textContent: '', classList: { toggle() {} }, isConnected: true, focus() {}, replaceChildren() {}, setAttribute() {},
      addEventListener: (type, fn) => { (on[type] ||= []).push(fn); },
      removeEventListener: (type, fn) => { on[type] = (on[type] || []).filter((f) => f !== fn); },
      querySelector: () => element(), querySelectorAll: () => [],
    };
    return el;
  };
  const had = globalThis.document;
  globalThis.document = { createElement: element };
  try {
    const field = (value, day) => {
      const date = element();
      date.value = day;
      const host = element();
      const link = element();
      const form = create({ host, link, date, value });
      return { date, host, link, form, move: (to) => { date.value = to; for (const fn of [...date.on.input]) fn(); return form.read(); } };
    };
    const rent = field({ every: 1, unit: 'month', day: 31, until: '2027-12-31' }, '2027-02-28');
    assert.equal(rent.form.read().day, 31, 'left alone, the 31st stays the 31st');
    assert.deepEqual(rent.move('2027-03-05'), { every: 1, unit: 'month', day: 5, until: '2027-12-31' });
    const lab = field({ every: 1, unit: 'week', days: ['MON', 'WED'] }, '2027-03-01');
    assert.deepEqual(lab.move('2027-03-04').days, ['MON', 'WED']);
    const typo = field(null, '20270-03-01');
    typo.link.on.click[0]();
    assert.equal(typo.form.read().unit, 'week', 'a due date with a five-digit year starts from today instead');
    assert.equal(typo.date.value, ymd());
    lab.host.isConnected = false;
    lab.move('2027-03-05');
    assert.equal(lab.date.on.input.length, 0, 'a form that is gone stops listening');
  } finally {
    globalThis.document = had;
  }
});

test('months: the 31st becomes the last day of a short month and comes back, 29 February included', () => {
  const monthly = R.normalize({ unit: 'month' }, '2027-01-31');
  assert.deepEqual(monthly, { every: 1, unit: 'month', day: 31 });
  assert.deepEqual(run('2027-01-31', monthly, 4), ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  assert.deepEqual(run('2028-01-31', monthly, 2), ['2028-02-29', '2028-03-31']);
  assert.deepEqual(run('2028-02-29', { every: 12, unit: 'month' }, 1), ['2029-02-28']);
});

test('what is not a rule is refused, and a rule says itself in words', () => {
  for (const bad of [null, 'week', {}, { unit: 'year' }, { every: 0, unit: 'day' }, { every: 100, unit: 'day' }, { every: 'x', unit: 'day' }, { unit: 'week' }]) assert.equal(R.normalize(bad), null);
  const said = (rule) => R.label(R.normalize(rule, '2027-01-22'));
  assert.equal(said({ unit: 'day' }), 'Every day');
  assert.equal(said({ unit: 'week' }), 'Every Friday');
  assert.equal(said({ unit: 'week', days: ['MON', 'WED', 'FRI'] }), 'Every Monday, Wednesday and Friday');
  assert.equal(said({ unit: 'week', days: ['MON', 'TUE', 'WED', 'THU', 'FRI'] }), 'Every weekday');
  assert.equal(said({ every: 2, unit: 'week' }), 'Every 2 weeks on Friday');
  assert.equal(said({ unit: 'month' }), 'Every month on the 22nd');
  assert.equal(said({ unit: 'month', day: 11 }), 'Every month on the 11th');
});

test('finishing a repeating task makes the next one, and taking that back removes it', (t) => {
  const store = createTodoStore({ dataDir: tmp(t) });
  const { todo } = store.createTodo({ title: 'Lab report', notes: 'Room 4', dueDate: ymd(1), dueTime: '14:00', courseCode: 'bio1', priority: 'high', isExam: true, linkedDeckIds: ['deck_1'], repeat: { unit: 'week' }, steps: [{ text: 'Draft', done: true }], ext: { demo: { a: 1 } } });
  const done = store.updateTodo(todo.id, { completed: true });
  assert.equal(done.todos.length, 2);
  const { next } = done;
  assert.deepEqual([next.title, next.notes, next.dueDate, next.dueTime, next.courseCode, next.priority, next.isExam, next.linkedDeckIds, next.completed], ['Lab report', 'Room 4', ymd(8), '14:00', 'BIO1', 'high', true, ['deck_1'], false]);
  assert.deepEqual(next.steps.map((s) => [s.text, s.done]), [['Draft', false]], 'its checklist starts again');
  assert.equal(next.ext, undefined, "an addon's own data stays with the task it was written on");
  assert.equal(next.seriesId, done.todo.seriesId);
  assert.equal(done.todo.repeat, undefined, 'only one task of a series repeats');

  assert.equal(store.updateTodo(todo.id, { completed: true }).todos.length, 2, 'done twice makes one next task');
  const back = store.updateTodo(todo.id, { completed: false });
  assert.deepEqual(back.todos.map((x) => x.id), [todo.id], 'the untouched next one is gone');
  assert.deepEqual(back.todo.repeat, todo.repeat);

  const again = store.updateTodo(todo.id, { completed: true }).next;
  store.updateTodo(again.id, { notes: 'Changed' });
  const kept = store.updateTodo(todo.id, { completed: false });
  assert.equal(kept.todos.length, 2, 'a next one somebody changed stays');
  assert.equal(kept.todo.repeat, undefined);
  assert.ok(kept.todos.find((x) => x.id === again.id).repeat);
});

test('done late, the next one is not already overdue; after the last date nothing follows', (t) => {
  const store = createTodoStore({ dataDir: tmp(t) });
  const late = store.createTodo({ title: 'Gym', dueDate: ymd(-15), repeat: { unit: 'week' } }).todo;
  assert.equal(store.updateTodo(late.id, { completed: true }).next.dueDate, ymd(6));
  const last = store.createTodo({ title: 'Last', dueDate: ymd(1), repeat: { unit: 'day', until: ymd(1) } }).todo;
  const res = store.updateTodo(last.id, { completed: true });
  assert.equal(res.next, undefined);
  assert.equal(store.updateTodo(last.id, { completed: false }).todo.repeat.unit, 'day', 'opened again, it still repeats');
});

test('several at once, passing one over, and undo follow the same rules', (t) => {
  const store = createTodoStore({ dataDir: tmp(t) });
  const plain = store.createTodo({ title: 'Plain' }).todo;
  const weekly = store.createTodo({ title: 'Weekly', dueDate: ymd(2), repeat: { unit: 'week' } }).todo;
  const batch = store.completeTodos([plain.id, weekly.id]);
  assert.equal(batch.todos.filter((x) => !x.completed).length, 1);
  assert.deepEqual(store.restoreTodos(batch.previous).todos.map((x) => [x.title, x.completed, Boolean(x.repeat)]), [['Weekly', false, true], ['Plain', false, false]]);

  const skipped = store.deleteTodos([weekly.id], { skip: true });
  assert.deepEqual(skipped.todos.map((x) => [x.title, x.dueDate]), [['Weekly', ymd(9)], ['Plain', '']]);
  assert.deepEqual(store.restoreTodos(skipped.previous).todos.map((x) => [x.id, x.dueDate, Boolean(x.repeat)]), [[weekly.id, ymd(2), true], [plain.id, '', false]]);
  assert.deepEqual(store.deleteTodos([weekly.id]).todos.map((x) => x.title), ['Plain'], 'this and later ones');
});

test('a repeating task needs a date, keeps its rule when it is edited, and can stop', (t) => {
  const store = createTodoStore({ dataDir: tmp(t) });
  assert.throws(() => store.createTodo({ title: 'No date', repeat: { unit: 'week', days: ['MON'] } }), /due date/);
  assert.throws(() => store.createTodo({ title: 'Bad', dueDate: ymd(), repeat: { unit: 'year' } }), /unit/);
  const { todo } = store.createTodo({ title: 'Rent', dueDate: '2027-01-31', repeat: { unit: 'month' } });
  assert.throws(() => store.updateTodo(todo.id, { dueDate: '' }), /due date/);
  assert.equal(store.updateTodo(todo.id, { dueDate: '2027-01-29' }).todo.repeat.day, 31, 'moved once, it goes back to the 31st');
  assert.equal(store.updateTodo(todo.id, { repeat: null, dueDate: '' }).todo.repeat, undefined);
});

test('the checklist: clean lines, limits, and a backup-safe shape', (t) => {
  const store = createTodoStore({ dataDir: tmp(t) });
  const { todo } = store.createTodo({ title: 'Essay', steps: [{ text: '  <img src=x>  outline ' }, { text: '' }, { id: 'a', text: 'Draft', done: 1 }, { id: 'a', text: 'Hand in' }] });
  assert.deepEqual(todo.steps.map((s) => [s.text, s.done]), [['<img src=x> outline', false], ['Draft', true], ['Hand in', false]]);
  assert.equal(new Set(todo.steps.map((s) => s.id)).size, 3);
  assert.equal(store.updateTodo(todo.id, { steps: todo.steps.map((s) => ({ ...s, done: true })) }).todo.completed, false, 'ticking every line does not finish the task');
  assert.deepEqual(createTodoStore({ dataDir: path.dirname(store.getPath()) }).listTodos()[0].steps.length, 3);
  assert.equal('steps' in store.updateTodo(todo.id, { steps: [] }).todo, false);
  assert.throws(() => store.updateTodo(todo.id, { steps: Array.from({ length: 51 }, () => ({ text: 'x' })) }), /50 lines/);
  assert.throws(() => store.updateTodo(todo.id, { steps: [{ text: 'x'.repeat(201) }] }), /200 characters/);
  assert.throws(() => store.updateTodo(todo.id, { steps: 'Draft' }), /list/);
});

test('two programs finishing the same task at once make one next task', async (t) => {
  const dataDir = tmp(t);
  const { todo } = createTodoStore({ dataDir }).createTodo({ title: 'Shared', dueDate: ymd(1), repeat: { unit: 'day' } });
  const script = `require(${JSON.stringify(path.resolve(__dirname, '../../src/services/todoStore'))}).createTodoStore({ dataDir: process.argv[1] }).updateTodo(process.argv[2], { completed: true })`;
  await Promise.all([1, 2, 3].map(() => new Promise((resolve, reject) => {
    spawn(process.execPath, ['-e', script, dataDir, todo.id], { stdio: 'inherit' }).on('exit', (code) => (code ? reject(new Error(`exit ${code}`)) : resolve()));
  })));
  assert.equal(createTodoStore({ dataDir }).listTodos().length, 2);
});

test('quick entry: the repeat words, their first date, and names that only look like them', () => {
  const now = new Date(2026, 11, 26, 15, 0); // a Saturday
  const read = (text) => {
    const p = parseSpotlightTaskInput(text, { now });
    return [p.title, p.dueDate, p.dueTime, p.repeat ? R.label(R.normalize(p.repeat, p.dueDate)) : ''];
  };
  assert.deepEqual(read('gym every monday 9am'), ['Gym', '2026-12-28', '09:00', 'Every Monday']);
  assert.deepEqual(read('lab report every 2 weeks on friday'), ['Lab report', '2027-01-01', '', 'Every 2 weeks on Friday']);
  assert.deepEqual(read('every mon and wed review notes at 5pm'), ['Review notes', '2026-12-28', '17:00', 'Every Monday and Wednesday']);
  assert.deepEqual(read('read 10 pages daily'), ['Read 10 pages', '2026-12-26', '', 'Every day']);
  assert.deepEqual(read('vitamins every day 9am'), ['Vitamins', '2026-12-27', '09:00', 'Every day'], 'nine has passed today');
  assert.deepEqual(read('pay rent every month on the 1st'), ['Pay rent', '2027-01-01', '', 'Every month on the 1st']);
  assert.deepEqual(read('Daily standup notes tomorrow'), ['Daily standup notes', '2026-12-27', '', '']);
  assert.deepEqual(read('Review every chapter friday'), ['Review every chapter', '2027-01-01', '', '']);
  const ends = parseSpotlightTaskInput('water plants every 3 days until 14 may', { now });
  assert.deepEqual([ends.title, ends.dueDate, ends.repeat], ['Water plants', '2026-12-26', { every: 3, unit: 'day', until: '2027-05-14' }]);
  assert.equal('repeat' in parseSpotlightTaskInput('essay friday', { now }), false);
});

test('calendar file: one repeating task carries its rule in local time, a list of tasks has one event each', () => {
  const item = { title: 'Gym', dueDate: '2027-01-04', dueTime: '23:30', repeat: { every: 2, unit: 'week', days: ['MON', 'WED'], until: '2027-05-14' } };
  const one = buildIcsCalendar([item], 'x', { repeat: true });
  assert.match(one, /DTSTART:20270104T233000\r\n/);
  assert.match(one, /RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=20270514T235959\r\n/);
  assert.doesNotMatch(buildIcsCalendar([item]), /RRULE/);
  assert.equal(R.rrule({ unit: 'month', day: 31 }), 'FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
  assert.equal(R.rrule({ unit: 'month', day: 5 }), 'FREQ=MONTHLY;BYMONTHDAY=5');
});
