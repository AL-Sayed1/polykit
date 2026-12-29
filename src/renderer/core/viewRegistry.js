// Renderer view registry (UMD). Adding a view = one registerView() call + its #view-<id> markup.
// app.js seeds the registry from src/shared/views.js (id/title/accelerator/order) and features
// attach lifecycle hooks via registerView({ id, onShow, onHide, lazyLoad }) (merged by id).
//
//   onShow(ctx, from) — every time switchView() lands on the view; `from` is the view it left
//   lazyLoad(ctx) — once, the first time the view is shown (before onShow)
//   onHide(ctx)   — when switchView() leaves the view; the view's timer scope is disposed after it
(function attachPolyKitViewRegistry(global) {
  'use strict';

  function createViewRegistry(seed) {
    const views = new Map();
    const loaded = new Set();

    function registerView(def) {
      if (!def || typeof def.id !== 'string' || !def.id) throw new Error('registerView: id required');
      const prev = views.get(def.id) || {};
      const merged = { ...prev, ...def };
      // Hooks accumulate so several features can observe the same view.
      for (const hook of ['onShow', 'onHide', 'lazyLoad']) {
        const list = [...(prev[`_${hook}`] || [])];
        if (typeof def[hook] === 'function') list.push(def[hook]);
        merged[`_${hook}`] = list;
        delete merged[hook];
      }
      views.set(def.id, merged);
      return merged;
    }

    function run(id, hook, ctx, from) {
      const v = views.get(id);
      if (!v) return;
      for (const fn of v[`_${hook}`] || []) fn(ctx, from);
    }

    function timerScope(id) {
      const timers = global.PolyKitTimers;
      return timers ? timers.getTimerScope(`view:${id}`) : null;
    }

    /** Lifecycle transition used by switchView(). Same-view switches re-run onShow (legacy behavior). */
    function transition(prevId, nextId, ctx) {
      if (prevId && prevId !== nextId && views.has(prevId)) {
        run(prevId, 'onHide', ctx);
        const scope = timerScope(prevId);
        if (scope) scope.dispose();
      }
      if (!views.has(nextId)) return;
      if (!loaded.has(nextId)) {
        loaded.add(nextId);
        run(nextId, 'lazyLoad', ctx);
      }
      run(nextId, 'onShow', ctx, prevId);
    }

    function unregisterView(id) {
      loaded.delete(id);
      return views.delete(id);
    }

    function removeSpotlightByAddon(addonId) {
      for (const v of views.values()) {
        if (Array.isArray(v.spotlight)) {
          v.spotlight = v.spotlight.filter((cmd) => cmd?.addon !== addonId);
        }
      }
    }

    const api = {
      registerView,
      unregisterView,
      removeSpotlightByAddon,
      transition,
      timerScope,
      has: (id) => views.has(id),
      get: (id) => views.get(id) || null,
      ids: () => Array.from(views.keys()),
      list: () => Array.from(views.values()),
      titles() {
        const out = {};
        for (const v of views.values()) out[v.id] = v.title;
        return out;
      },
      /** Views rendered inside #workspace-scroll (everything except standalone views such as Moodle). */
      workspaceViewIds: () => Array.from(views.values()).filter((v) => !v.standalone).map((v) => v.id),
      /** Ctrl/Cmd+1–8 and Alt+[ / ] cycle order. */
      workspaceTabOrder: () => Array.from(views.values()).filter((v) => v.workspaceTab).map((v) => v.id),
      /** Flattened Spotlight "View" commands: [{ label, view, moodleTab? }]. */
      spotlightCommands() {
        const out = [];
        for (const v of views.values()) {
          for (const cmd of v.spotlight || [{ label: v.title }]) out.push({ ...cmd, view: v.id });
        }
        return out;
      },
    };

    for (const def of seed || []) registerView({ ...def });
    return api;
  }

  const api = { createViewRegistry };

  global.PolyKitViewRegistry = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
