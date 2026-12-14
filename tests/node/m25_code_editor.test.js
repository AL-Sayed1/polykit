'use strict';
// Stage K2: code editor building blocks — syntax highlighter (escaping, token families) and pure edit operations
// (auto-close, overtype, pair delete, auto-indent, block indent/outdent, comment toggle, undo/redo history).
const test = require('node:test');
const assert = require('node:assert/strict');

const hl = require('../../src/shared/codeHighlight');
const kit = require('../../src/shared/codeEditKit');
const platform = require('../../src/shared/platform');
const { LANGUAGES } = require('../../src/shared/codeLanguages');

const kinds = (src, lang) => hl.tokenize(src, lang).filter((t) => t.t !== 'text').map((t) => `${t.t}:${t.v}`);

test('highlighter escapes every token (no raw markup survives)', () => {
  const html = hl.highlightToHtml('x = "<img src=x onerror=alert(1)>" # <b>', 'python3');
  assert.doesNotMatch(html, /<img|<b>/);
  assert.match(html, /&lt;img/);
  assert.match(html, /class="pk-tok-str"/);
  assert.match(html, /class="pk-tok-com"/);
});

test('highlighter recognises keywords, strings, comments, numbers per family', () => {
  assert.deepEqual(kinds('def f(x):\n    return 42 # done', 'python3').slice(0, 2), ['kw:def', 'fn:f']);
  assert.ok(kinds('def f(x):\n    return 42 # done', 'python3').includes('com:# done'));
  assert.ok(kinds('int main() { return 0; } // c', 'cpp').includes('type:int'));
  assert.ok(kinds('#include <iostream>\nint x;', 'cpp').includes('kw:#include <iostream>'));
  assert.ok(kinds('const s = `a ${b}`; /* x */', 'nodejs').includes('str:`a ${b}`'));
  assert.ok(kinds('const s = `a ${b}`; /* x */', 'nodejs').includes('com:/* x */'));
  assert.ok(kinds('SELECT name FROM t -- q', 'sql').includes('kw:SELECT'));
  assert.ok(kinds('x = 0x1F + 3.5e2', 'nodejs').includes('num:0x1F'));
  assert.ok(kinds('s = f"hi {x}"', 'python3').includes('str:f"hi {x}"'));
  assert.ok(kinds('"""doc\nmore"""', 'python3').includes('str:"""doc\nmore"""'));
});

test('every registered language highlights without throwing and round-trips its text', () => {
  const sample = 'a = "q" // x\n# y\n-- z\n{ (1 + 2.5) }';
  for (const l of LANGUAGES) {
    const toks = hl.tokenize(sample, l.id);
    assert.equal(toks.map((t) => t.v).join(''), sample, l.id);
  }
});

const S = (value, start, end = start) => ({ value, start, end });

test('auto-close brackets and quotes, wrap selections, overtype closers', () => {
  assert.deepEqual(kit.typeChar(S('', 0), '('), S('()', 1));
  assert.deepEqual(kit.typeChar(S('', 0), '"'), S('""', 1));
  assert.deepEqual(kit.typeChar(S('()', 1), ')'), S('()', 2));
  assert.deepEqual(kit.typeChar(S('""', 1), '"'), S('""', 2));
  assert.deepEqual(kit.typeChar(S('abc', 0, 3), '['), { value: '[abc]', start: 1, end: 4 });
  assert.equal(kit.typeChar(S("don", 3), "'"), null, 'no auto-close after a word character');
  assert.equal(kit.typeChar(S('x', 0), '('), null, 'no auto-close before a word character');
});

test('backspace removes an empty pair and whole indent units', () => {
  assert.deepEqual(kit.backspace(S('()', 1)), S('', 0));
  assert.deepEqual(kit.backspace(S('        x', 8)), S('    x', 4));
  assert.equal(kit.backspace(S('ab', 2)), null);
});

test('enter keeps indent, indents after openers / python colon, splits braces', () => {
  assert.deepEqual(kit.enter(S('    x', 5)), S('    x\n    ', 10));
  assert.deepEqual(kit.enter(S('def f():', 8), { language: 'python3' }), S('def f():\n    ', 13));
  assert.deepEqual(kit.enter(S('f() {}', 5), { language: 'nodejs' }), S('f() {\n    \n}', 10));
  assert.deepEqual(kit.typeChar(S('    ', 4), '}'), S('}', 1));
});

test('tab/shift-tab indent and outdent selected lines; comment toggle round-trips', () => {
  const ind = kit.indent(S('a\nb', 0, 3));
  assert.equal(ind.value, '    a\n    b');
  const out = kit.outdent({ ...ind });
  assert.equal(out.value, 'a\nb');
  assert.deepEqual(kit.indent(S('ab', 1)), S('a    b', 5));
  const c = kit.toggleComment(S('  a\n  b', 0, 7), '#');
  assert.equal(c.value, '  # a\n  # b');
  assert.equal(kit.toggleComment({ ...c, start: 0, end: c.value.length }, '#').value, '  a\n  b');
});

test('bracket matching finds the partner bracket', () => {
  assert.deepEqual(kit.matchBracket('f(a[1])', 2), [1, 6]);
  assert.deepEqual(kit.matchBracket('f(a[1])', 7), [1, 6]);
  assert.equal(kit.matchBracket('abc', 1), null);
});

test('history coalesces typing bursts and supports undo/redo', () => {
  let t = 0;
  const h = kit.createHistory({ now: () => t });
  h.record(S('', 0), 'type');
  t += 100;
  h.record(S('a', 1), 'type');
  t += 100;
  h.record(S('ab', 2), 'type');
  const cur = S('abc', 3);
  const back = h.undo(cur);
  assert.deepEqual(back, S('', 0), 'one burst undoes at once');
  assert.deepEqual(h.redo(back), cur);
  t += 5000;
  h.record(cur, 'type');
  assert.deepEqual(h.undo(S('abcd', 4)), cur, 'a pause starts a new undo step');
  assert.equal(h.undo(cur) !== null, true);
  assert.equal(h.undo(S('', 0)), null);
});

test('platform helper shows only the current OS shortcut text', () => {
  assert.equal(platform.formatShortcut('Mod+Enter', 'win32'), 'Ctrl+Enter');
  assert.equal(platform.formatShortcut('Mod+Enter', 'darwin'), '⌘↩');
  assert.equal(platform.formatShortcut('Mod+Shift+Z', 'darwin'), '⇧⌘Z');
  assert.equal(platform.formatShortcut('Mod+Y', 'win32'), 'Ctrl+Y');
  for (const os of ['win32', 'darwin']) {
    const label = platform.formatShortcut('Mod+/', os);
    assert.ok(!(label.includes('Ctrl') && label.includes('⌘')), 'never both variants');
  }
  assert.equal(platform.isMac('darwin'), true);
  assert.equal(platform.isMac('win32'), false);
});
