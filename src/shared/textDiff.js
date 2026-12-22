// What changed between two texts, by line and then by word (UMD). Used to show an earlier version of a note against
// the note as it is now.
(function attachPolyKitTextDiff(global) {
  'use strict';

  const TOKEN_RE = /\s+|[\p{L}\p{N}\p{M}_]+|[^\s\p{L}\p{N}\p{M}_]/gu;
  // A comparison needs a table of one length by the other; beyond this the middle counts as rewritten.
  const MAX_CELLS = 4_000_000;
  const ALIKE = 0.5;
  const SHORT = 40; // a line this short that took the place of another reads best side by side with it

  /** Pairs of equal items, in order: [[index in a, index in b]]. */
  function common(a, b) {
    let head = 0;
    while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
    let tail = 0;
    while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
    const pairs = [];
    for (let i = 0; i < head; i += 1) pairs.push([i, i]);
    const rows = a.length - head - tail;
    const cols = b.length - head - tail;
    if (rows && cols && rows * cols <= MAX_CELLS) {
      const width = cols + 1;
      const best = new Uint32Array((rows + 1) * width);
      for (let i = rows - 1; i >= 0; i -= 1) {
        for (let j = cols - 1; j >= 0; j -= 1) {
          best[i * width + j] = a[head + i] === b[head + j]
            ? best[(i + 1) * width + j + 1] + 1
            : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
        }
      }
      for (let i = 0, j = 0; i < rows && j < cols;) {
        if (a[head + i] === b[head + j]) pairs.push([head + i++, head + j++]);
        else if (best[(i + 1) * width + j] >= best[i * width + j + 1]) i += 1;
        else j += 1;
      }
    }
    for (let i = tail; i > 0; i -= 1) pairs.push([a.length - i, b.length - i]);
    return pairs;
  }

  /** `a` against `b` as [{ side: 'both' | 'a' | 'b', text }], in reading order. */
  function words(a, b) {
    const left = a.match(TOKEN_RE) || [];
    const right = b.match(TOKEN_RE) || [];
    const parts = [];
    const add = (side, text) => {
      if (!text) return;
      const last = parts[parts.length - 1];
      if (last && last.side === side) last.text += text;
      else parts.push({ side, text });
    };
    let i = 0;
    let j = 0;
    for (const [x, y] of [...common(left, right), [left.length, right.length]]) {
      add('b', right.slice(j, y).join(''));
      add('a', left.slice(i, x).join(''));
      add('both', left[x]);
      i = x + 1;
      j = y + 1;
    }
    return parts;
  }

  /** How much of the longer line the two share, from 0 to 1. */
  function alikeness(parts, a, b) {
    const same = parts.filter((p) => p.side === 'both').reduce((n, p) => n + p.text.trim().length, 0);
    return same / (Math.max(a.replace(/\s/g, '').length, b.replace(/\s/g, '').length) || 1);
  }

  /**
   * Lines of `a` against lines of `b`; equal ones are left out. An entry is { a, b } for a line that was reworded,
   * { a } for one only `a` has, and { b, at } for one only `b` has, standing before line `at` of `a`.
   * `changes` counts the places that differ.
   */
  function lines(a, b) {
    const entries = [];
    let changes = 0;
    let i = 0;
    let j = 0;
    for (const [x, y] of [...common(a, b), [a.length, b.length]]) {
      if (x > i || y > j) changes += 1;
      const swapped = x - i === 1 && y - j === 1 && Math.max(a[i].length, b[j].length) <= SHORT;
      let onlyA = [];
      let onlyB = [];
      const flush = (at) => {
        entries.push(...onlyB.map((line) => ({ b: line, at: onlyA[0] ?? at })), ...onlyA.map((line) => ({ a: line })));
        onlyA = [];
        onlyB = [];
      };
      for (; i < x || j < y; i = Math.min(i + 1, x), j = Math.min(j + 1, y)) {
        if (i < x && j < y && (swapped || alikeness(words(a[i], b[j]), a[i], b[j]) >= ALIKE)) {
          flush(i);
          entries.push({ a: i, b: j });
          continue;
        }
        if (j < y) onlyB.push(j);
        if (i < x) onlyA.push(i);
      }
      flush(x);
      i = x + 1;
      j = y + 1;
    }
    return { entries, changes };
  }

  const api = { lines, words, common };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.PolyKitTextDiff = api;
})(typeof window !== 'undefined' ? window : globalThis);
