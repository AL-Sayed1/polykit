// Shared OS detection + shortcut/label formatting (UMD). UI text is OS-aware, never hedged
// ("Ctrl/Cmd"). The renderer passes `window.polykit.platform` (from preload); Node callers pass process.platform.
(function attachPolyKitPlatform(global) {
  'use strict';

  function currentPlatform() {
    if (global && global.polykit && typeof global.polykit.platform === 'string') return global.polykit.platform;
    if (typeof process !== 'undefined' && process && process.platform) return process.platform;
    return 'win32';
  }

  function isMac(platform = currentPlatform()) {
    return platform === 'darwin';
  }

  const MAC_GLYPHS = { Mod: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Enter: '↩', Backspace: '⌫', Tab: '⇥', Escape: '⎋' };
  const MAC_ORDER = ['Ctrl', 'Alt', 'Shift', 'Mod'];

  // Formats an accelerator such as 'Mod+Shift+Z' for one platform: 'Ctrl+Shift+Z' on Windows, '⇧⌘Z' on macOS.
  function formatShortcut(accel, platform = currentPlatform()) {
    const parts = String(accel || '').split('+').filter(Boolean);
    if (!isMac(platform)) {
      return parts.map((p) => (p === 'Mod' ? 'Ctrl' : p)).join('+');
    }
    const mods = parts.filter((p) => MAC_ORDER.includes(p)).sort((a, b) => MAC_ORDER.indexOf(a) - MAC_ORDER.indexOf(b));
    const keys = parts.filter((p) => !MAC_ORDER.includes(p));
    return mods.map((m) => MAC_GLYPHS[m]).join('') + keys.map((k) => MAC_GLYPHS[k] || k).join('');
  }

  // True when the platform's primary modifier is held on a keyboard event (⌘ on macOS, Ctrl elsewhere).
  function isModKey(ev, platform = currentPlatform()) {
    return isMac(platform) ? Boolean(ev.metaKey) : Boolean(ev.ctrlKey);
  }

  function fileManagerName(platform = currentPlatform()) {
    if (platform === 'darwin') return 'Finder';
    if (platform === 'linux') return 'Files';
    return 'File Explorer';
  }

  function revealInFolderLabel(platform = currentPlatform()) {
    if (platform === 'darwin') return 'Reveal in Finder';
    if (platform === 'linux') return 'Show in Files';
    return 'Show in File Explorer';
  }

  function deleteKeyName(platform = currentPlatform()) {
    return isMac(platform) ? 'Delete' : 'Backspace';
  }

  const api = { currentPlatform, isMac, formatShortcut, isModKey, fileManagerName, revealInFolderLabel, deleteKeyName };
  global.PolyKitPlatform = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
