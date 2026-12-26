'use strict';

// Screen colour picker for desktop Kip. The screen under the cursor is captured into memory, shown full screen
// with a magnifier, and the chosen colour goes to the clipboard. The picture is never written to disk or sent
// anywhere, and it is gone when the picker closes. Electron objects are injected.
const path = require('path');
const { pathToFileURL } = require('url');

const HEX = /^#[0-9A-F]{6}$/;
const MAC_SCREEN_SETTINGS = 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture';
const LINUX_CAPTURE = 'Your desktop would not let me read the screen. On Wayland, allow screen sharing when asked, or sign in to an X11 session, then try again.';
// Builds without a signing certificate change identity on every update: the switch stays on but no longer counts.
const MAC_PERMISSION = 'Allow PolyKit under Privacy & Security > Screen Recording, then reopen it. Already on? Remove it with − and add it again.';

function createColorPicker({ BrowserWindow, screen, desktopCapturer, clipboard, rootDir, preloadPath, installNavigationGuards, shell, log, macPanel = null, platform = process.platform }) {
  let win = null;
  let image = null;
  let settle = null;

  const alive = () => Boolean(win) && !win.isDestroyed?.();
  const pageUrl = () => pathToFileURL(path.join(rootDir, 'src', 'renderer', 'colorPicker.html')).href;

  function finish(result) {
    const done = settle;
    settle = null;
    image = null;
    if (alive()) {
      const w = win;
      win = null;
      w.destroy();
    }
    win = null;
    done?.(result);
    return result;
  }

  async function capture(display) {
    const scale = display.scaleFactor || 1;
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: Math.round(display.bounds.width * scale), height: Math.round(display.bounds.height * scale) },
    });
    const source = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
    return source && !source.thumbnail.isEmpty() ? source.thumbnail.toDataURL() : null;
  }

  /** Resolves with { success, hex?, message? } once a colour is picked or the picker is dismissed. */
  async function start() {
    if (settle) return { success: false };
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const failed = { success: false, message: platform === 'darwin' ? MAC_PERMISSION : platform === 'linux' ? LINUX_CAPTURE : 'Windows would not let me read the screen.' };
    try {
      image = await capture(display);
    } catch (err) {
      log?.warn?.('colorPicker', err?.message);
      image = null;
    }
    if (!image) {
      // macOS asks only once: after that, take them to the switch.
      if (platform === 'darwin') Promise.resolve(shell?.openExternal?.(MAC_SCREEN_SETTINGS)).catch((err) => log?.warn?.('colorPicker', err?.message));
      return failed;
    }
    return new Promise((resolve) => {
      settle = resolve;
      win = new BrowserWindow({
        ...display.bounds,
        show: false,
        frame: false,
        resizable: false,
        movable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        enableLargerThanScreen: true,
        hasShadow: false,
        title: 'Pick a colour',
        ...(platform === 'darwin' ? { type: 'panel' } : {}), // a panel may cover another app's full screen
        ...(platform === 'linux' ? { roundedCorners: false } : {}), // it covers the screen, corners included
        webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true },
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      // macOS: open it over the full-screen app being picked from, not on PolyKit's own Space.
      if (platform === 'darwin') win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
      macPanel?.adopt(win);
      installNavigationGuards?.(win, { appIndexUrl: pageUrl(), shell, log });
      win.webContents.on('did-finish-load', () => {
        if (!alive()) return;
        win.webContents.send('colorPicker:image', { image });
        win.setBounds(display.bounds);
        win.show();
        win.focus();
      });
      win.on('blur', () => finish({ success: false }));
      win.on('closed', () => finish({ success: false }));
      win.loadURL(pageUrl());
    });
  }

  async function pick(hex) {
    const value = String(hex || '').toUpperCase();
    if (!HEX.test(value)) return { success: false, message: 'Expected a colour like #1A2B3C' };
    try {
      await clipboard.writeText(value);
    } catch (err) {
      log?.warn?.('colorPicker', err?.message);
      return finish({ success: false, message: `Could not copy ${value} to the clipboard. Try again.` });
    }
    finish({ success: true, hex: value, message: `Copied ${value} to the clipboard.` });
    return { success: true };
  }

  const cancel = () => {
    finish({ success: false });
    return { success: true };
  };

  return { start, pick, cancel, destroy: cancel, isPickerSender: (sender) => alive() && win.webContents === sender };
}

module.exports = { createColorPicker, MAC_PERMISSION };
