'use strict';

// Shortcuts that work from any app. Electron's globalShortcut is injected; only keys registered here are ever
// unregistered. A test run never takes a key away from the developer's desktop.
const shortcuts = require('../shared/shortcuts');

function isWaylandSession(platform, env) {
  if (platform !== 'linux') return false;
  const session = String(env?.XDG_SESSION_TYPE || '').toLowerCase();
  return session === 'wayland' || Boolean(env?.WAYLAND_DISPLAY);
}

function createGlobalShortcutManager({ globalShortcut, run, platform = process.platform, env = process.env, log } = {}) {
  const held = new Set();
  let status = {};
  let bindings = {};
  let globals = null;
  let suspended = false;
  let paused = false;
  const disabled = !globalShortcut || env.POLYKIT_E2E === '1' || env.POLYKIT_SMOKE_MODE === '1';
  const wayland = isWaylandSession(platform, env);

  function release() {
    for (const accelerator of held) globalShortcut.unregister(accelerator);
    held.clear();
  }

  function register(id, accelerator) {
    try {
      if (globalShortcut.register(accelerator, () => run(id))) {
        held.add(accelerator);
        return 'ok';
      }
    } catch (err) {
      log?.warn?.('shortcuts', accelerator, err?.message);
    }
    if (wayland) {
      log?.warn?.('shortcuts', `${accelerator} could not be registered in this Wayland session`);
      return 'wayland';
    }
    log?.warn?.('shortcuts', `${accelerator} is held by another app or the system`);
    return 'taken';
  }

  function resolveEffectiveGlobals(nextBindings, nextGlobals) {
    if (nextGlobals && typeof nextGlobals === 'object') return nextGlobals;
    const out = {};
    for (const action of shortcuts.ACTIONS) {
      if (action.scope !== 'global') continue;
      const accel = nextBindings?.[action.id] || '';
      out[action.id] = { enabled: Boolean(accel), custom: false, accelerator: accel };
    }
    return out;
  }

  /** Rebinds every active global action; returns actionId → 'ok' | 'taken' | 'wayland' | 'unbound' | 'disabled' | 'paused'. */
  function apply(nextBindings, nextGlobals = null) {
    bindings = nextBindings || {};
    globals = resolveEffectiveGlobals(bindings, nextGlobals);
    if (suspended) return status;
    release();
    status = {};
    for (const action of shortcuts.ACTIONS) {
      if (action.scope !== 'global' && !action.globalCapable) continue;
      const entry = globals[action.id];
      const accelerator = entry?.enabled ? shortcuts.toElectron(entry.accelerator, platform) : '';
      if (!accelerator) status[action.id] = 'unbound';
      else if (paused) status[action.id] = 'paused';
      else if (disabled) status[action.id] = 'disabled';
      else status[action.id] = register(action.id, accelerator);
    }
    return status;
  }

  return {
    apply,
    status: () => ({ ...status }),
    isPaused: () => paused,
    setPaused(on) {
      const next = Boolean(on);
      if (next === paused) return status;
      paused = next;
      if (paused) release();
      return apply(bindings, globals);
    },
    // While Settings records a combination, every key has to reach the window.
    suspend() {
      suspended = true;
      release();
    },
    resume() {
      if (!suspended) return;
      suspended = false;
      apply(bindings, globals);
    },
    dispose: release,
  };
}

module.exports = { createGlobalShortcutManager, isWaylandSession };
