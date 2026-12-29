'use strict';

// Closing the window keeps PolyKit running: Windows hides it to the system tray, macOS keeps its Dock icon, which opens
// it again. Quitting ends PolyKit on Windows and Linux; on a Mac, ⌘Q leaves it in the background (background.js).
// Electron objects are injected.
const fs = require('fs');
const path = require('path');
const { createTopbarActions, buildTopbarMenuTemplate } = require('./topbar');

function shouldMinimizeToTrayOnClose(cfg, platform = process.platform) {
  return (platform === 'win32' || platform === 'darwin') && cfg?.close_to_tray !== false;
}

/**
 * Whether PolyKit ends when its last window is gone. With background running on, closing only hides the window; only
 * macOS then keeps an app that has no window left.
 */
function endsWithLastWindow(cfg, platform = process.platform) {
  return platform !== 'darwin' || !shouldMinimizeToTrayOnClose(cfg, platform);
}

function createTray({
  app,
  Tray,
  Menu,
  nativeImage,
  rootDir,
  focusMainWindow,
  handleTopbarAction,
  markQuitting,
  isKipOut = () => false,
  isGlobalShortcutsPaused = () => false,
  getBindings,
  getAddonMenuItems,
}) {
  let windowsTray = null;
  const actions = createTopbarActions({
    app,
    onAction: (action, payload) => (action === 'quit' ? markQuitting() : handleTopbarAction(action, payload)),
    getBindings,
    isKipOut,
    isGlobalShortcutsPaused,
    getAddonMenuItems,
  });

  // The same menu as the macOS menu bar item (topbar.js); only macOS is sent the next class and counts.
  function buildWindowsTrayMenu() {
    if (!Menu || typeof Menu.buildFromTemplate !== 'function') return null;
    return Menu.buildFromTemplate(buildTopbarMenuTemplate(null, actions));
  }

  function refreshWindowsTray() {
    if (!windowsTray) return;
    const menu = buildWindowsTrayMenu();
    if (menu) windowsTray.setContextMenu?.(menu);
  }

  function destroyWindowsTray() {
    if (windowsTray && typeof windowsTray.destroy === 'function') {
      try {
        windowsTray.destroy();
      } catch {
        // ignore tray destroy errors
      }
    }
    windowsTray = null;
  }

  function ensureWindowsTray() {
    if (process.platform !== 'win32' || process.env.POLYKIT_SMOKE_MODE === '1') return null;
    if (windowsTray || !Tray) return windowsTray;
    try {
      const icoPath = path.join(rootDir, 'assets', 'icon.ico');
      const pngPath = path.join(rootDir, 'assets', 'icon.png');
      const chosen = fs.existsSync(icoPath) ? icoPath : pngPath;
      const icon = nativeImage && typeof nativeImage.createFromPath === 'function' ? nativeImage.createFromPath(chosen) : null;
      if (!icon) return null;
      windowsTray = new Tray(icon);
      windowsTray.setToolTip?.('PolyKit — Running in background');
      windowsTray.on?.('click', () => focusMainWindow());
      windowsTray.on?.('double-click', () => focusMainWindow());
      refreshWindowsTray();
    } catch {
      windowsTray = null;
    }
    return windowsTray;
  }

  return { ensureWindowsTray, refreshWindowsTray, destroyWindowsTray };
}

module.exports = { createTray, shouldMinimizeToTrayOnClose, endsWithLastWindow };
