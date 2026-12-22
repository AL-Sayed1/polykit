'use strict';

// Finding things in PolyNotebooks: the slash menu's groups, the page outline, favourites and recent, link previews.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { COMMANDS, filterCommands } = require('../../src/renderer/features/notebook/editor/commands');
const { outline } = require('../../src/renderer/features/notebook/outline');
const { putFirst } = require('../../src/renderer/features/notebook/shelf');
const { opening } = require('../../src/renderer/features/notebook/editor/hover');
const icons = fs.readFileSync(path.join(__dirname, '../../src/renderer/core/icons.js'), 'utf8');

test('every built-in slash command has an icon and a group, and groups are not split', () => {
  const seen = [];
  for (const command of COMMANDS) {
    assert.ok(command.group, `${command.id} has a group`);
    assert.match(icons, new RegExp(`[\\s{'"]${command.icon}['"]?:`), `${command.id}: no icon "${command.icon}"`);
    if (seen.at(-1) !== command.group) seen.push(command.group);
  }
  assert.equal(new Set(seen).size, seen.length, seen.join(', '));
  assert.ok(filterCommands('cloze', COMMANDS).length >= 1);
});

test('the outline skips empty headings and indents from the page\'s own top level', () => {
  const names = { 1: 'Cells', 9: ' ', 20: 'Membrane', 30: 'Deep' };
  const list = outline([{ pos: 1, level: 2 }, { pos: 9, level: 3 }, { pos: 20, level: 3 }, { pos: 30, level: 6 }], (pos) => names[pos]);
  assert.deepEqual(list.map((h) => [h.text, h.depth]), [['Cells', 0], ['Membrane', 1], ['Deep', 3]]);
  assert.deepEqual(outline([], () => ''), []);
});

test('recent pages list the last opened first, once', () => {
  assert.deepEqual(putFirst(['a', 'b', 'c'], 'b'), ['b', 'a', 'c']);
  assert.deepEqual(putFirst(['a', 'b', 'c'], 'd', 3), ['d', 'a', 'b']);
});

test('a preview that stops inside a code block closes it', () => {
  const long = ['```js', ...Array.from({ length: 80 }, (_, i) => `line ${i}`), '```'].join('\n');
  assert.ok(opening(long).endsWith('\n```'));
  assert.equal(opening('one\ntwo'), 'one\ntwo');
});
