// PolyKit renderer feature: undo and redo for what is marked in a document.
(function attachPolyKitFeatureReaderHistory(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const MAX_STEPS = 100;

  /**
   * `write(highlight)` saves a highlight and `erase(id)` removes one; both resolve true when it is done.
   * `onChange()` runs when what can be undone changes.
   */
  function createHistory({ write, erase, onChange }) {
    let done = [];
    let undone = [];
    let busy = false;

    async function move(from, to, side) {
      const step = from[from.length - 1];
      if (!step || busy) return false;
      busy = true;
      try {
        const target = step[side];
        if (!(await (target ? write(target) : erase((step.before || step.after).id)))) return false;
        from.pop();
        to.push(step);
        return true;
      } finally {
        busy = false;
        onChange?.();
      }
    }

    return {
      /** `before` is null for a new highlight, `after` for a removed one. */
      record(before, after) {
        done = [...done, { before, after }].slice(-MAX_STEPS);
        undone = [];
        onChange?.();
      },
      undo: () => move(done, undone, 'before'),
      redo: () => move(undone, done, 'after'),
      canUndo: () => done.length > 0,
      canRedo: () => undone.length > 0,
      clear() {
        done = [];
        undone = [];
        onChange?.();
      },
    };
  }

  const factory = pkRegistry.define('readerHistory', () => ({ create: createHistory }));
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'readerHistory', factory, createHistory };
})(typeof window !== 'undefined' ? window : globalThis);
