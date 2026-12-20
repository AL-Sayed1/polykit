'use strict';

// Stage N11: sections under a [[link]], embeds and their loop guard, and @Notebook tags.
const test = require('node:test');
const assert = require('node:assert/strict');
const noteRefs = require('../../src/shared/noteRefs');
const S = require('../../src/shared/noteSections');

const md = (...lines) => lines.join('\n');
const shape = (markdown) => S.sections(markdown).map((s) => [s.target, s.line, s.blocks.map((b) => b.markdown)]);

test('every top-level list item, paragraph, fence, quote, table, question and rule is one block', () => {
  const note = md(
    'one', 'still one', '',
    '- item', '  - child', '', '  more', '- next', '',
    '```', '- not an item', '', '```', '',
    '> a', '> b', '',
    '| a |', '| - |', '',
    '<!-- pk:q id=b-abc123 -->', '',
    '---', '',
    '<!-- pk:align center -->', '## Head',
  );
  assert.deepEqual(S.topBlocks(note).map((b) => [b.type, b.start, b.end]), [
    ['paragraph', 1, 2], ['item', 4, 7], ['item', 8, 8], ['code', 10, 13], ['quote', 15, 16],
    ['table', 18, 19], ['question', 21, 21], ['rule', 23, 23], ['heading', 25, 26],
  ]);
});

test('a section runs from a standalone link to the next link, heading or rule', () => {
  const note = md(
    '- 10:00 [[Algorithms]]', '- 10:01 Dijkstra', '- 10:02 BFS :: breadth first ^b-abc123',
    '- 10:03 [[Networks|nets]]', '- 10:04 TCP', '',
    '---', '',
    'unrelated', '',
    '## Week on [[Algorithms]]', '',
    '<!-- pk:q id=b-q00001 -->', '',
    '## Other', '', 'later',
  );
  assert.deepEqual(shape(note), [
    ['Algorithms', 1, ['- 10:01 Dijkstra', '- 10:02 BFS :: breadth first ^b-abc123']],
    ['Networks', 4, ['- 10:04 TCP']],
    ['Algorithms', 11, ['<!-- pk:q id=b-q00001 -->']],
  ]);
});

test('indented lines belong to their link item; links in code or prose start nothing', () => {
  assert.deepEqual(shape(md('- [[A]]', '  - child', '  - two', '- sibling')), [['A', 1, ['- child\n- two', '- sibling']]]);
  assert.deepEqual(shape(md('```', '[[A]]', '```', 'see [[B]] later', '`[[C]]`', '![[D]]')), []);
  assert.deepEqual(shape('[[Alone]]\nunder it'), [['Alone', 1, ['under it']]]);
  assert.deepEqual(shape('- Moved to [[Sent]]\n- next'), [], 'a moved link is not a section');
  assert.deepEqual(shape('\\[\\[A & B\\]\\]\n\nx'), [['A & B', 1, ['x']]]);
});

test('embeds count as links, and notebook tags are read apart from emails and tags', () => {
  const refs = noteRefs.extract(md('![[Page]] and [[Other]]', '@CS then @[[Data Structures]] #x', 'a@b.com `@code`', '(@Maths)'));
  assert.deepEqual(refs.links, [{ target: 'Page', line: 1, embed: true }, { target: 'Other', line: 1 }]);
  assert.deepEqual(refs.notebooks, [{ name: 'Data Structures', line: 2 }, { name: 'CS', line: 2 }, { name: 'Maths', line: 4 }]);
  assert.deepEqual(refs.tags.map((t) => t.tag), ['x']);
  assert.equal(noteRefs.notebookTag('IT6011'), '@IT6011');
  assert.equal(noteRefs.notebookTag('Data Structures'), '@[[Data Structures]]');
  assert.equal(noteRefs.notebookTag('a]b'), null);
});

test('only a line that is nothing but ![[Page]] embeds, and loops and deep chains are refused', () => {
  assert.equal(S.embedTarget('![[Algorithms]]'), 'Algorithms');
  assert.equal(S.embedTarget('- 09:15 ![[Algorithms|the notes]] ^b-abc123'), 'Algorithms');
  assert.equal(S.embedTarget('see ![[Algorithms]]'), null);
  assert.equal(S.embedTarget('[[Algorithms]]'), null);
  assert.equal(S.embedAllowed(['a'], 'a'), false, 'self');
  assert.equal(S.embedAllowed(['a', 'b'], 'a'), false, 'A -> B -> A');
  assert.equal(S.embedAllowed(['a', 'b', 'c'], 'd'), true);
  assert.equal(S.embedAllowed(['a', 'b', 'c', 'd'], 'e'), false, 'too deep');
});
