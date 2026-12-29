// Today → what its cards share: the text of a card with nothing to show, and whether a card has a line of room left.
(function attachPolyKitTodayCardParts(root) {
  'use strict';

  const { esc } = root.PolyKitEscape || require('../../../shared/escape');

  /**
   * An empty card says what goes there, and has one button when there is something to do about it.
   * `button`: { label, attr } where attr is the data attribute the card listens for, such as 'data-add-classes'.
   */
  function emptyHtml(text, button = null) {
    return `<div class="pk-card-empty"><p>${esc(text)}</p>${button ? `<button type="button" class="btn btn-sm${button.quiet ? '' : ' btn-primary'}" ${button.attr}>${esc(button.label)}</button>` : ''}</div>`;
  }

  /** The empty text of a card that courses fill: what comes there, or that a course addon brings it. */
  function courseEmptyHtml(what, none) {
    return root.PolyKitAddonSlots?.courseworkProviders?.().length
      ? emptyHtml(none)
      : emptyHtml(`${what} show here once a course addon brings your courses in.`, { label: 'Browse Course Addons', attr: 'data-store-category="Courses"', quiet: true });
  }

  /** Runs fn(width, height) when the inside of `el` gets another size, until `signal` ends. */
  function onResize(el, fn, signal) {
    if (!root.ResizeObserver) return;
    let last = '';
    const watch = new root.ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const next = `${Math.round(width)}x${Math.round(height)}`;
      if (!width || next === last) return; // Today is hidden, or nothing changed
      last = next;
      fn(width, height);
    });
    watch.observe(el);
    signal?.addEventListener('abort', () => watch.disconnect(), { once: true });
  }

  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  const api = { emptyHtml, courseEmptyHtml, onResize, plural };
  root.PolyKitTodayCardParts = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
