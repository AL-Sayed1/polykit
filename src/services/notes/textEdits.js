'use strict';

// Changes parts of a note in place, the way coding agents edit files: each edit names the exact text to replace, and
// all of them apply or none does. Card lines end with a `^b-…` anchor that holds their review history, so an edit may
// leave anchors out: the text still matches, and a card that was kept or reworded gets its anchor back.
const blocks = require('../../shared/notebookBlocks');

const ANCHOR = '[ \\t]+\\^b-[0-9a-z]{6,12}(?=[ \\t]*(?:\\\\)?$)';
const SAME_CARD = 0.4; // share of words a reworded card keeps
const SHOWN_LINES = 10;

const unix = (text) => String(text ?? '').replace(/\r\n?/g, '\n');
const withoutAnchors = (text) => text.replace(new RegExp(ANCHOR, 'gm'), '');
const lineAt = (text, index) => text.slice(0, index).split('\n').length;
const shown = (line) => (line.length > 160 ? `${line.slice(0, 160)}…` : line);

function occurrences(text, needle) {
  const out = [];
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) out.push([at, at + needle.length]);
  return out;
}

/** Where `needle` stands in `text` when anchors are left out of both. */
function occurrencesWithoutAnchors(text, needle) {
  const bare = withoutAnchors(needle);
  if (!bare.trim()) return [];
  const at = []; // index in the bare text -> index in the text
  let plain = '';
  let last = 0;
  const take = (to) => {
    for (let i = last; i < to; i += 1) at.push(i);
    plain += text.slice(last, to);
  };
  for (const m of text.matchAll(new RegExp(ANCHOR, 'gm'))) {
    take(m.index);
    last = m.index + m[0].length;
  }
  take(text.length);
  return occurrences(plain, bare).map(([from, to]) => [at[from], at[to - 1] + 1]);
}

/** The line that was probably meant, for a text that is not there. */
function closest(text, needle) {
  const loose = (value) => withoutAnchors(value).replace(/\s+/g, ' ').trim().toLowerCase();
  const wanted = loose(needle.split('\n').find((l) => l.trim()) || '');
  if (!wanted) return '';
  const lines = text.split('\n');
  const i = lines.findIndex((l) => loose(l).includes(wanted));
  return i < 0 ? '' : ` Line ${i + 1} is close: ${JSON.stringify(shown(lines[i]))}.`;
}

function replaceAt(text, [start, end], replacement) {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const newline = text.indexOf('\n', end);
  const lineEnd = newline < 0 ? text.length : newline;
  // The anchor behind the match belongs to the old line, not to whatever the new text ends with.
  const after = withoutAnchors(text.slice(end, lineEnd));
  if (!replacement && start === lineStart && !after.trim() && end > start && text[end - 1] !== '\n') {
    // Whole lines were removed: their line break goes too.
    return newline >= 0 ? text.slice(0, lineStart) + text.slice(newline + 1) : text.slice(0, Math.max(0, lineStart - 1));
  }
  return text.slice(0, start) + replacement + after + text.slice(lineEnd);
}

const wordsOf = (text) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);

function likeness(a, b) {
  if (a.text === b.text) return 3;
  if (a.kind === 'flashcard' && b.kind === 'flashcard' && a.front === b.front) return 2;
  const [x, y] = [wordsOf(a.text), wordsOf(b.text)];
  const share = (2 * [...x].filter((w) => y.has(w)).length) / (x.size + y.size || 1);
  return share >= SAME_CARD ? share : 0;
}

/** Gives cards that `after` kept or reworded without their anchor the anchor they had in `before`. */
function keepAnchors(before, after) {
  const now = blocks.parse(after).blocks;
  const present = new Set(now.map((b) => b.id).filter(Boolean));
  const lost = blocks.parse(before).blocks.filter((b) => b.id && b.kind !== 'question' && !present.has(b.id));
  const free = now.filter((b) => !b.id);
  if (!lost.length || !free.length) return after;
  const lines = after.split('\n');
  const pairs = lost
    .flatMap((old) => free.map((card) => ({ old, card, score: likeness(old, card) })))
    .filter((p) => p.score)
    .sort((a, b) => b.score - a.score);
  const done = new Set();
  for (const { old, card } of pairs) {
    if (done.has(old) || done.has(card)) continue;
    done.add(old).add(card);
    lines[card.line - 1] = blocks.withId(lines[card.line - 1], old.id);
  }
  return lines.join('\n');
}

/** `markdown` after every edit ({ old_text, new_text, replace_all }) in order. Throws, naming the edit, when one cannot apply. */
function applyEdits(markdown, edits) {
  const before = unix(markdown);
  let text = before;
  edits.forEach((edit, i) => {
    const fail = (message) => {
      throw new Error(`${edits.length > 1 ? `Edit ${i + 1} of ${edits.length}: ` : ''}${message} Nothing was written.`);
    };
    const oldText = unix(edit.old_text);
    const newText = unix(edit.new_text);
    if (!oldText) fail('old_text is empty. To add to the end of the page, use action "append".');
    if (oldText === newText) fail('old_text and new_text are the same.');
    let found = occurrences(text, oldText);
    if (!found.length) found = occurrencesWithoutAnchors(text, oldText);
    if (!found.length) fail(`old_text is not on the page. Copy it exactly from polykit_notes_read, with its line breaks and spaces.${closest(text, oldText)}`);
    if (found.length > 1 && !edit.replace_all) {
      const lines = found.slice(0, SHOWN_LINES).map(([at]) => lineAt(text, at));
      fail(`old_text is on the page ${found.length} times (line ${lines.join(', ')}${found.length > lines.length ? ', …' : ''}). Include more of the text around it, or set replace_all to true.`);
    }
    for (const range of found.reverse()) text = replaceAt(text, range, newText);
  });
  return keepAnchors(before, text);
}

/** The lines of `after` that differ from `before`, with a little around them. */
function changedPart(before, after, { around = 2, maxChars = 6000 } = {}) {
  const a = before.split('\n');
  const b = after.split('\n');
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  const from = Math.max(0, start - around);
  const to = Math.min(b.length, b.length - end + around);
  const markdown = b.slice(from, to).join('\n');
  return { startLine: from + 1, endLine: Math.max(from + 1, to), ...(markdown.length <= maxChars ? { markdown } : { tooLongToShow: true }) };
}

module.exports = { applyEdits, keepAnchors, changedPart };
