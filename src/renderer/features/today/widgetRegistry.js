// Today widget registry (UMD) — the seam the Bento layout engine builds on (Stage 15).
//
// A widget is an independently mountable unit of the Today view:
//
//   registry.registerWidget({
//     id: 'kip-companion',               // stable; persisted in layouts later (Stage 18)
//     title: 'Kip',
//     order: 100,                        // update order inside renderDashboard()
//     defaultSize: { w: 6, h: 6 }, minSize: { w: 4, h: 6 },   // bento units: 12 columns, 40px rows
//     root: (doc) => doc.getElementById('dash-companion-card'),   // existing container (markup unchanged)
//     mount(rootEl, w) {},               // binds listeners with { signal: w.signal }; timers via w.timers
//     update(data, w) {},                // idempotent re-render from dashboard data (optional)
//     unmount(w) {},                     // extra teardown (observers…); timers + listeners are disposed for you
//     onShow(w) {}, onHide(w) {},        // Today view shown/hidden (pause per-second ticks while hidden)
//   });
//
// `w` (the widget context) = { ...baseCtx, id, root, timers, signal } where `timers` is a timer scope
// owned by this mount (disposed on unmount) and `signal` aborts on unmount (removes listeners).
// Singleton widgets mount into their markup in #view-dashboard. A widget with `multiple: true` builds
// its own root (`create(doc)`) and can be mounted once per layout instance:
//   registry.mount('sticky-note', rootEl, { instanceId: 'sticky-note-ab12', config });
// Such instances are keyed by instanceId, and `w.instanceId` / `w.config` identify them.
(function attachPolyKitTodayWidgets(global) {
  'use strict';

  const SIZE_RE = (v) => v && Number.isInteger(v.w) && Number.isInteger(v.h) && v.w > 0 && v.h > 0;

  function createWidgetRegistry({ timers, ctx = {}, doc } = {}) {
    const specs = new Map();
    const mounted = new Map(); // id -> widget context
    let baseCtx = ctx;
    let lastData = null;
    const timerApi = () => timers || global.PolyKitTimers;
    const docRef = () => doc || global.document;

    function registerWidget(spec) {
      if (!spec || typeof spec.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(spec.id)) {
        throw new Error('registerWidget: id must be kebab-case');
      }
      if (specs.has(spec.id)) throw new Error(`registerWidget: "${spec.id}" already registered`);
      if (typeof spec.title !== 'string' || !spec.title) throw new Error(`registerWidget(${spec.id}): title required`);
      for (const hook of ['mount', 'update', 'unmount', 'onShow', 'onHide', 'root', 'create']) {
        if (spec[hook] !== undefined && typeof spec[hook] !== 'function') {
          throw new Error(`registerWidget(${spec.id}): ${hook} must be a function`);
        }
      }
      const defaultSize = spec.defaultSize || { w: 1, h: 1 };
      const minSize = spec.minSize || { w: 1, h: 1 };
      if (!SIZE_RE(defaultSize) || !SIZE_RE(minSize)) throw new Error(`registerWidget(${spec.id}): invalid size`);
      const def = { order: 1000, ...spec, defaultSize, minSize, seq: specs.size };
      specs.set(spec.id, def);
      return def;
    }

    function sorted() {
      return [...specs.values()].sort((a, b) => a.order - b.order || a.seq - b.seq);
    }

    /** Mounted contexts of one widget type, in mount order. */
    const instancesOf = (spec) => [...mounted.values()].filter((w) => w.id === spec.id);

    function mount(id, rootEl, { instanceId, config } = {}) {
      const spec = specs.get(id);
      if (!spec) throw new Error(`Today widget "${id}" is not registered`);
      const key = instanceId || id;
      if (mounted.has(key)) return mounted.get(key);
      const root = rootEl || (spec.root ? spec.root(docRef()) : null) || null;
      const abort = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const w = {
        ...baseCtx,
        id,
        instanceId: key,
        config: config || {},
        root,
        timers: timerApi().createTimerScope(`widget:${key}`),
        signal: abort ? abort.signal : undefined,
        _abort: abort,
      };
      mounted.set(key, w);
      if (spec.mount) spec.mount(root, w);
      if (spec.multiple && spec.update && lastData) spec.update(lastData, w);
      return w;
    }

    function unmount(key) {
      const w = mounted.get(key);
      if (!w) return false;
      const spec = specs.get(w.id);
      mounted.delete(key);
      try {
        if (spec.unmount) spec.unmount(w);
      } finally {
        w.timers.dispose();
        if (w._abort) w._abort.abort();
      }
      return true;
    }

    function unregisterWidget(id) {
      for (const w of [...mounted.values()]) {
        if (w.id === id) unmount(w.instanceId || w.id);
      }
      return specs.delete(id);
    }

    /** Re-render every mounted widget that has update(), in `order`. Errors propagate (legacy semantics). */
    function updateAll(data) {
      lastData = data;
      for (const spec of sorted()) {
        if (!spec.update) continue;
        for (const w of instancesOf(spec)) spec.update(data, w);
      }
    }

    function update(key, data) {
      const w = mounted.get(key);
      const spec = w && specs.get(w.id);
      if (spec && spec.update) spec.update(data || lastData, w);
    }

    function lifecycle(hook) {
      for (const spec of sorted()) {
        if (!spec[hook]) continue;
        for (const w of instancesOf(spec)) spec[hook](w);
      }
    }

    const singletons = () => sorted().filter((s) => !s.multiple);

    return {
      registerWidget,
      unregisterWidget,
      mount,
      unmount,
      update,
      updateAll,
      mountAll: () => singletons().forEach((s) => mount(s.id)),
      unmountAll: () => [...mounted.keys()].reverse().forEach((key) => unmount(key)),
      show: () => lifecycle('onShow'),
      hide: () => lifecycle('onHide'),
      setContext(next) {
        baseCtx = next || {};
      },
      isMounted: (key) => mounted.has(key),
      context: (key) => mounted.get(key) || null,
      get: (id) => specs.get(id) || null,
      ids: () => singletons().map((s) => s.id),
      mountedKeys: () => [...mounted.keys()],
      list: () => sorted(),
    };
  }

  const registries = new Map();
  /** Named singleton registry (the app uses getRegistry('today')). */
  function getRegistry(name, opts) {
    if (!registries.has(name)) registries.set(name, createWidgetRegistry(opts));
    return registries.get(name);
  }

  const api = { createWidgetRegistry, getRegistry };

  global.PolyKitTodayWidgets = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
