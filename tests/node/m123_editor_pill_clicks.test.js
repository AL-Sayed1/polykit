'use strict';

// Inline tags, @notebooks and [[links]] could not be clicked: the in-app tooltip moved their title aside, the
// editor redrew them, and the redraw counted as a new hover, without end.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const RENDERER = path.join(__dirname, '..', '..', 'src', 'renderer');
const { install } = require('../../src/renderer/core/tooltips');

function hover(element) {
  const listeners = {};
  const doc = { addEventListener: (type, fn) => { listeners[type] = fn; } };
  install(doc);
  listeners.pointerover({ target: element });
  listeners.pointerdown({ target: element });
}

function element({ inEditor = false, inWidget = false } = {}) {
  const editor = { contains: () => true };
  const attributes = new Map([['title', 'Open it']]);
  const changes = [];
  const el = {
    tagName: 'SPAN',
    isConnected: true,
    dataset: {},
    changes,
    closest(selector) {
      if (selector === '.ProseMirror') return inEditor ? editor : null;
      if (selector === '.ProseMirror-widget') return inWidget ? {} : null;
      return selector.includes('[title]') ? el : null;
    },
    hasAttribute: (name) => attributes.has(name),
    getAttribute: (name) => attributes.get(name) ?? null,
    setAttribute: (name, value) => { changes.push(name); attributes.set(name, value); },
    removeAttribute: (name) => { changes.push(name); attributes.delete(name); },
    contains: () => false,
  };
  return el;
}

test('hovering editor content changes none of its attributes', () => {
  const inline = element({ inEditor: true });
  hover(inline);
  assert.deepEqual(inline.changes, []);
});

test('the in-app tooltip still takes over titles elsewhere, including the editor\'s own widgets', () => {
  for (const el of [element(), element({ inEditor: true, inWidget: true })]) {
    hover(el);
    assert.deepEqual(el.changes, ['title', 'title'], 'moved aside, then put back');
  }
});

test('inline note pills describe themselves with data-tip; page links have a preview card instead', () => {
  const source = fs.readFileSync(path.join(RENDERER, 'features/notebook/editor/embed.js'), 'utf8');
  const pills = source.match(/class: 'pk-(nb-pill|tag-pill)',[\s\S]{0,200}?Click to/g);
  assert.equal(pills.length, 2);
  for (const pill of pills) assert.match(pill, /'data-tip':/);
});
