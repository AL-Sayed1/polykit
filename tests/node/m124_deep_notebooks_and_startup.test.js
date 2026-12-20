'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { NotebookStore } = require('../../src/services/notebookStore');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createNotebookCardSync } = require('../../src/services/notes/cardSync');
const { exportBundle, importBundle } = require('../../src/services/notes/polynote');
const { MAX_DEPTH } = require('../../src/shared/notebookTreeModel');

const ROOT = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function profile(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-deep-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const notebookStore = new NotebookStore({ dataDir });
  const studyDeckStore = new StudyDeckStore({ dataDir });
  return { notebookStore, studyDeckStore, notebookCardSync: createNotebookCardSync({ notebookStore, studyDeckStore }) };
}

const chain = (store, length) => {
  const ids = [];
  for (let i = 0; i < length; i += 1) ids.push(store.createNode({ kind: 'notebook', parentId: ids.at(-1) || null, title: `L${i + 1}` }).id);
  return ids;
};

test('an imported bundle that would nest too deep is refused whole', async (t) => {
  const from = profile(t);
  const source = chain(from.notebookStore, 3);
  from.notebookStore.createNode({ parentId: source[2], title: 'Page' });
  const bundle = await exportBundle({ ...from, id: source[0] });
  const buffer = bundle.buffer || bundle;

  const to = profile(t);
  const target = chain(to.notebookStore, MAX_DEPTH - 2);
  const before = to.notebookStore.getTree().nodes.length;
  assert.throws(() => importBundle({ ...to, buffer, parentId: target.at(-1) }), /nested 8 deep/);
  assert.equal(to.notebookStore.getTree().nodes.length, before, 'nothing was added');

  importBundle({ ...to, buffer, parentId: target.at(-4) });
  assert.equal(to.notebookStore.getTree().nodes.length, before + 4);
});

test('the pages stay hidden until addons and the Today layout are in', () => {
  assert.match(read('src/renderer/index.html'), /class="app-shell is-booting" id="app-shell"/);
  const css = read('src/renderer/styles/01-app-shell.css');
  assert.match(css, /\.is-booting :is\(\.sidebar-nav, \.sidebar-footer, \.workspace\)[^}]*animation: pk-boot-overdue/s, 'a failed start still shows the app');
  const app = read('src/renderer/app.js');
  assert.ok(app.indexOf('await FEAT.todayBento.init()') < app.indexOf('    revealShell();'));
});
