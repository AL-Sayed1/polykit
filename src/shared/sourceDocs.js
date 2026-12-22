(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PolyKitSourceDocs = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Documents read beside notes, and the highlights made in them.
  //   source id     src_<16 hex>  derived from the linked material, so two notes share one document's highlights
  //   highlight     { id: 'h-…', type: 'text'|'area'|'note', color, rects: [{ p, x, y, w, h }], text, note, image, createdAt }
  //                 `p` is the 1-based page; x, y, w and h are shares (0 to 1) of that page, so zoom never matters.
  //                 A 'note' is `note` written on the page itself, at its one rectangle
  //   citation      polykit://open/source/<source id>#<highlight id>, an ordinary Markdown link in the note
  const SOURCE_ID_RE = /^src_[a-f0-9]{16}$/;
  const HIGHLIGHT_ID_RE = /^h-[0-9a-z]{6,12}$/;
  const LINK_RE = /^polykit:\/\/open\/source\/(src_[a-f0-9]{16})(?:#(h-[0-9a-z]{6,12}|p\d{1,5}))?$/;
  const IMAGE_REF_RE = /^assets\/[a-f0-9]{40}\.(?:png|jpe?g|webp)$/;
  const TYPES = Object.freeze(['text', 'area', 'note']);
  const COLORS = Object.freeze(['yellow', 'green', 'blue', 'pink', 'purple']);
  // What the reader opens. Everything but PDF is turned into one first.
  const DOCUMENT_EXTS = Object.freeze(['pdf', 'pptx', 'ppt', 'docx', 'doc', 'odt', 'odp', 'rtf', 'txt', 'md']);
  const MAX_HIGHLIGHTS = 5000;
  const MAX_RECTS = 400;
  const MAX_TEXT = 8000;
  const MAX_NOTE = 4000;

  const fail = (what) => {
    throw new Error(`Invalid highlight: ${what}`);
  };
  const share = (value) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(Math.min(1, Math.max(0, n)) * 1e5) / 1e5 : fail('a rectangle is not a number');
  };

  function makeId(rng = Math.random) {
    let id = '';
    while (id.length < 8) id += Math.floor(rng() * 36).toString(36);
    return `h-${id}`;
  }

  function normalizeRect(rect) {
    const p = Number(rect?.p);
    if (!Number.isInteger(p) || p < 1 || p > 99999) return fail('page');
    const x = share(rect.x);
    const y = share(rect.y);
    const w = Math.min(share(rect.w), 1 - x);
    const h = Math.min(share(rect.h), 1 - y);
    return w > 0 && h > 0 ? { p, x, y, w: share(w), h: share(h) } : fail('an empty rectangle');
  }

  function normalizeHighlight(value) {
    if (!value || typeof value !== 'object') return fail('not an object');
    if (!HIGHLIGHT_ID_RE.test(String(value.id))) return fail('id');
    if (!TYPES.includes(value.type)) return fail(`type must be one of ${TYPES.join(', ')}`);
    if (!Array.isArray(value.rects) || !value.rects.length || value.rects.length > MAX_RECTS) return fail('rects');
    if (value.type === 'note' && (value.rects.length > 1 || !String(value.note || '').trim())) return fail('a note needs its text and one rectangle');
    const out = {
      id: String(value.id),
      type: value.type,
      color: COLORS.includes(value.color) ? value.color : COLORS[0],
      rects: value.rects.map(normalizeRect),
      text: String(value.text || '').slice(0, MAX_TEXT),
      note: String(value.note || '').slice(0, MAX_NOTE),
      createdAt: Number.isNaN(Date.parse(value.createdAt)) ? new Date().toISOString() : new Date(value.createdAt).toISOString(),
    };
    if (value.image !== undefined && value.image !== null) {
      if (!IMAGE_REF_RE.test(String(value.image))) return fail('image');
      out.image = String(value.image);
    }
    return out;
  }

  /** The stored list in reading order, without entries a hand edit broke. */
  function parseHighlights(list) {
    const out = new Map();
    for (const entry of Array.isArray(list) ? list.slice(0, MAX_HIGHLIGHTS) : []) {
      try {
        const clean = normalizeHighlight(entry);
        out.set(clean.id, clean);
      } catch {
        // left out
      }
    }
    return sortHighlights([...out.values()]);
  }

  function sortHighlights(list) {
    const at = (h) => h.rects[0];
    return [...list].sort((a, b) => at(a).p - at(b).p || at(a).y - at(b).y || at(a).x - at(b).x);
  }

  const pageOf = (highlight) => highlight.rects[0].p;

  const linkFor = (sourceId, anchor = '') => `polykit://open/source/${sourceId}${anchor ? `#${anchor}` : ''}`;

  /** { sourceId, highlightId, page } for a citation link, or null for any other link. */
  function parseLink(href) {
    const match = LINK_RE.exec(String(href || ''));
    if (!match) return null;
    const anchor = match[2] || '';
    return { sourceId: match[1], highlightId: anchor.startsWith('h-') ? anchor : null, page: anchor.startsWith('p') ? Number(anchor.slice(1)) : null };
  }

  /** Every source a note's Markdown cites: [{ sourceId, highlightId }]. */
  function citationsIn(markdown) {
    return [...String(markdown || '').matchAll(/polykit:\/\/open\/source\/(src_[a-f0-9]{16})(?:#(h-[0-9a-z]{6,12}))?/g)]
      .map((m) => ({ sourceId: m[1], highlightId: m[2] || null }));
  }

  const extensionOf = (name) => (/\.([a-z0-9]{1,5})$/i.exec(String(name || ''))?.[1] || '').toLowerCase();
  const isDocument = (name) => DOCUMENT_EXTS.includes(extensionOf(name));

  return {
    COLORS, DOCUMENT_EXTS, MAX_HIGHLIGHTS, SOURCE_ID_RE, HIGHLIGHT_ID_RE,
    makeId, normalizeHighlight, parseHighlights, sortHighlights, pageOf, linkFor, parseLink, citationsIn, extensionOf, isDocument,
  };
});
