'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');

test('dataLoaders has no hardcoded legacy Moodle status pills', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/renderer/features/dataLoaders.js'), 'utf8');
  assert.doesNotMatch(src, /sidebar-moodle-label/);
  assert.doesNotMatch(src, /btn-sidebar-moodle-action/);
  assert.doesNotMatch(src, /dot-moodle/);
  assert.doesNotMatch(src, /'Offline'/);
});

test('Focus Mode starts without typing and lasts until it is turned off', () => {
  const classes = { notes: new Set(), body: new Set() };
  const list = (set) => ({ toggle: (c, on) => (on ? set.add(c) : set.delete(c)) });
  const el = () => ({ attrs: {}, title: '', textContent: '', setAttribute(k, v) { this.attrs[k] = v; } });
  const found = { 'nb-focus': el(), 'nb-focus-typing': el(), 'study-section-notes': { classList: list(classes.notes) } };
  const listeners = {};
  const saved = {};
  const prevDoc = global.document;
  global.document = { body: { classList: list(classes.body) }, addEventListener: (name, fn) => { listeners[name] = fn; } };
  try {
    const { factory } = require('../../src/renderer/features/notebook/focus');
    const changes = [];
    const api = factory({
      $: (id) => found[id] || null,
      prefs: { get: (k) => saved[k] ?? null, set: (k, v) => { saved[k] = v; } },
      features: { notebookSuggest: { isOpen: () => false } },
    });
    api.onChange(() => changes.push(api.away()));
    const page = { id: '', closest: (s) => (s.includes('#nb-editor') ? {} : null) };
    const sidebar = { id: 'nb-side', closest: () => null };
    api.typed();
    assert.deepEqual([api.on(), api.away()], [false, false], 'typing alone does nothing until it is asked to');

    api.toggle();
    assert.deepEqual([api.on(), api.away()], [true, true]);
    assert.ok(classes.notes.has('is-focus') && classes.body.has('pk-writing-focus'));
    assert.equal(found['nb-focus'].attrs['aria-pressed'], 'true');

    listeners.mousemove({ clientX: 4 });
    assert.deepEqual([api.on(), api.away()], [true, false], 'the left edge shows the sidebars; the mode stays on');
    listeners.click({ target: sidebar });
    assert.equal(api.away(), false);
    listeners.click({ target: page });
    assert.equal(api.away(), true, 'back on the page, they go again');
    api.peek();
    api.typed();
    assert.equal(api.away(), true);
    assert.deepEqual(changes, [true, false, true, false, true]);

    listeners.keydown({ key: 'Escape' });
    listeners.click({ target: page });
    assert.deepEqual([api.on(), api.away()], [false, false], 'Escape ends it');
    assert.equal(found['nb-focus'].attrs['aria-pressed'], 'false');

    api.toggleTyping();
    assert.equal(found['nb-focus-typing'].attrs['aria-checked'], 'true');
    assert.match(found['nb-focus-typing'].textContent, /Start when I type/);
    api.typed();
    assert.deepEqual([api.on(), api.away()], [true, true]);
  } finally {
    global.document = prevDoc;
  }
});

test('selectionBlockRange spans multiple blocks and blockMenu removes 3-dots gutter', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/renderer/features/notebook/editor/blockMenu.js'), 'utf8');
  assert.doesNotMatch(src, /pk-block-more/);
  const { selectionBlockRange } = require('../../src/renderer/features/notebook/editor/blockMenu');
  // Minimal mock ProseMirror doc with 3 paragraphs
  const makeP = (text) => ({
    type: { name: 'paragraph', create: (_a, c) => ({ ...makeP(text), content: c }) },
    nodeSize: text.length + 2,
    text,
    childCount: 1,
    isTextblock: true,
    content: { size: text.length },
  });
  const nodes = [makeP('Line one'), makeP('Line two'), makeP('Line three')];
  const doc = {
    childCount: nodes.length,
    child: (i) => nodes[i],
    content: { size: nodes.reduce((a, n) => a + n.nodeSize, 0) },
    type: { create: (_a, kept) => ({ children: kept }) },
    resolve: (pos) => {
      let cur = 0;
      for (let i = 0; i < nodes.length; i += 1) {
        cur += nodes[i].nodeSize;
        if (pos < cur) return { index: () => i, depth: 1 };
      }
      return { index: () => nodes.length - 1, depth: 1 };
    },
  };
  const serialize = (d) => (d.children || nodes).map((n) => n.text).join('\n\n');
  const range = selectionBlockRange(doc, serialize, 2, nodes[0].nodeSize + nodes[1].nodeSize - 1);
  assert.deepEqual(range, { start: 1, end: 3, text: 'Line one\n\nLine two' });
});

test('shell.js unhides standalone/full-layout addon views (canvas, moodle)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/renderer/features/shell.js'), 'utf8');
  assert.match(src, /VIEW_REGISTRY\.ids\(\)\.forEach/);
  assert.doesNotMatch(src, /VIEW_REGISTRY\.workspaceViewIds\(\)\.forEach/);
});

test('notebook docs explain page links, tags, @notebooks, and plain Moved to links', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/renderer/features/help/pages/notebooks.js'), 'utf8');
  assert.match(src, /Moved to \[\[Page Name\]\]/);
  assert.doesNotMatch(src, /→ \[\[Page Name\]\]/);
  assert.match(src, /Getting the most out of connected notes/);
  assert.match(src, /Leave a link behind/);
  assert.match(src, /Start when I type/);
});
