// PolyKit renderer feature: the line between a document and the note beside it, dragged or moved with the arrow keys.
(function attachPolyKitFeatureReaderDivider(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const KEY_STEP = 0.03;

  /** `note()` is the element beside the reader; `share()` and `setShare(part)` hold the document's part of the width. */
  function wire({ el, resizer, note, share, setShare }) {
    const leftSide = () => el.classList.contains('is-left');
    resizer.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const main = note().getBoundingClientRect();
      const own = el.getBoundingClientRect();
      const left = Math.min(main.left, own.left);
      const width = main.width + own.width;
      const onLeft = leftSide();
      // The divider keeps its place under the pointer, wherever on it the drag began.
      const grip = e.clientX - (onLeft ? own.right : own.left);
      el.classList.add('is-resizing');
      const move = (m) => {
        const at = (m.clientX - grip - left) / width;
        setShare(onLeft ? at : 1 - at);
      };
      const stop = () => {
        el.classList.remove('is-resizing');
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', stop);
        document.removeEventListener('pointercancel', stop);
      };
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', stop);
      document.addEventListener('pointercancel', stop);
    });
    resizer.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: KEY_STEP, ArrowRight: -KEY_STEP }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      setShare(share() + (leftSide() ? -step : step));
    });
  }

  const factory = pkRegistry.define('readerDivider', () => ({ wire }));
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'readerDivider', factory };
})(typeof window !== 'undefined' ? window : globalThis);
