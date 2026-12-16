'use strict';

// Several tasks at once: one write, and an Undo that puts everything back as it was.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createConfigStore } = require('../../src/services/configStore');
const { createTodoStore } = require('../../src/services/todoStore');

function store() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-batch-'));
  const todos = createTodoStore({ configStore: createConfigStore({ dataDir: dir, safeStorage: null }) });
  for (const title of ['four', 'three', 'two', 'one']) todos.createTodo({ title, isExam: title === 'two', linkedDeckIds: title === 'two' ? ['d1'] : [] });
  return { dir, todos };
}

test('deleting several tasks can be undone with the same ids, dates and order', () => {
  const { dir, todos } = store();
  const before = todos.listTodos();
  const ids = [before[0].id, before[2].id];
  const { previous, todos: left } = todos.deleteTodos(ids);
  assert.deepEqual(left.map((t) => t.title), ['two', 'four']);
  assert.equal(previous.length, 2);
  assert.deepEqual(todos.restoreTodos(previous).todos, before);
  assert.deepEqual(todos.deleteTodos(['missing']).previous, []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('completing several tasks skips the finished ones, and Undo leaves those alone', () => {
  const { dir, todos } = store();
  const [a, b] = todos.listTodos();
  todos.updateTodo(a.id, { completed: true });
  const before = todos.listTodos();
  const { previous, todos: after } = todos.completeTodos([a.id, b.id]);
  assert.deepEqual(previous.map((e) => e.todo.id), [b.id]);
  assert.equal(after[1].completed, true);
  const restored = todos.restoreTodos(previous).todos;
  // As before, at a newer revision: a revision never goes back.
  assert.ok(restored[1].rev > after[1].rev);
  assert.deepEqual(restored.map(({ rev, ...t }) => t), before.map(({ rev, ...t }) => t));
  fs.rmSync(dir, { recursive: true, force: true });
});
