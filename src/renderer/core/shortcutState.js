// The window's copy of the shortcut bindings. Starts from the registry defaults, then follows the main process.
(function attachPolyKitShortcutState(global) {
  'use strict';

  const inNode = typeof module !== 'undefined' && module.exports;
  const Shortcuts = inNode ? require('../../shared/shortcuts') : global.PolyKitShortcuts;
  const Platform = inNode ? require('../../shared/platform') : global.PolyKitPlatform;

  const platform = Platform.currentPlatform();
  // Recomputed when addons register their shortcuts (src/renderer/core/addons.js).
  let defaults = Shortcuts.resolveBindings({}, platform);
  const defaultGlobals = Shortcuts.resolveGlobalBindings({}, platform, defaults);
  let current = {
    bindings: defaults,
    overrides: {},
    globals: defaultGlobals,
    globalStatus: {},
    globalPaused: false,
  };
  const listeners = new Set();

  function apply(next) {
    if (!next?.bindings) return;
    const overrides = next.overrides || {};
    const globals = next.globals || Shortcuts.resolveGlobalBindings(overrides, platform, next.bindings);
    current = {
      bindings: next.bindings,
      overrides,
      globals,
      globalStatus: next.globalStatus || {},
      globalPaused: Boolean(next.globalPaused),
    };
    listeners.forEach((listener) => listener(current));
  }

  const binding = (id) => current.bindings[id] || '';
  const label = (id) => Shortcuts.format(binding(id), platform) || 'Not set';
  const globalInfo = (id) => current.globals[id] || { enabled: false, custom: false, accelerator: '' };
  const globalBinding = (id) => {
    const info = globalInfo(id);
    return info.enabled ? info.accelerator || '' : '';
  };
  const globalLabel = (id) => {
    const action = Shortcuts.getAction(id);
    const accel = globalBinding(id);
    if (accel) return Shortcuts.format(accel, platform);
    return action?.globalCapable ? 'Off' : 'Not set';
  };
  const isGlobalPaused = () => Boolean(current.globalPaused);

  /**
   * The label for a static token in markup. A token that is some action's default ('Mod+K') shows that action's
   * current keys; anything else (a key that cannot be rebound) is only formatted for the platform.
   */
  function labelForToken(token) {
    const raw = String(token || '');
    // The keys that open the sidebar's pages by their place, shown as one range while none of them was changed.
    if (raw === `Mod+1–${Shortcuts.PAGE_KEY_COUNT}`) {
      const moved = Shortcuts.ACTIONS.some((a) => a.id.startsWith('nav.page') && binding(a.id) !== defaults[a.id]);
      return moved ? 'Custom' : Shortcuts.format(raw, platform);
    }
    // Markup names a built-in action by the keys it had before any addon moved them.
    const wanted = Shortcuts.normalize(raw === 'Mod++' ? 'Mod+=' : raw, platform);
    const action = wanted && Shortcuts.CORE_ACTIONS.find((a) => Shortcuts.builtInDefaultFor(a, platform) === wanted);
    return action ? label(action.id) : Shortcuts.format(raw, platform);
  }

  /** Called after addons register their shortcuts: new defaults, then the main process's bindings again. */
  function refreshRegistry() {
    defaults = Shortcuts.resolveBindings({}, platform);
    const bindings = { ...defaults, ...current.bindings };
    for (const id of Object.keys(bindings)) if (!Shortcuts.getAction(id)) delete bindings[id];
    apply({ ...current, bindings, globals: null });
    if (connected) connected.get().then(apply).catch(() => {});
  }

  let connected = null;
  function connect(api) {
    connected = api || null;
    if (!api) return;
    api.onChanged(apply);
    api.get().then(apply).catch(() => {});
  }

  const api = {
    platform,
    binding,
    label,
    globalInfo,
    globalBinding,
    globalLabel,
    isGlobalPaused,
    labelForToken,
    apply,
    connect,
    refreshRegistry,
    get state() {
      return current;
    },
    get defaults() {
      return defaults;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  global.PolyKitShortcutState = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
