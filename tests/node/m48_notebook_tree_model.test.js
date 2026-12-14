'use strict';

// Stage N4: the sidebar model, autosave merging and the "no new top-level view" rule.
const test = require('node:test');
const assert = require('node:assert/strict');

const tree = require('../../src/shared/notebookTreeModel');
const blocks = require('../../src/shared/notebookBlocks');
const views = require('../../src/shared/views');

const node = (id, kind, parentId, order, extra = {}) => ({ id, kind, parentId, order, title: id, ...extra });
const NODES = [
  node('net', 'notebook', null, 'a'),
  node('db', 'notebook', null, 'b'),
  node('labs', 'notebook', 'net', 'a'),
  node('w1', 'page', 'net', 'b'),
  node('lab1', 'page', 'labs', 'a'),
  node('loose', 'page', null, '0'),
  node('gone', 'page', 'db', 'a', { deletedAt: 'x', trashRoot: 'gone' }),
  node('gonekid', 'page', 'db', 'b', { deletedAt: 'x', trashRoot: 'other' }),
];
const model = tree.build(NODES);
const ids = (list) => list.map((r) => r.id);

test('rows show notebooks first, open contents indented, then unfiled pages', () => {
  assert.deepEqual(ids(tree.rows(model, new Set())), ['net', 'db', 'loose']);
  const open = tree.rows(model, new Set(['net', 'labs']));
  assert.deepEqual(ids(open), ['net', 'labs', 'lab1', 'w1', 'db', 'loose']);
  assert.deepEqual(open.map((r) => r.depth), [0, 1, 2, 1, 0, 0]);
  assert.equal(open.at(-1).section, 'unfiled');
  assert.deepEqual(ids(model.trash.map((n) => ({ id: n.id }))), ['gone']);
});

test('drops map to move arguments, and a notebook never moves into itself', () => {
  assert.equal(tree.dropPosition(0.1, 'notebook'), 'before');
  assert.equal(tree.dropPosition(0.5, 'notebook'), 'inside');
  assert.equal(tree.dropPosition(0.9, 'notebook'), 'after');
  assert.equal(tree.dropPosition(0.6, 'page'), 'after');
  assert.deepEqual(tree.dropMove(model, 'w1', 'db', 'inside'), { id: 'w1', parentId: 'db' });
  assert.deepEqual(tree.dropMove(model, 'db', 'net', 'before'), { id: 'db', parentId: null, beforeId: 'net' });
  assert.deepEqual(tree.dropMove(model, 'loose', 'lab1', 'after'), { id: 'loose', parentId: 'labs', afterId: 'lab1' });
  assert.deepEqual(tree.dropMove(model, 'w1', null, 'inside'), { id: 'w1', parentId: null });
  assert.equal(tree.dropMove(model, 'net', 'labs', 'inside'), null);
  assert.equal(tree.dropMove(model, 'net', 'lab1', 'before'), null);
  assert.equal(tree.dropMove(model, 'net', 'net', 'inside'), null);
  assert.equal(tree.dropMove(model, 'w1', 'loose', 'inside'), null);
  assert.equal(tree.dropMove(model, 'net', 'db', 'before'), null, 'already there');
  assert.equal(tree.dropMove(model, 'w1', 'net', 'inside'), null, 'already inside');
});

test('arrow keys move, open, close and climb', () => {
  const closed = tree.rows(model, new Set());
  assert.deepEqual(tree.keyMove(closed, 'net', 'ArrowDown'), { focus: 'db' });
  assert.deepEqual(tree.keyMove(closed, 'net', 'ArrowRight'), { expand: 'net' });
  assert.equal(tree.keyMove(closed, 'net', 'ArrowUp'), null);
  const open = tree.rows(model, new Set(['net']));
  assert.deepEqual(tree.keyMove(open, 'net', 'ArrowRight'), { focus: 'labs' });
  assert.deepEqual(tree.keyMove(open, 'net', 'ArrowLeft'), { collapse: 'net' });
  assert.deepEqual(tree.keyMove(open, 'w1', 'ArrowLeft'), { focus: 'net' });
  assert.deepEqual(tree.keyMove(open, 'w1', 'End'), { focus: 'loose' });
});

test('course codes are read from a notebook name', () => {
  assert.equal(tree.courseCodeOf('IT6011 Networks'), 'IT6011');
  assert.equal(tree.courseCodeOf('Networks (it-6011)'), 'IT6011');
  assert.equal(tree.courseCodeOf('Week 12 notes'), null);
});

test('anchors added by a save are kept in text typed since', () => {
  const sent = 'A :: B\nplain';
  const saved = 'A :: B ^b-aaaaaa\nplain';
  assert.equal(blocks.adoptIds(sent, sent, saved), saved);
  assert.equal(blocks.adoptIds('new first line\nA :: B\nplain!', sent, saved), 'new first line\nA :: B ^b-aaaaaa\nplain!');
  assert.equal(blocks.adoptIds('A :: B and more\nplain', sent, saved), 'A :: B and more ^b-aaaaaa\nplain');
});

test('a quick capture while a note is open merges instead of conflicting', () => {
  assert.equal(blocks.mergeAppend('- one', '- one edited', '- one\n- two'), '- one edited\n- two');
  assert.equal(blocks.mergeAppend('', 'mine', '- 09:00 captured'), 'mine\n- 09:00 captured');
  assert.equal(blocks.mergeAppend('- one', '- one x', '- one'), '- one x');
  assert.equal(blocks.mergeAppend('- one', 'mine', '- changed'), null);
  assert.equal(blocks.mergeAppend('- one', 'mine', '- one longer'), null, 'the same line grew: a real conflict');
});

test('PolyNotebooks adds no top-level view: it lives inside Study Hub', () => {
  assert.equal(views.VIEW_IDS.some((id) => /note/i.test(id)), false);
  assert.equal(views.VIEWS.some((v) => v.accelerator === 'CmdOrCtrl+9'), false);
});
