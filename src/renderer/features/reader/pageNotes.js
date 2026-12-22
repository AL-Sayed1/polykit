// PolyKit renderer feature: notes written on a document's page: typing one, and dragging it somewhere else.
(function attachPolyKitFeatureReaderPageNotes(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const WIDTH = 0.3; // of the page
  const MOVE_PX = 4;
  const MAX_TEXT = 4000;

  /** A note's place after its corner moves to (x, y), kept on the page. */
  const placeAt = (rect, x, y) => ({ ...rect, x: Math.min(1 - rect.w, Math.max(0, x)), y: Math.min(1 - Math.min(1, rect.h), Math.max(0, y)) });

  const factory = pkRegistry.define('readerPageNotes', function createReaderPageNotesFeature() {
    /** `pageEl(n)` is a page on screen; `place(el, rect)` puts a note at its place on it. */
    function create({ pageEl, place }) {
      /** Lets the person write at `rect`. Resolves with { text, rect } or null when nothing is left to keep. */
      function edit(rect, { text = '', color }) {
        const page = pageEl(rect.p);
        const spot = placeAt({ ...rect, w: rect.w || WIDTH, h: rect.h || 0 }, rect.x, rect.y);
        return new Promise((resolve) => {
          const area = document.createElement('textarea');
          area.className = 'pk-rd-note-edit';
          area.dataset.color = color;
          area.dir = 'auto';
          area.maxLength = MAX_TEXT;
          area.value = text;
          area.placeholder = 'Write a note';
          area.setAttribute('aria-label', 'Note on the page');
          const fit = () => {
            area.style.height = 'auto';
            area.style.height = `${area.scrollHeight}px`;
          };
          let over = false;
          const finish = () => {
            if (over) return;
            over = true;
            const value = area.value.trim();
            const h = Math.min(1, area.offsetHeight / page.offsetHeight);
            area.remove();
            resolve(value ? { text: value, rect: placeAt({ ...spot, h }, spot.x, spot.y) } : null);
          };
          area.addEventListener('input', fit);
          area.addEventListener('blur', finish);
          area.addEventListener('pointerdown', (e) => e.stopPropagation());
          area.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing)) {
              e.preventDefault();
              area.blur();
            }
          });
          place(area, spot);
          page.append(area);
          fit();
          area.focus({ preventScroll: true });
          area.setSelectionRange(text.length, text.length);
        });
      }

      /** Follows a press on a note. Resolves with its new place, or null when it was only a click. */
      function drag(event, rect, el) {
        const box = pageEl(rect.p).getBoundingClientRect();
        const start = { x: event.clientX, y: event.clientY };
        return new Promise((resolve) => {
          let next = null;
          const move = (e) => {
            const dx = e.clientX - start.x;
            const dy = e.clientY - start.y;
            if (!next && Math.hypot(dx, dy) < MOVE_PX) return;
            next = placeAt(rect, rect.x + dx / box.width, rect.y + dy / box.height);
            place(el, next);
          };
          const stop = (e) => {
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', stop);
            document.removeEventListener('pointercancel', stop);
            resolve(e.type === 'pointerup' ? next : null);
          };
          document.addEventListener('pointermove', move);
          document.addEventListener('pointerup', stop);
          document.addEventListener('pointercancel', stop);
        });
      }

      return { edit, drag };
    }

    return { create };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'readerPageNotes', factory, placeAt };
})(typeof window !== 'undefined' ? window : globalThis);
