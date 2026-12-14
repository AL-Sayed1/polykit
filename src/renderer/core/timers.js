// Timer scopes (UMD). Every renderer setInterval is created through a scope so a view can
// dispose its timers on hide. Scope "app" is the global, never-disposed scope used by
// long-lived timers (CRN seat watcher, Outlook feed poll, hourly portal sync, Pomodoro ticker,
// exam timer) that must keep running while their view is hidden. Today widgets get their own
// per-mount scope from features/today/widgetRegistry.js (disposed on unmount).
//
// activeCount() is the number of live timers across ALL scopes (leak checks in tests).
(function attachPolyKitTimers(global) {
  'use strict';

  const scopes = new Map();
  let active = 0;

  function createTimerScope(name = 'anonymous') {
    const intervals = new Set();
    const timeouts = new Set();
    const scope = {
      name,
      setInterval(fn, ms, ...args) {
        const id = global.setInterval(fn, ms, ...args);
        intervals.add(id);
        active++;
        return id;
      },
      clearInterval(id) {
        if (intervals.delete(id)) active--;
        global.clearInterval(id);
      },
      setTimeout(fn, ms, ...args) {
        const id = global.setTimeout(() => {
          if (timeouts.delete(id)) active--;
          fn(...args);
        }, ms);
        timeouts.add(id);
        active++;
        return id;
      },
      clearTimeout(id) {
        if (timeouts.delete(id)) active--;
        global.clearTimeout(id);
      },
      get size() {
        return intervals.size + timeouts.size;
      },
      dispose() {
        for (const id of intervals) global.clearInterval(id);
        for (const id of timeouts) global.clearTimeout(id);
        active -= intervals.size + timeouts.size;
        intervals.clear();
        timeouts.clear();
      },
    };
    return scope;
  }

  /** Named singleton scope (e.g. getTimerScope('app'), getTimerScope('view:calendar')). */
  function getTimerScope(name) {
    if (!scopes.has(name)) scopes.set(name, createTimerScope(name));
    return scopes.get(name);
  }

  const api = { createTimerScope, getTimerScope, activeCount: () => active };

  global.PolyKitTimers = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
