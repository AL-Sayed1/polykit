// Feature registry + app context (UMD).
//
// A feature file (src/renderer/features/<name>.js) registers a factory:
//   PolyKitFeatures.define('<name>', function create<Name>Feature(ctx) { …moved code…; return { publicFns } });
// app.js calls `FEAT.<name> = PolyKitFeatures.create('<name>', ctx)` at the section's ORIGINAL
// position, so the moved top-level statements (listener wiring) run in the original order.
// app.js keeps hoisted forwarding stubs for every exported function, so existing call sites need
// zero edits. The feature reaches back into app.js through `ctx.api.<name>` (late-bound: functions
// plus live getter/setter bindings for app.js variables, installed in app.js's api-bindings block).
(function attachPolyKitFeatures(global) {
  'use strict';

  const factories = Object.create(null);

  function define(name, factory) {
    if (typeof factory !== 'function') throw new Error(`PolyKitFeatures.define(${name}): factory must be a function`);
    factories[name] = factory;
    return factory;
  }

  function create(name, ctx) {
    const factory = factories[name];
    if (!factory) throw new Error(`PolyKitFeatures: feature "${name}" is not loaded (check index.html script order)`);
    const instance = factory(ctx) || {};
    if (ctx && ctx.features) ctx.features[name] = instance;
    return instance;
  }

  function createAppContext({ polykit, state, $, esc, toast, views, timers, prefs } = {}) {
    return {
      polykit,
      state,
      $,
      esc,
      toast,
      views: views || null,
      timers: timers || global.PolyKitTimers || null,
      prefs: prefs || global.PolyKitPrefs || null,
      api: {},
      features: {},
    };
  }

  const api = {
    define,
    create,
    createAppContext,
    has: (name) => Boolean(factories[name]),
    names: () => Object.keys(factories),
  };

  global.PolyKitFeatures = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
