'use strict';

// I-7: tests never touch this computer's installed PolyKit (tests/shared/isolate.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getUserDataDir } = require('../../src/services/configStore');
const { createTodoStore } = require('../../src/services/todoStore');

test('`npm test` gives every test process its own home and data folder', () => {
  const home = process.env.POLYKIT_TEST_HOME;
  assert.ok(home && home.startsWith(os.tmpdir()), 'run the tests with `npm test`, which preloads tests/shared/isolate.js');
  assert.equal(os.homedir(), home);
  assert.ok(getUserDataDir().startsWith(home));
});

test('a task store given a data folder writes there and nowhere else', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-todo-dir-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  createTodoStore({ dataDir: dir }).createTodo({ title: 'Sample task' });
  assert.ok(fs.readFileSync(path.join(dir, 'todos.json'), 'utf8').includes('Sample task'));
  assert.equal(fs.existsSync(path.join(getUserDataDir(), 'todos.json')), false);
});
