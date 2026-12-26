// How a task's due date is said, when it is late, and the order of the Tasks page.
const test = require('node:test');
const assert = require('node:assert/strict');
const Due = require('../../src/shared/dueDate.js');

const NOW = new Date(2030, 0, 10, 15, 0).getTime(); // a Thursday, 15:00 here

test('days near today have a word, others their weekday; another year is said', () => {
  assert.equal(Due.label({ dueDate: '2030-01-10', dueTime: '18:00' }, NOW), 'Today · 18:00');
  assert.equal(Due.label({ dueDate: '2030-01-11' }, NOW), 'Tomorrow');
  assert.equal(Due.label({ dueDate: '2030-01-09' }, NOW), 'Yesterday');
  assert.match(Due.label({ dueDate: '2030-01-14' }, NOW), /14/);
  assert.doesNotMatch(Due.label({ dueDate: '2030-01-14' }, NOW), /2030/);
  assert.match(Due.label({ dueDate: '2031-01-14' }, NOW), /2031/);
  assert.equal(Due.label({ dueDate: '' }, NOW), '');
  assert.equal(Due.label({}, NOW), '');
});

test('a task is late after its time, or after its day when it has none', () => {
  assert.equal(Due.isOverdue({ dueDate: '2030-01-10' }, NOW), false, 'due today is not late yet');
  assert.equal(Due.isOverdue({ dueDate: '2030-01-10', dueTime: '14:00' }, NOW), true);
  assert.equal(Due.isOverdue({ dueDate: '2030-01-09' }, NOW), true);
  assert.equal(Due.isOverdue({ dueDate: '2030-01-09', completed: true }, NOW), false);
  assert.equal(Due.isOverdue({ dueDate: '' }, NOW), false);
});

test('a task made from an assignment is that assignment, not one more thing due', () => {
  const work = { id: 42, title: 'Lab 2: Access control', due: new Date(2030, 0, 11, 23, 59).getTime() };
  assert.equal(Due.isCopyOf({ title: 'Renamed', assignmentId: 42 }, work), true);
  assert.equal(Due.isCopyOf({ title: 'lab 2:  access control ', dueDate: '2030-01-11' }, work), true);
  assert.equal(Due.isCopyOf({ title: 'Lab 2: Access control', dueDate: '2030-01-12' }, work), false);
  assert.equal(Due.isCopyOf({ title: 'Lab 2: Access control' }, work), false);
  assert.equal(Due.isCopyOf({ title: 'Other', dueDate: '2030-01-11', assignmentId: 7 }, work), false);
});

test('soonest first, the higher priority at the same moment, no date last', () => {
  const tasks = [
    { title: 'someday' }, { title: 'friday', dueDate: '2030-01-11' }, { title: 'someday, high', priority: 'high' },
    { title: 'today, all day', dueDate: '2030-01-10' }, { title: 'today at 9', dueDate: '2030-01-10', dueTime: '09:00' },
    { title: 'friday, high', dueDate: '2030-01-11', priority: 'high' },
  ];
  assert.deepEqual([...tasks].sort(Due.compare).map((t) => t.title), ['today at 9', 'today, all day', 'friday, high', 'friday', 'someday, high', 'someday']);
});
