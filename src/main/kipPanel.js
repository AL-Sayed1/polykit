'use strict';

// Desktop Kip's panel: a small floating window for Spotlight, a quick task or note, the Pomodoro setup and the
// capture prompt, so none of them brings the main window forward. It holds no data and no logic of its own:
// every request goes to the main window's renderer, which answers with the same code the app uses.
// Electron objects are injected; this module never requires 'electron'.
const path = require('path');
const { pathToFileURL } = require('url');
const Geometry = require('./kipGeometry');
const Reminders = require('../shared/kipReminders');

const MODES = {
  // Spotlight's box is 640 wide as in the app, with transparent padding around it for its drop shadow and filter menu.
  spotlight: { width: 780, height: 600 },
  task: { width: 780, height: 600 },
  note: { width: 780, height: 600 },
  pomodoro: { width: 340, height: 400 },
  capture: { width: 400, height: 400 },
};
const SPOTLIGHT_TOP_PAD = 44;
const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_QUERY_CHARS = 2100;
const REQUEST_TIMEOUT_MS = 10000;
const MIN_HEIGHT = 90;
const SEARCH_MODES = ['spotlight', 'task', 'note'];

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
const int = (value) => (Number.isInteger(value) && value >= 0 && value < 1000000 ? value : null);
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : undefined);

/** What was dropped on Kip, checked, or null when it is not text, a web link or a picture of a sensible size. */
function cleanCapture(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.kind === 'image') {
    const { mime, bytes } = raw;
    if (!IMAGE_MIMES.includes(mime) || !(bytes instanceof Uint8Array) || !bytes.length || bytes.length > MAX_IMAGE_BYTES) return null;
    return { kind: 'image', mime, bytes, name: Reminders.cleanText(raw.name).slice(0, 120) };
  }
  const found = Reminders.safeDropText(raw.text);
  return found ? { kind: found.kind, text: found.text } : null;
}

/** The payload a panel request may carry to the main window, or null when it is not acceptable. */
function requestPayload(kind, p = {}) {
  if (kind === 'context' || kind === 'filters') return {};
  if (kind === 'query') return { text: text(p.text, MAX_QUERY_CHARS) };
  if (kind === 'more') return int(p.seq) === null ? null : { seq: p.seq };
  if (kind === 'run' || kind === 'edit') {
    const seq = int(p.seq);
    const index = int(p.index);
    return seq === null || index === null ? null : { seq, index };
  }
  if (kind === 'startPomodoro') {
    return {
      label: Reminders.cleanText(p.label).slice(0, 120),
      focus_minutes: num(p.focus_minutes),
      short_break_minutes: num(p.short_break_minutes),
      long_break_minutes: num(p.long_break_minutes),
      cycles_before_long_break: num(p.cycles_before_long_break),
    };
  }
  if (kind === 'pomodoroControl') return ['pause', 'resume', 'reset', 'skip'].includes(p.op) ? { op: p.op } : null;
  if (kind === 'capture') return ['note', 'task'].includes(p.target) ? { target: p.target, caption: text(p.caption, 2000).trim() } : null;
  return null;
}

function createKipPanel({
  BrowserWindow,
  screen,
  getMainWindow,
  focusMainWindow,
  getKip, // () => { body, size } of desktop Kip
  onMode, // (mode | null) => void
  getTheme,
  rootDir,
  preloadPath,
  installNavigationGuards,
  shell,
  log,
  macPanel = null, // macPanel.js
  platform = process.platform,
} = {}) {
  let win = null;
  let mode = null;
  let dropped = null; // the capture waiting for an answer
  let height = 0;
  let leaving = false; // Spotlight has run; only its toast is left on screen
  let requestSeq = 0;
  const pending = new Map();

  const pageUrl = () => pathToFileURL(path.join(rootDir, 'src', 'renderer', 'kipPanel.html')).href;
  const alive = () => Boolean(win) && !win.isDestroyed?.();
  const fail = (message) => ({ success: false, message });

  function mainContents() {
    const main = getMainWindow?.();
    return main && !main.isDestroyed?.() ? main.webContents : null;
  }

  function place() {
    if (!alive()) return;
    // The same interface zoom as the app, so everything is the size the user is used to.
    const zoom = mainContents()?.getZoomFactor?.() || 1;
    win.webContents.setZoomFactor?.(zoom);
    const want = { width: Math.round(MODES[mode].width * zoom), height: Math.round((height || MODES[mode].height) * zoom) };
    const kip = getKip?.() || {};
    const search = SEARCH_MODES.includes(mode);
    const cursor = screen.getCursorScreenPoint?.();
    const kipCentre = kip.body
      ? { x: kip.body.x + Math.round(kip.body.width / 2), y: kip.body.y + Math.round(kip.body.height / 2) }
      : null;
    // Global Spotlight follows the active cursor display (which is also Kip's display when opened from his petals).
    const centre = search ? (cursor || kipCentre) : (kipCentre || cursor);
    const wa = ((centre && screen.getDisplayNearestPoint?.(centre)) || screen.getPrimaryDisplay()).workArea;
    // Spotlight floats centered near the top line (clamp(72px, 14vh, 130px)) with no dimmed screen backdrop.
    if (search) {
      const width = Math.min(want.width, wa.width);
      const h = Math.min(want.height, wa.height);
      const topLine = Math.round(Math.max(72, Math.min(130, wa.height * 0.14)));
      const x = Math.round(wa.x + (wa.width - width) / 2);
      const y = Math.max(wa.y, Math.min(wa.y + wa.height - h, wa.y + topLine - Math.round(SPOTLIGHT_TOP_PAD * zoom)));
      win.setBounds({ x, y, width, height: h });
      return;
    }
    if (!kip.body) {
      const width = Math.min(want.width, wa.width);
      const h = Math.min(want.height, wa.height);
      win.setBounds({ x: Math.round(wa.x + (wa.width - width) / 2), y: Math.round(wa.y + (wa.height - h) / 2), width, height: h });
      return;
    }
    win.setBounds(Geometry.panelBounds(kip.body, kip.size, wa, want));
  }

  const describe = () => ({
    success: true,
    mode,
    theme: getTheme?.() === 'light' ? 'light' : 'dark',
    capture: mode === 'capture' && dropped
      ? {
          kind: dropped.kind,
          text: dropped.text || '',
          name: dropped.name || '',
          preview: dropped.kind === 'image' ? `data:${dropped.mime};base64,${Buffer.from(dropped.bytes).toString('base64')}` : '',
        }
      : null,
  });

  function close() {
    for (const { resolve, timer } of pending.values()) {
      clearTimeout(timer);
      resolve(fail('The panel was closed'));
    }
    pending.clear();
    const w = win;
    const was = mode;
    win = null;
    mode = null;
    dropped = null;
    height = 0;
    leaving = false;
    if (w && !w.isDestroyed?.()) w.destroy();
    if (was) onMode?.(null);
    return { success: true };
  }

  function createWindow() {
    win = new BrowserWindow({
      ...MODES[mode],
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      title: 'Kip panel',
      // On macOS a panel takes the keyboard without bringing the app (and its main window) forward.
      ...(platform === 'darwin' ? { type: 'panel' } : {}),
      ...(platform === 'linux' ? { roundedCorners: false } : {}), // the page draws its own corners and shadow
      webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    if (platform === 'darwin') win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    macPanel?.adopt(win, { stationary: true });
    installNavigationGuards?.(win, { appIndexUrl: pageUrl(), shell, log });
    win.webContents.setWebRTCIPHandlingPolicy?.('disable_non_proxied_udp');
    win.removeMenu?.();
    const own = win;
    win.webContents.on('did-finish-load', () => {
      if (own !== win || !alive()) return;
      place();
      win.show();
      win.focus();
    });
    // Clicking elsewhere puts it away, except a capture, which waits for an answer.
    win.on('blur', () => {
      if (own === win && mode !== 'capture' && !leaving) close();
    });
    win.on('closed', () => {
      if (own === win) {
        win = null;
        close();
      }
    });
    win.loadURL(pageUrl());
  }

  function open(next, data = null) {
    if (!MODES[next]) return fail(`Unknown panel. Expected one of: ${Object.keys(MODES).join(', ')}`);
    if (next === 'capture' && !data) return fail('Nothing to capture');
    // A waiting capture is never thrown away by opening something else.
    if (alive() && mode === 'capture' && next !== 'capture') {
      win.show();
      win.focus();
      return fail('Finish or dismiss the capture first');
    }
    mode = next;
    dropped = data;
    height = 0;
    leaving = false;
    if (alive()) {
      win.setIgnoreMouseEvents?.(false);
      place();
      win.webContents.send('kipPanel:init', describe());
      win.show();
      win.focus();
    } else createWindow();
    onMode?.(mode);
    return { success: true };
  }

  function resize(next) {
    const h = Math.round(Number(next));
    if (!alive() || !Number.isFinite(h)) return { success: false };
    if (SEARCH_MODES.includes(mode)) return { success: false }; // a fixed size: the box moves inside it
    height = Math.max(MIN_HEIGHT, Math.min(h, 640));
    place();
    return { success: true };
  }

  /** Asks the main window's renderer and resolves with its answer. */
  function ask(kind, payload) {
    const contents = mainContents();
    if (!contents) return Promise.resolve(fail('PolyKit is not running'));
    requestSeq += 1;
    const id = requestSeq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve(fail('PolyKit did not answer'));
      }, REQUEST_TIMEOUT_MS);
      timer.unref?.();
      pending.set(id, { resolve, timer });
      contents.send('kipPet:request', { id, kind, payload });
    });
  }

  function reply(id, result) {
    const waiting = pending.get(id);
    if (!waiting) return { success: false };
    pending.delete(id);
    clearTimeout(waiting.timer);
    waiting.resolve(result && typeof result === 'object' ? result : fail('No answer'));
    return { success: true };
  }

  async function request(kind, raw) {
    const payload = requestPayload(kind, raw || {});
    if (!payload) return fail('Invalid panel request');
    if (kind === 'capture') {
      if (mode !== 'capture' || !dropped) return fail('Nothing to capture');
      Object.assign(payload, dropped);
    }
    const res = await ask(kind, payload);
    if (kind === 'run' && SEARCH_MODES.includes(mode) && alive() && !res.front && !res.stays && !res.stale) {
      // As in the app, the sheet is gone and the toast lingers: it must not hold the mouse or the keyboard.
      leaving = true;
      win.setIgnoreMouseEvents?.(true);
      win.blur?.();
    }
    if (res.success && res.front) {
      focusMainWindow?.(res.place);
      close();
    }
    return res;
  }

  return {
    open, close, resize, request, reply, describe,
    getMode: () => mode,
    getWindow: () => (alive() ? win : null),
    isPanelSender: (sender) => alive() && win.webContents === sender,
  };
}

module.exports = { createKipPanel, cleanCapture, requestPayload, MODES };
