'use strict';

// Owns the user's shortcut overrides (config.json `userShortcuts`) and pushes every change to the global keys, the
// macOS menu and the windows, so nothing needs a restart.
const shortcuts = require('../shared/shortcuts');

function createShortcutService({ store, manager, platform = process.platform, onChange = () => {}, onRecording = () => {} }) {
  const overrides = () => shortcuts.sanitizeOverrides(store.loadConfig().userShortcuts, platform);
  const bindings = () => shortcuts.resolveBindings(overrides(), platform);
  const globals = (ov = overrides(), b = shortcuts.resolveBindings(ov, platform)) => shortcuts.resolveGlobalBindings(ov, platform, b);

  function state() {
    const current = overrides();
    const resolved = shortcuts.resolveBindings(current, platform);
    return {
      platform,
      overrides: current,
      bindings: resolved,
      globals: shortcuts.resolveGlobalBindings(current, platform, resolved),
      globalStatus: manager.status(),
      globalPaused: Boolean(manager.isPaused?.()),
    };
  }

  function applyNow() {
    const current = overrides();
    const resolved = shortcuts.resolveBindings(current, platform);
    manager.apply(resolved, shortcuts.resolveGlobalBindings(current, platform, resolved));
  }

  function commit(next) {
    store.saveConfig({ userShortcuts: next });
    applyNow();
    const updated = state();
    onChange(updated);
    return { success: true, ...updated };
  }

  function clearConflict(next, conflict) {
    if (conflict.target === 'global') {
      delete next[shortcuts.globalKey(conflict.id)];
      return;
    }
    next[conflict.id] = '';
    const gKey = shortcuts.globalKey(conflict.id);
    if (next[gKey] === true) delete next[gKey];
  }

  function conflictReply(other) {
    const label = other.target === 'global' ? `${other.label} (Global)` : other.label;
    return {
      success: false,
      message: `Already used by ${label}.`,
      conflict: { id: other.id, label: other.label, target: other.target },
    };
  }

  // Binds `accelerator` to `id`. Another action already using it is reported, or unbound when `replace` is set.
  function assign(id, accelerator, replace, { resetGlobal = false } = {}) {
    const action = shortcuts.getAction(id);
    const current = overrides();
    const currentBindings = shortcuts.resolveBindings(current, platform);
    const currentGlobals = shortcuts.resolveGlobalBindings(current, platform, currentBindings);
    const next = { ...current };
    delete next[id];
    const gKey = shortcuts.globalKey(id);
    if (resetGlobal) delete next[gKey];
    const fallback = shortcuts.resolveBindings({}, platform)[id];
    const other = shortcuts.findConflict(currentBindings, id, accelerator, platform, currentGlobals);
    if (other) {
      if (!replace) return conflictReply(other);
      clearConflict(next, other);
    }
    if (accelerator !== fallback) next[action.id] = accelerator;
    if (action.globalCapable && !resetGlobal) {
      if (accelerator === '' && next[gKey] === true) delete next[gKey];
      else if (typeof next[gKey] === 'string' && next[gKey] === accelerator) next[gKey] = true;
    }
    return commit(next);
  }

  function setGlobal({ id, enabled, accelerator, replace = false } = {}) {
    const action = shortcuts.getAction(id);
    if (!action) return { success: false, message: 'Unknown shortcut.' };
    if (!action.globalCapable) return { success: false, message: 'This shortcut does not have a separate global option.' };
    if (enabled !== undefined && typeof enabled !== 'boolean') return { success: false, message: 'enabled must be a boolean.' };
    if (accelerator !== undefined && accelerator !== null && typeof accelerator !== 'string') {
      return { success: false, message: 'accelerator must be a string.' };
    }

    const current = overrides();
    const currentBindings = shortcuts.resolveBindings(current, platform);
    const currentGlobals = shortcuts.resolveGlobalBindings(current, platform, currentBindings);
    const next = { ...current };
    const gKey = shortcuts.globalKey(id);

    if (enabled === false) {
      delete next[gKey];
      return commit(next);
    }

    // Enabling without a custom accelerator (or passing '' / null) follows the in-app shortcut.
    if (accelerator === undefined || accelerator === null || accelerator === '') {
      next[gKey] = true;
      return commit(next);
    }

    const check = shortcuts.validate(accelerator, platform);
    if (!check.ok) return { success: false, message: check.reason };

    if (check.accelerator === currentBindings[id]) {
      next[gKey] = true;
      return commit(next);
    }

    const other = shortcuts.findConflict(currentBindings, id, check.accelerator, platform, currentGlobals);
    if (other) {
      if (!replace) return conflictReply(other);
      clearConflict(next, other);
    }
    next[gKey] = check.accelerator;
    return commit(next);
  }

  /** Whether the same keys work on Mac, Windows and Linux alike. */
  const everywhere = (id, keys) => typeof keys !== 'string' || !keys || ['darwin', 'win32', 'linux'].every((system) => {
    const check = shortcuts.validate(keys, system, shortcuts.getAction(shortcuts.baseActionId(id)));
    return check.ok && check.accelerator === keys;
  });

  /** The person's own keys: id -> { keys, everywhere }. `keys` is '' for none, true for a global one that follows. */
  const saved = () => Object.fromEntries(Object.entries(overrides()).map(([id, keys]) => [id, { keys, everywhere: everywhere(id, keys) }]));

  /**
   * Keys chosen elsewhere: id -> keys, or null to go back to the usual ones. Keys that cannot work here are left out.
   * Another shortcut of the person's with the same keys gives them up, as when they press Replace.
   */
  function bring(changes) {
    const next = overrides();
    for (const [id, keys] of Object.entries(changes)) {
      if (keys === null) delete next[id];
      else if (keys === true || keys === '') next[id] = keys;
      else {
        const check = shortcuts.validate(keys, platform, shortcuts.getAction(shortcuts.baseActionId(id)));
        if (check.ok) next[id] = check.accelerator;
      }
    }
    for (const [id, keys] of Object.entries(changes)) {
      if (typeof keys !== 'string' || !keys || !next[id] || !shortcuts.getAction(id)) continue;
      for (const [other, theirs] of Object.entries(next)) {
        if (theirs !== next[id] || Object.hasOwn(changes, other) || shortcuts.baseActionId(other) === id) continue;
        if (!shortcuts.findConflict({ [other]: theirs }, id, next[id], platform)) continue;
        next[other] = '';
      }
    }
    return commit(next);
  }

  return {
    state,
    saved,
    bring,
    bindings,
    globals,
    start: () => applyNow(),
    set({ id, accelerator, replace = false } = {}) {
      if (!shortcuts.getAction(id)) return { success: false, message: 'Unknown shortcut.' };
      if (typeof accelerator !== 'string') return { success: false, message: 'accelerator must be a string.' };
      if (accelerator === '') return assign(id, '', false);
      const check = shortcuts.validate(accelerator, platform, shortcuts.getAction(id));
      if (!check.ok) return { success: false, message: check.reason };
      return assign(id, check.accelerator, replace === true);
    },
    setGlobal,
    setGlobalPaused(on) {
      manager.setPaused?.(Boolean(on));
      const updated = state();
      onChange(updated);
      return { success: true, ...updated };
    },
    reset({ id, replace = false } = {}) {
      if (id === undefined || id === null) return commit({});
      if (!shortcuts.getAction(id)) return { success: false, message: 'Unknown shortcut.' };
      return assign(id, shortcuts.resolveBindings({}, platform)[id], replace === true, { resetGlobal: true });
    },
    setRecording(on) {
      if (on) manager.suspend();
      else manager.resume();
      onRecording(Boolean(on));
      return { success: true };
    },
    dispose: () => manager.dispose(),
  };
}

module.exports = { createShortcutService };
