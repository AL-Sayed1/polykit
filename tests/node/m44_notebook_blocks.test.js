'use strict';

// Stage N2: the active-recall block syntax (flashcard, reveal, cloze, embedded question).
const test = require('node:test');
const assert = require('node:assert/strict');
const blocks = require('../../src/shared/notebookBlocks');

const kinds = (markdown) => blocks.parse(markdown).blocks.map((b) => b.kind);

function counter() {
  let n = 0;
  return () => ((n += 1) * 0.0137) % 1;
}

test('flashcard (:: or >>), cloze and embedded question lines are recognised', () => {
  const md = [
    'Layer 4 :: Transport',
    '- Why TCP? >> It retransmits lost segments',
    '1. HTTP uses port {{80}} and HTTPS {{c1::443}}',
    '<!-- pk:q id=b-abc123 -->',
    'Just a paragraph.',
  ].join('\n');
  const found = blocks.parse(md).blocks;
  assert.deepEqual(found.map((b) => [b.kind, b.line]), [['flashcard', 1], ['flashcard', 2], ['cloze', 3], ['question', 4]]);
  assert.deepEqual([found[0].front, found[0].back], ['Layer 4', 'Transport']);
  assert.equal(found[1].front, 'Why TCP?');
  assert.deepEqual(found[2].clozes, ['80', '443']);
  assert.equal(found[2].template, 'HTTP uses port {{1}} and HTTPS {{2}}');
  assert.equal(found[3].id, 'b-abc123');
});

test('code, comments, headings, tables, links and unspaced :: are not cards', () => {
  const md = [
    '```cpp',
    'a :: b',
    '{{x}}',
    '<!-- pk:q id=b-abc123 -->',
    '```',
    'Use `a :: b` and `{{x}}` here',
    '<!-- hidden :: card -->',
    '<!--',
    'also :: hidden',
    '-->',
    '## Heading :: not a card',
    '| a :: b | c |',
    'std::vector and x>>y shifts',
    '[link](https://example.com/a%20::%20b)',
    ':: no front',
    '> [!note] Title',
  ].join('\n');
  assert.deepEqual(kinds(md), []);
});

test('card text keeps its inline code, and a separator inside a cloze does not count', () => {
  const [card] = blocks.parse('What is `a :: b` in Haskell? :: A type annotation').blocks;
  assert.equal(card.front, 'What is `a :: b` in Haskell?');
  assert.equal(card.back, 'A type annotation');
  const [cloze] = blocks.parse('The first is {{c1::x :: y}} here').blocks;
  assert.deepEqual([cloze.kind, cloze.clozes], ['cloze', ['x :: y']]);
});

test('ensureIds adds each anchor once, keeping prefixes, line breaks and other lines', () => {
  const md = '- 09:15 A :: B\n  more text\n> Q >> R\\\nplain';
  const once = blocks.ensureIds(md, { rng: counter() });
  const lines = once.split('\n');
  assert.match(lines[0], /^- 09:15 A :: B \^b-[0-9a-z]{6}$/);
  assert.equal(lines[1], '  more text');
  assert.match(lines[2], /^> Q >> R \^b-[0-9a-z]{6}\\$/);
  assert.equal(lines[3], 'plain');
  assert.equal(blocks.ensureIds(once), once, 'idempotent');
  assert.equal(blocks.parse(once).blocks[0].front, 'A', 'the journal time is not part of the card');
});

test('ids survive edits and reordering; a copied line gets its own id', () => {
  const md = blocks.ensureIds('A :: 1\nB :: 2');
  const [a, b] = blocks.parse(md).blocks.map((x) => x.id);
  const [first, second] = md.split('\n');
  const reordered = `${second}\n\n${first.replace(':: 1', ':: one')}`;
  assert.deepEqual(blocks.parse(blocks.ensureIds(reordered)).blocks.map((x) => x.id), [b, a]);
  const copied = blocks.ensureIds(`${first}\n${first}`);
  const ids = blocks.parse(copied).blocks.map((x) => x.id);
  assert.equal(ids[0], a);
  assert.notEqual(ids[1], a);
  const taken = blocks.parse(blocks.ensureIds(first, { taken: new Set([a]) })).blocks[0].id;
  assert.notEqual(taken, a);
});

test('the line being typed is left alone until the caret leaves it', () => {
  const md = blocks.ensureIds('A :: B\nC :: D', { skipLine: 2 });
  assert.match(md, /^A :: B \^b-[0-9a-z]{6}\nC :: D$/);
});

test('rewriteBlock changes exactly one block and Arabic text survives a round trip', () => {
  const md = blocks.ensureIds('# ملاحظات\n- ما هي الطبقة الرابعة؟ :: النقل\nsecond :: card\n');
  const [arabic] = blocks.parse(md).blocks;
  assert.equal(arabic.back, 'النقل');
  const content = blocks.contentFromCard({ type: 'flashcard', prompt: 'ما هي الطبقة الثالثة؟', answerText: 'الشبكة' }, 'flashcard');
  const next = blocks.rewriteBlock(md, arabic.id, content);
  const before = md.split('\n');
  const after = next.split('\n');
  assert.equal(after.length, before.length);
  assert.equal(after[1], `- ما هي الطبقة الثالثة؟ :: الشبكة ^${arabic.id}`);
  assert.deepEqual(after.filter((_, i) => i !== 1), before.filter((_, i) => i !== 1));
  assert.throws(() => blocks.rewriteBlock(md, 'b-zzzzzz', 'x :: y'), /no longer in the note/);
});

test('cards map to deck fields and back, refusing what a line cannot hold', () => {
  const [cloze] = blocks.parse('{{DNS}} resolves {{names}}').blocks;
  const card = blocks.toCard(cloze);
  assert.equal(card.type, 'cloze');
  assert.equal(card.prompt, '[___] resolves [___]');
  assert.deepEqual(card.blanks.map((b) => b.answer), ['DNS', 'names']);
  assert.equal(blocks.contentFromCard(card, 'cloze'), '{{DNS}} resolves {{names}}');
  assert.throws(() => blocks.contentFromCard({ type: 'mcq', prompt: 'x' }, 'flashcard'), /lives in a note/);
  assert.throws(() => blocks.contentFromCard({ type: 'flashcard', prompt: 'a :: b', answerText: 'c' }, 'flashcard'), /front cannot contain/);
  assert.equal(
    blocks.contentFromCard({ type: 'flashcard', prompt: 'line one\nline two', answerText: 'b' }, 'flashcard'),
    'line one line two :: b'
  );
});
