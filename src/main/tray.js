'use strict';

// Background keep-alive on close (Windows tray; macOS hides the window, Dock reopens it). Moved verbatim from main.js (R3); Electron objects are injected.
const fs = require('fs');
const path = require('path');

function shouldMinimizeToTrayOnClose(cfg, platform = process.platform) {
  return (platform === 'win32' || platform === 'darwin') && cfg?.close_to_tray !== false;
}

/**
 * macOS: whether quitting should leave PolyKit running. It needs the menu bar item, whose Quit is then the way to
 * end it.
 */
function quitKeepsRunning(cfg, platform = process.platform, env = process.env) {
  if (env.POLYKIT_SMOKE_MODE === '1' || env.POLYKIT_E2E === '1') return false;
  return platform === 'darwin' && cfg?.topbar?.enabled !== false && shouldMinimizeToTrayOnClose(cfg, platform);
}

/** Instead of quitting: close the windows and leave the Dock, keep running. */
function quitToMenuBar({ app, win, kipPanel }) {
  kipPanel?.close();
  const open = win && !win.isDestroyed?.();
  const fullScreen = open && Boolean(win.isFullScreen?.());
  if (open) win.close(); // the close handler hides it, as the red button does
  const leaveDock = () => app.dock?.hide?.();
  // Leaving the Dock in the middle of a full-screen exit strands the window.
  if (fullScreen) win.once('leave-full-screen', leaveDock);
  else leaveDock();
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
}) {
  let windowsTray = null;

  function buildWindowsTrayMenu() {
    if (!Menu || typeof Menu.buildFromTemplate !== 'function') return null;
    return Menu.buildFromTemplate([
      { label: 'Open PolyKit', click: () => focusMainWindow() },
      { type: 'separator' },
      { label: 'Today / Schedule', click: () => handleTopbarAction('navigate', 'dashboard') },
      { label: 'Pomodoro Timer', click: () => handleTopbarAction('openPomodoro') },
      { label: 'Settings', click: () => handleTopbarAction('navigate', 'settings') },
      { label: isKipOut() ? 'Dock Kip' : 'Pop out Kip', click: () => handleTopbarAction('toggleKip') },
      { type: 'separator' },
      {
        label: 'Pause Global Shortcuts',
        type: 'checkbox',
        checked: Boolean(isGlobalShortcutsPaused()),
        click: () => handleTopbarAction('toggleGlobalShortcutsPaused'),
      },
      { label: 'Refresh Portals', click: () => handleTopbarAction('refreshPortals') },
      { type: 'separator' },
      {
        label: 'Quit PolyKit',
        click: () => {
          markQuitting();
          if (app && typeof app.quit === 'function') app.quit();
        },
      },
    ]);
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

module.exports = { createTray, shouldMinimizeToTrayOnClose, quitKeepsRunning, quitToMenuBar };
