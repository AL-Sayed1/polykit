'use strict';
// The anchored ⋯ menu: where it opens, and what a deck's menu offers.
const test = require('node:test');
const assert = require('node:assert/strict');
const { place } = require('../../src/renderer/core/menu');
const deckMenu = require('../../src/renderer/features/study/deckMenu');

const view = { width: 1000, height: 700 };
const size = { width: 200, height: 150 };

test('a menu opens under its button, and flips when it would leave the window', () => {
  assert.deepEqual(place({ left: 100, right: 124, top: 40, bottom: 62 }, size, view), { left: 100, top: 66 });
  // Near the right edge it lines up with the button's right edge; near the bottom it opens upwards.
  assert.deepEqual(place({ left: 950, right: 974, top: 640, bottom: 662 }, size, view), { left: 774, top: 486 });
  // A right-click is a rect with no size.
  assert.deepEqual(place({ left: 5, right: 5, top: 300, bottom: 300 }, size, view), { left: 8, top: 304 });
  // A window smaller than the menu still shows its start.
  assert.deepEqual(place({ left: 50, right: 70, top: 50, bottom: 70 }, size, { width: 150, height: 100 }), { left: 8, top: 8 });
});

test('a deck offers Copy ID, Copy AI Prompt, Link Exam…, Rename, Select, Export and Move to Trash', () => {
  const asked = [];
  const { items, selectionItems } = deckMenu.factory({
    $: () => null,
    state: { studyDecks: [], selectedMultiDeckIds: new Set(['deck_1', 'deck_2']) },
    polykit: {},
    toast: () => {},
    api: { openStudyDeleteConfirmModal: (ids) => asked.push(ids) },
  });
  const list = items({ dataset: { rowDeck: 'deck_1' } });
  assert.deepEqual(list.map((i) => (i.divider ? '-' : i.label)), ['Copy ID', 'Copy AI Prompt', 'Link Exam…', 'Rename', 'Select', 'Export', '-', 'Move to Trash']);
  assert.deepEqual(list[5].items.map((i) => i.label), ['JSON file…', 'PDF document…']);
  const bulk = selectionItems();
  assert.deepEqual(bulk.map((i) => (i.divider ? '-' : i.label)), ['Study 2 selected', 'Merge…', 'Export', 'Clear selection', '-', 'Move to Trash']);
  assert.deepEqual(bulk[2].items.map((i) => i.label), ['JSON files…', 'PDF documents…']);
  const remove = list.at(-1);
  assert.equal(remove.danger, true);
  remove.run();
  assert.deepEqual(asked, [['deck_1']]);
});
