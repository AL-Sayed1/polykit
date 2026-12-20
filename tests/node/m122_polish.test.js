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

test('notebookFocus arms on toggle and enters immediately on typing', () => {
  const classes = { notes: new Set(), body: new Set() };
  const btn = { attrs: {}, title: '', setAttribute(k, v) { this.attrs[k] = v; } };
  const listeners = new Map();
  const prevDoc = global.document;
  global.document = {
    body: { classList: { toggle: (c, f) => (f ? classes.body.add(c) : classes.body.delete(c)) } },
    addEventListener: (ev, fn) => listeners.set(ev, fn),
  };
  try {
    const { factory } = require('../../src/renderer/features/notebook/focus');
    const api = factory({
      $: (id) => (id === 'nb-focus' ? btn : id === 'study-section-notes' ? { classList: { toggle: (c, f) => (f ? classes.notes.add(c) : classes.notes.delete(c)) } } : null),
      features: { notebookSuggest: { isOpen: () => false } },
    });
    assert.equal(api.armed(), false);
    assert.equal(api.active(), false);
    api.typed();
    assert.equal(api.active(), false, 'typing while disarmed does not enter focus');

    api.toggle();
    assert.equal(api.armed(), true);
    assert.equal(api.active(), false);
    assert.equal(btn.attrs['aria-pressed'], 'true');

    api.typed();
    assert.equal(api.active(), true, 'first keystroke enters focus immediately');
    assert.ok(classes.notes.has('is-focus'));
    assert.ok(classes.body.has('pk-writing-focus'));

    api.exit();
    assert.equal(api.active(), false);
    assert.equal(api.armed(), true, 'Escape/exit keeps auto-focus armed');

    api.typed();
    assert.equal(api.active(), true, 'typing again re-enters immediately');

    api.toggle();
    assert.equal(api.armed(), false);
    assert.equal(api.active(), false);
    assert.equal(btn.attrs['aria-pressed'], 'false');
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

test('notebook docs explain page links, tags, @notebooks, and automatic → breadcrumb', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/renderer/features/help/pages/notebooks.js'), 'utf8');
  assert.match(src, /→ \[\[Page Name\]\]/);
  assert.match(src, /never need to type `→` yourself|do not need to type the arrow yourself/i);
  assert.match(src, /Getting the most out of connected notes/);
  assert.match(src, /Leave a link behind/);
  assert.match(src, /Auto-Focus/);
});
