'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Model = require('../../src/shared/notebookTreeModel');
const features = require('../../src/renderer/core/features');
const Icons = require('../../src/renderer/core/icons');
const sidebar = require('../../src/renderer/features/notebook/tree');
const { NotebookStore } = require('../../src/services/notebookStore');

const node = (id, kind, parentId, title, extra = {}) => ({ id, kind, parentId, title, order: id, ...extra });
/** Eight notebooks deep with two pages at the bottom, a second notebook and an unfiled page. */
function library() {
  const nodes = [];
  for (let i = 1; i <= Model.MAX_DEPTH; i += 1) nodes.push(node(`n${i}`, 'notebook', i > 1 ? `n${i - 1}` : null, `Level ${i}`));
  nodes.push(node('p-entropy', 'page', 'n8', 'Entropy'), node('p-cycles', 'page', 'n8', 'Cycles'));
  nodes.push(node('n9', 'notebook', null, 'Physics', { courseCode: 'PH1010' }), node('p-loose', 'page', null, 'Loose entropy'));
  return nodes;
}
const listed = (rows) => rows.map((r) => `${r.depth}:${r.id}`);

test('a search lists every match under its notebooks, however deep and whatever is closed', () => {
  const model = Model.build(library());
  const rows = Model.searchRows(model, Model.matcher('entropy'));
  assert.deepEqual(listed(rows), ['0:n1', '1:n2', '2:n3', '3:n4', '4:n5', '5:n6', '6:n7', '7:n8', '8:p-entropy', '0:p-loose']);
  assert.ok(rows.slice(0, 8).every((r) => r.context && r.expanded), 'the notebooks above are open and only context');
  assert.equal(rows.find((r) => r.id === 'p-entropy').context, false);
  assert.equal(rows.at(-1).section, 'unfiled');
  assert.deepEqual(listed(Model.searchRows(model, Model.matcher('ph1010'))), ['0:n9'], 'course codes still match');
  assert.equal(Model.matcher('   '), null);
});

test('only text starting with # reads tags, and titles still match', () => {
  const model = Model.build(library());
  const tagged = new Set(['p-cycles']);
  assert.equal(Model.searchRows(model, Model.matcher('#exam', tagged)).at(-1).id, 'p-cycles');
  assert.deepEqual(Model.searchRows(model, Model.matcher('exam', tagged)), []);
  const sharp = Model.build([node('p', 'page', null, 'C# and #exam')]);
  assert.deepEqual(listed(Model.searchRows(sharp, Model.matcher('#exam'))), ['0:p']);
});

test('a search row cannot be folded: the left arrow goes to its notebook', () => {
  const rows = Model.searchRows(Model.build(library()), Model.matcher('entropy'));
  assert.deepEqual(Model.keyMove(rows, 'n3', 'ArrowLeft'), { focus: 'n2' });
});

test('tags are found in text, two-word form and frontmatter, on every page that has them', (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-search-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const store = new NotebookStore({ dataDir });
  const book = store.createNode({ kind: 'notebook', title: 'Physics', courseCode: 'PH1010' });
  const page = (title, markdown = '') => store.createNode({ parentId: book.id, title, markdown }).id;
  const inline = page('Inline', 'Second law #Exam\n');
  const spaced = page('Spaced', 'Carnot #[[Big Idea]]\n');
  const front = page('Front');
  store.updateNode({ id: front, tags: ['exam-prep'] });
  page('Code only', '`#exam`\n');

  assert.deepEqual(store.taggedIds('#exam').sort(), [front, inline].sort());
  assert.deepEqual(store.taggedIds('#[[big idea]]'), [spaced]);
  assert.deepEqual(store.taggedIds('#big idea'), [spaced]);
  assert.deepEqual(store.taggedIds('#ph1010'), [book.id], 'a notebook is found by its course code tag');
  for (let i = 0; i < 105; i += 1) page(`Bulk ${i}`, '#bulk\n');
  assert.equal(store.taggedIds('#bulk').length, 105, 'no page is left out past the tag index limit');
});

/** The real sidebar feature over a stand-in for the few DOM calls it makes. */
function mount(t, { tagged = [] } = {}) {
  const handlers = {};
  const element = (name) => ({
    value: '', innerHTML: '',
    addEventListener: (type, fn) => { handlers[`${name}:${type}`] = fn; },
    querySelector: () => null, querySelectorAll: () => [], contains: () => false,
  });
  const elements = { 'nb-tree': element('nb-tree'), 'nb-tree-search': element('nb-tree-search') };
  const before = { document: globalThis.document, CSS: globalThis.CSS, model: globalThis.PolyKitNotebookTree, icons: globalThis.PolyKitIcons };
  Object.assign(globalThis, { document: { activeElement: null }, CSS: { escape: (s) => s }, PolyKitNotebookTree: Model, PolyKitIcons: Icons });
  t.after(() => Object.assign(globalThis, { document: before.document, CSS: before.CSS, PolyKitNotebookTree: before.model, PolyKitIcons: before.icons }));
  const saved = [];
  const ctx = features.createAppContext({ state: {} });
  Object.assign(ctx, {
    $: (id) => elements[id] || null,
    esc: (s) => String(s),
    toast: () => {},
    prefs: { getJSON: () => ['n9'], setJSON: (_k, v) => saved.push(v) },
    polykit: { notebook: { getTree: async () => ({ success: true, nodes: library() }), tagged: async () => ({ success: true, ids: tagged }) } },
  });
  ctx.features.notebookMarks = { has: () => false, size: () => 0, sync: () => {} };
  ctx.features.notebookShelf = { render: () => {} };
  const tree = sidebar.factory(ctx);
  const type = async (text) => {
    handlers['nb-tree-search:input']({ target: { value: text } });
    await new Promise((resolve) => setImmediate(resolve));
  };
  const ids = () => [...elements['nb-tree'].innerHTML.matchAll(/data-id="([^"]+)"/g)].map((m) => m[1]).filter((id) => id !== 'journal');
  return { tree, type, ids, saved };
}

test('clearing the box puts the tree back, even after opening a result', async (t) => {
  const { tree, type, ids, saved } = mount(t, { tagged: ['p-cycles'] });
  await tree.refresh();
  const closed = ids();
  assert.deepEqual(closed, ['n1', 'n9', 'p-loose']);
  await type('#exam');
  assert.equal(ids().at(-1), 'p-cycles');
  assert.equal(ids().length, 9);
  tree.reveal('p-cycles'); // what opening the page does
  await type('');
  assert.deepEqual(ids(), closed);
  assert.deepEqual(saved, [], 'nothing about the search was saved');
});
