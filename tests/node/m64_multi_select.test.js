'use strict';

// Selecting several notebooks and pages: what moves together, and the expandable Export entry.
const test = require('node:test');
const assert = require('node:assert/strict');
const Model = require('../../src/shared/notebookTreeModel');

const node = (id, kind, parentId, order) => ({ id, kind, parentId, order, title: id });
const model = Model.build([
  node('a', 'notebook', null, '1'),
  node('a1', 'page', 'a', '1'),
  node('a2', 'page', 'a', '2'),
  node('b', 'notebook', null, '2'),
  node('p', 'page', null, '3'),
  node('q', 'page', null, '4'),
]);

test('a selection is taken in sidebar order, without what a selected notebook already holds', () => {
  assert.deepEqual(Model.topmost(model, ['q', 'a2', 'a', 'p']), ['a', 'p', 'q']);
  assert.deepEqual(Model.topmost(model, ['q', 'a2', 'a1']), ['a1', 'a2', 'q']);
});

test('Shift takes the rows between the two ends, either way round', () => {
  const ids = ['a', 'a1', 'a2', 'b', 'p'];
  assert.deepEqual(Model.range(ids, 'a1', 'b'), ['a1', 'a2', 'b']);
  assert.deepEqual(Model.range(ids, 'b', 'a1'), ['a1', 'a2', 'b']);
  assert.deepEqual(Model.range(ids, null, 'p'), ['p']);
});

test('dragging several rows keeps their order and never puts a notebook inside itself', () => {
  assert.deepEqual(Model.dropMoves(model, ['p', 'q'], 'b', 'inside'), [{ id: 'p', parentId: 'b' }, { id: 'q', parentId: 'b' }]);
  assert.deepEqual(Model.dropMoves(model, ['p', 'q'], 'a1', 'before'), [{ id: 'p', parentId: 'a', beforeId: 'a1' }, { id: 'q', parentId: 'a', afterId: 'p' }]);
  assert.equal(Model.dropMoves(model, ['a', 'p'], 'a1', 'after'), null);
  assert.equal(Model.dropMoves(model, ['p', 'q'], 'a1', 'inside'), null);
});
