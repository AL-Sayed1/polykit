// Whether PolyKit's window is on show, or minimized or closed to the tray. Use this, not document.hidden, which is
// never true in this window (see main/windowShown.js).
(function (root) {
  'use strict';

  function create(bridge) {
    const listeners = new Set();
    let shown = true;
    let told = false; // a change came in before the first answer
    const set = (next) => {
      if (next === shown) return;
      shown = next;
      for (const fn of [...listeners]) fn(shown);
    };
    bridge?.onShownChanged((next) => {
      told = true;
      set(Boolean(next));
    });
    bridge?.isShown().then((now) => { if (!told) set(Boolean(now)); });
    return {
      isShown: () => shown,
      /** fn(shown) on every change, until `signal` aborts. */
      onChange(fn, { signal } = {}) {
        listeners.add(fn);
        signal?.addEventListener('abort', () => listeners.delete(fn), { once: true });
      },
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { create };
  else root.PolyKitWindowShown = create(root.polykit?.window);
})(typeof window !== 'undefined' ? window : globalThis);
