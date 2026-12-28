// Whether PolyKit's window is on show, or minimized or closed to the tray. Use this, not document.hidden, which is
// never true in this window (see main/windowShown.js). Closing to the tray is quitting for the person who does it: what
// plays or runs only for them ends then (onClosed), while reminders, sync and the MCP server go on.
(function (root) {
  'use strict';

  function create(bridge, doc = root.document) {
    const listeners = new Set();
    const closers = new Set();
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
    bridge?.onClosedToTray?.(() => { for (const fn of [...closers]) fn(); });
    bridge?.isShown().then((now) => { if (!told) set(Boolean(now)); });
    return {
      isShown: () => shown,
      /** Whether the person can be looking at `el`: the window has the focus, and nothing lies over it where it counts. */
      isWatched(el) {
        if (!shown || !el?.isConnected || !doc.hasFocus()) return false;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return false;
        return [0.3, 0.7].every((part) => el.contains(doc.elementFromPoint(r.left + r.width / 2, r.top + r.height * part)));
      },
      /** fn() when the window is closed to the tray. */
      onClosed(fn) { closers.add(fn); },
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
