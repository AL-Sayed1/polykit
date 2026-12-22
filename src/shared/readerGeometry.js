// Pure helpers of the document reader: selected text and its rectangles, hit tests and search. No DOM.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PolyKitReaderGeometry = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Joins the boxes of one selection into one per line. Boxes are { x, y, w, h } in pixels, in reading order. */
  function mergeLines(boxes) {
    const out = [];
    for (const box of boxes) {
      if (box.w < 1 || box.h < 1) continue;
      const line = out.find((l) => {
        const shared = Math.min(l.y + l.h, box.y + box.h) - Math.max(l.y, box.y);
        const gap = Math.max(l.x, box.x) - Math.min(l.x + l.w, box.x + box.w);
        return shared > Math.min(l.h, box.h) * 0.6 && gap < Math.max(l.h, box.h) * 1.5;
      });
      if (!line) {
        out.push({ ...box });
        continue;
      }
      const right = Math.max(line.x + line.w, box.x + box.w);
      const bottom = Math.max(line.y + line.h, box.y + box.h);
      line.x = Math.min(line.x, box.x);
      line.y = Math.min(line.y, box.y);
      line.w = right - line.x;
      line.h = bottom - line.y;
    }
    return out;
  }

  /** Selected PDF text as a person would copy it: one paragraph, words split over two lines joined again. */
  function cleanText(text) {
    return String(text || '')
      .replace(/\u00ad/g, '')
      .replace(/(\p{Ll})-\s*\n\s*(?=\p{Ll})/gu, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** The highlight under a point (shares of page `p`), the smallest first so one inside another can be reached. */
  function highlightAt(highlights, p, x, y) {
    const size = (h) => h.rects.reduce((sum, r) => sum + r.w * r.h, 0);
    return highlights
      .filter((h) => h.rects.some((r) => r.p === p && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h))
      .sort((a, b) => size(a) - size(b))[0] || null;
  }

  /** Lower case without accents, one character for each input character, so offsets keep their meaning. */
  function foldChars(text) {
    return Array.from(String(text), (c) => {
      const plain = c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      return plain.length === c.length ? plain : c.toLowerCase().length === c.length ? c.toLowerCase() : c;
    }).join('').replace(/\s/g, ' ');
  }

  /** Where `query` occurs: [{ from, to }]. A space in the query matches any run of spaces. */
  function findAll(text, query, limit = 500) {
    const words = foldChars(query).trim().split(/ +/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!words.length) return [];
    const out = [];
    for (const match of foldChars(text).matchAll(new RegExp(words.join(' +'), 'g'))) {
      out.push({ from: match.index, to: match.index + match[0].length });
      if (out.length >= limit) break;
    }
    return out;
  }

  /** One string for a page, and where each text item starts in it. */
  function pageText(items) {
    let text = '';
    const starts = [];
    for (const item of items) {
      starts.push(text.length);
      text += item.str;
      if (item.hasEOL) text += ' ';
    }
    return { text, starts };
  }

  /** The item and offset of a position in `pageText`. */
  function locate(starts, items, at) {
    let i = starts.length - 1;
    while (i > 0 && starts[i] > at) i -= 1;
    return { item: i, offset: Math.min(at - starts[i], items[i]?.str.length || 0) };
  }

  return { mergeLines, cleanText, highlightAt, findAll, pageText, locate };
});
