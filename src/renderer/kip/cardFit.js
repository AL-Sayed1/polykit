// Keeps Kip's card inside its bento cell: the scene keeps a minimum size and the extras give way from the bottom up.
// The level is found by measuring the real layout, so width, height, zoom and text length are all accounted for.
(function attachKipFit(global) {
  'use strict';

  // 1 hides the Study Hub tile, 2 the whole pulse panel, 3 the XP row, 4 the pills and the speech bubble.
  const MAX_LEVEL = 4;

  /** The lowest level at which the content fits, or the highest level when none does (the card then scrolls). */
  function chooseFitLevel(fitsAt, maxLevel = MAX_LEVEL) {
    for (let level = 0; level < maxLevel; level += 1) {
      if (fitsAt(level)) return level;
    }
    return maxLevel;
  }

  function fit(card) {
    const layout = card.querySelector('.dash-companion-layout');
    if (!layout || !card.clientHeight) return;
    chooseFitLevel((level) => {
      card.dataset.kipFit = String(level);
      return layout.offsetHeight <= card.clientHeight + 1;
    });
    // Nothing fit: the loop stopped one short of the last level.
    if (layout.offsetHeight > card.clientHeight + 1) card.dataset.kipFit = String(MAX_LEVEL);
  }

  /** Refits when the card is resized or one of its parts changes size (new text, a button appearing). */
  function watch(card, signal) {
    if (!card || typeof global.ResizeObserver !== 'function') return;
    let frame = 0;
    const observer = new global.ResizeObserver(() => {
      global.cancelAnimationFrame(frame);
      frame = global.requestAnimationFrame(() => fit(card));
    });
    observer.observe(card);
    card.querySelectorAll('.companion-top-pills, .companion-speech-bubble, .companion-xp-wrap, .companion-pulse-panel, #btn-kip-play-break-game')
      .forEach((el) => observer.observe(el));
    signal?.addEventListener('abort', () => {
      observer.disconnect();
      global.cancelAnimationFrame(frame);
    });
  }

  const api = { chooseFitLevel, watch, MAX_LEVEL };
  global.PolyKitKipFit = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
