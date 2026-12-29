// Loads and saves the Today layout. Saves are debounced and revision-checked; a conflict reloads.
(function attachPolyKitBentoPersistence(global) {
  'use strict';

  const SAVE_DELAY_MS = 400;

  function createPersistence({ api, onConflict, onError } = {}) {
    let revision = null;
    let pending = null;
    let timer = null;
    let chain = Promise.resolve();

    async function load() {
      if (!api?.getLayout) return null;
      const res = await api.getLayout().catch(() => null);
      if (!res?.success) {
        if (res?.message) onError?.(res.message);
        return null;
      }
      revision = res.revision;
      return res.layout;
    }

    function flush() {
      if (timer) global.clearTimeout(timer);
      timer = null;
      chain = chain.then(async () => {
        if (!pending || !api?.saveLayout) return;
        const layout = pending;
        pending = null;
        const res = await api.saveLayout({ layout, expectedRevision: revision }).catch((err) => ({ success: false, message: err.message }));
        if (res?.success) revision = res.revision;
        else if (res?.conflict) {
          pending = null;
          await onConflict?.();
        } else onError?.(res?.message || 'Could not save the layout');
      });
      return chain;
    }

    function save(layout) {
      pending = layout;
      if (timer) global.clearTimeout(timer);
      timer = global.setTimeout(flush, SAVE_DELAY_MS);
    }

    /** The saved layout changed elsewhere while this one is being arranged: what is on screen is saved over it. */
    async function keepMine() {
      const res = await api?.getLayout?.().catch(() => null);
      if (res?.success) revision = res.revision;
    }

    async function reset() {
      if (timer) global.clearTimeout(timer);
      timer = null;
      pending = null;
      await chain;
      if (!api?.resetLayout) return null;
      const res = await api.resetLayout().catch(() => null);
      if (!res?.success) return null;
      revision = res.revision;
      return res.layout;
    }

    return { load, save, flush, reset, keepMine, waiting: () => Boolean(pending) };
  }

  const api = { createPersistence };
  global.PolyKitBentoPersistence = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
