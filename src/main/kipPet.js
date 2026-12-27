'use strict';

// Desktop Kip: a frameless, transparent, always-on-top window that lives outside the main window.
// Electron objects (BrowserWindow, screen) are injected; this module never requires 'electron'.
// Where he can be is in kipGeometry.js, how he moves in kipMotion.js and kipPhysics.js.
const path = require('path');
const { pathToFileURL } = require('url');
const Geometry = require('./kipGeometry');
const { createKipMotion } = require('./kipMotion');
const Reminders = require('../shared/kipReminders');

// These open the desktop panel (kipPanel.js) and leave the main window where it is.
const PANEL_ACTIONS = { quickTask: 'task', quickNote: 'note', spotlight: 'spotlight', pomodoroSetup: 'pomodoro' };
const ACTIONS = ['quickTask', 'quickNote', 'togglePomodoro', 'pomodoroSetup', 'timer', 'pickColor', 'spotlight', 'studyHub', 'dockBack', 'bubble', 'dismiss', 'said', 'touch'];
// What a button in his bubble can do (kipVoice.js kipDo). The quiet ones leave the main window where it is.
const BUBBLE_KINDS = ['focus', 'pause', 'break', 'review', 'tasks', 'due', 'timetable', 'course', 'wardrobe', 'study', 'today'];
const QUIET_KINDS = ['focus', 'pause', 'break'];
const BUBBLE_LABELS = { tasks: 'Open tasks', study: 'Open Study Hub', today: 'Open Today' };
const BUBBLE_SHAPES = ['say', 'shout', 'think', 'heads'];
// Things done to him that the main window answers or keeps: kipPet/page.js to kipPetBridge.js.
const TOUCHES = ['pet', 'antenna', 'tassel', 'glass', 'art', 'pongYou', 'pongMe', 'pongWin', 'corner', 'feed', 'landed'];
const MAX_SNAPSHOT_CHARS = 32 * 1024;
const MAX_SPEECH_CHARS = 240;
const MAX_TITLE_CHARS = 40;
const MAX_BUTTONS = 3;
const MAX_REGIONS = 24;
// Focus taken from a global key can blur at once; that is not the user clicking away.
const BLUR_GRACE_MS = 400;
const POLL_MS = 90;
const NOTICE_MS = 20000; // backstop: a tucked Kip never leans out longer than this for one line
const LOOK_RADIUS = 420;
// macOS skips click-through windows when a drag starts over them, so he stops ignoring the mouse a little early.
const DRAG_REACH = 48;
// macOS never offers a drag to a window above the dragging level (500), which 'screen-saver' (1000) is. 'pop-up-menu'
// (101) is under it and still over ordinary windows, the Dock and the menu bar.
const onTopLevel = (platform) => (platform === 'darwin' ? 'pop-up-menu' : 'screen-saver');

/*
 * Windows: a window switched back to non-focusable after it has had focus loses every later mouse press once
 * another of our windows (the colour picker, the panel) has been over it: only the release arrives, so Kip can
 * neither be clicked nor dragged. Electron's setFocusable() also deactivates the window there. So on Windows he is
 * focusable for life and setFocusable() is never called; showInactive() keeps him from taking focus by himself.
 * macOS: `type: 'panel'` alone still activates the app on a click; macPanel.js is what stops that.
 */
const isAction = (id) => typeof id === 'string' && ACTIONS.includes(id);
const stripDashes = (text) => String(text == null ? '' : text).replace(/\s*[\u2013\u2014]\s*/g, ', ');
const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const inRect = (pt, r) => pt.x >= r.x && pt.x < r.x + r.width && pt.y >= r.y && pt.y < r.y + r.height;

const cleanAct = (act) => (act && BUBBLE_KINDS.includes(act.kind) ? { kind: act.kind } : null);

/** [label, action] pairs; 'ok' and 'timer' are handled by his own page. */
function cleanButtons(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((b) => Array.isArray(b) && typeof b[0] === 'string' && b[0].trim() && [...BUBBLE_KINDS, 'ok', 'timer'].includes(b[1]))
    .slice(0, MAX_BUTTONS)
    .map(([label, id]) => [stripDashes(label).trim().slice(0, 24), id]);
}

const cleanName = (value) => (typeof value === 'string' && /^[a-z_]{1,24}$/i.test(value) ? value : '');

/** What he says, as his page needs it, or null when there are no words. */
function cleanSpeech(line) {
  const text = stripDashes(line.text).trim().slice(0, MAX_SPEECH_CHARS);
  if (!text) return null;
  return {
    id: String(line.id || '').slice(0, 64),
    text,
    title: stripDashes(line.title).trim().slice(0, MAX_TITLE_CHARS),
    kind: BUBBLE_SHAPES.includes(line.kind) ? line.kind : 'say',
    tone: cleanName(line.tone),
    face: cleanName(line.face),
    channel: cleanName(line.channel),
    buttons: cleanButtons(line.buttons),
    urgent: line.urgent === true,
    party: line.party === true,
    stay: line.stay === true,
    quiet: line.quiet === true,
  };
}

/** Something done to him: { what, id (a screen colour) or art (his drawing, one bit a pixel) }. */
function cleanTouch(payload) {
  if (!payload || !TOUCHES.includes(payload.what)) return null;
  const { what } = payload;
  if (what === 'glass') return cleanName(payload.id) ? { what, id: payload.id } : null;
  if (what === 'art') return typeof payload.art === 'string' && /^[A-Za-z0-9+/=]{0,600}$/.test(payload.art) ? { what, art: payload.art } : null;
  return { what };
}

/** The payload an action may carry, or null when it is not acceptable. */
function actionPayload(id, payload) {
  if (id === 'timer') {
    const minutes = Number(payload?.minutes);
    return payload?.minutes === 0 || Reminders.customMinutes(minutes) !== null ? { minutes } : null;
  }
  if (id === 'bubble') return cleanAct(payload);
  if (id === 'touch') return cleanTouch(payload);
  return {};
}

/** Returns a sanitized snapshot for the pet page, or null when the payload is not acceptable. */
function sanitizeSnapshot(snap) {
  if (!snap || typeof snap !== 'object' || Array.isArray(snap)) return null;
  let text;
  try {
    text = JSON.stringify(snap);
  } catch {
    return null;
  }
  if (!text || text.length > MAX_SNAPSHOT_CHARS) return null;
  const out = JSON.parse(text);
  const speech = out.speech && typeof out.speech === 'object' ? cleanSpeech(out.speech) : null;
  delete out.speech;
  return speech ? { ...out, speech } : out;
}

function createKipPet({
  BrowserWindow,
  screen,
  getMainWindow,
  focusMainWindow,
  companionStore,
  rootDir,
  preloadPath,
  installNavigationGuards,
  shell,
  log,
  pickColor,
  panel = null, // kipPanel.js, or anything with open(mode) and close()
  macPanel = null, // macPanel.js: keeps a click on him from activating PolyKit
  onPoppedChange = null,
  platform = process.platform,
  env = process.env,
  random = Math.random,
  now = Date.now,
} = {}) {
  let win = null;
  let popped = false;
  let pos = { x: 0, y: 0 }; // top-left of his body on screen
  let edge = 'bottom';
  let size = 'normal';
  let tucked = false;
  let peeking = false;
  let preTuck = null;
  let held = false;
  let yanking = false;
  let carrying = false;
  let hover = false;
  let menuOpen = false;
  let catchAll = false;
  let regions = [];
  let ignoring = null;
  let looked = null;
  let reducedMotion = false;
  let quiet = false;
  let lastSnapshot = null;
  let pendingMenu = false;
  let bridgeReady = false;
  let pendingActions = [];
  let pollTimer = null;
  let moveTimer = null;
  let focusTimer = null;
  let holdTimer = null;
  let displayListener = null;
  let destroyed = false;
  let panelMode = null;
  let menuHome = null; // where a tucked Kip goes back to after his petals close
  let activatedAt = 0;
  let refocused = false;
  let carriedFromTuck = false;
  let settleTimer = null;
  let noticeTimer = null; // a tucked Kip is out to show something important
  let noticing = false;
  let mutedId = null; // a line swallowed while he was tucked, never replayed later

  const pageUrl = () => pathToFileURL(path.join(rootDir, 'src', 'renderer', 'kipPet.html')).href;
  const alive = () => Boolean(win) && !win.isDestroyed?.();
  const setFocusable = (on) => { if (platform !== 'win32') win.setFocusable(on); };
  const mainAlive = () => {
    const m = getMainWindow?.();
    return m && !m.isDestroyed?.() ? m : null;
  };
  // The main window's bridge follows whether he is out, how big he is and whether he is tucked away.
  const tellMain = () => mainContents().send('kipPet:changed', { popped: popped && alive(), size, tucked });
  const NOOP = { send() {} };
  const mainContents = () => mainAlive()?.webContents || NOOP;
  const petContents = () => (alive() && !win.webContents.isDestroyed?.() ? win.webContents : NOOP);
  const warn = (...args) => log?.warn?.('kipPet', ...args);
  // `wall`: where the side of the screen he hides behind is, so his page knows how much of him shows
  const wall = () => {
    const wa = workAreaAt(pos);
    return edge === 'left' ? wa.x : wa.x + wa.width;
  };
  const pose = (msg) => petContents().send('kipPet:pose', { edge, size, tucked, ...(tucked ? { wall: wall() } : {}), ...msg });

  function workAreaAt(body) {
    const b = Geometry.bodySize(size);
    const point = { x: Math.round(body.x + b.width / 2), y: Math.round(body.y + b.height / 2) };
    return (screen.getDisplayNearestPoint?.(point) || screen.getPrimaryDisplay()).workArea;
  }
  const boundsAt = (body) => Geometry.boundsFor(workAreaAt(body), size, platform);

  function setBody(next) {
    pos = { x: next.x, y: next.y };
    if (alive()) win.setBounds(Geometry.windowFor(pos, size));
  }

  const motion = createKipMotion({
    screen,
    platform,
    getBody: () => pos,
    setBody,
    getSize: () => size,
    send: (msg) => pose(msg),
    onRest: (restEdge, how) => {
      edge = restEdge; // 'left' or 'right': let go gently at that side of the screen, he hangs on to it
      pose({ pose: { cling: 'cling', landed: 'land' }[how] || 'idle' });
      persist();
      scheduleMove();
    },
  });

  function persist() {
    try {
      const prev = companionStore?.get().state.pet || {};
      const pet = { popped, edge, size, tucked };
      const spot = tucked && preTuck ? preTuck.pos : pos;
      if (popped && (alive() || !finite(prev.bx))) Object.assign(pet, { bx: spot.x, by: spot.y });
      else if (finite(prev.bx) && finite(prev.by)) Object.assign(pet, { bx: prev.bx, by: prev.by });
      companionStore?.save({ pet });
    } catch (err) {
      warn('could not save pet state', err?.message);
    }
  }

  function loadPrefs() {
    let saved = null;
    try {
      saved = companionStore?.get().state.pet;
    } catch (err) {
      warn('could not read pet state', err?.message);
    }
    if (saved && Geometry.SIZES[saved.size]) size = saved.size;
    return saved;
  }

  // ---- the pointer ---------------------------------------------------------------------------------------------
  // The window is click-through except over Kip, his petals and his bubble. Polling the cursor (rather than
  // relying on forwarded mouse events) also lets a text or link drag from another app land on him.
  function applyInteractivity(over = hover) {
    // Under test he never touches the developer's mouse: click-through on Windows installs a system-wide hook.
    if (!alive() || env.POLYKIT_E2E === '1') return;
    const ignore = yanking ? true : !(held || carrying || catchAll || over);
    if (ignore === ignoring) return;
    ignoring = ignore;
    if (ignore) win.setIgnoreMouseEvents(true, { forward: true });
    else win.setIgnoreMouseEvents(false);
  }

  /**
   * After another full-screen window (the colour picker): the OS may have dropped click-through or stacking behind
   * our back, and a press may have lost its release. Forget all of it and hit-test from where the cursor is now.
   */
  function resetInteraction() {
    if (!alive()) return;
    if (motion.mode() === 'carry') motion.stop();
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = null;
    held = carrying = yanking = hover = catchAll = false;
    looked = null;
    if (menuOpen) release();
    pose({ pose: 'reset' });
    win.setAlwaysOnTop(true, onTopLevel(platform));
    if (env.POLYKIT_E2E !== '1') {
      win.setIgnoreMouseEvents(false); // then apply afresh, which installs mouse forwarding again
      ignoring = false;
    }
    applyInteractivity(false);
    pollCursor();
    scheduleMove();
  }

  function pollCursor() {
    // A resize, tuck, menu or display change can stop a carry midway: never stay "carried", which blocks the mouse.
    if ((carrying || yanking) && motion.mode() !== 'carry') held = carrying = yanking = false;
    if (!alive() || held || carrying || yanking) return;
    const c = screen.getCursorScreenPoint?.();
    if (!c) return;
    const w = win.getBounds();
    const local = { x: c.x - w.x, y: c.y - w.y };
    const body = Geometry.bodyRect(size);
    const overBody = inRect(local, body);
    const reach = platform === 'darwin' ? DRAG_REACH : 0;
    const near = { x: body.x - reach, y: body.y - reach, width: body.width + reach * 2, height: body.height + reach * 2 };
    const over = inRect(local, near) || regions.some((r) => inRect(local, r));
    applyInteractivity(over);
    const dx = local.x - (body.x + body.width / 2);
    const dy = local.y - (body.y + body.height / 2);
    const look = Math.hypot(dx, dy) <= LOOK_RADIUS ? { dx: Math.round(dx), dy: Math.round(dy) } : null;
    const moved = Boolean(look) !== Boolean(looked) || (look && Math.hypot(look.dx - looked.dx, look.dy - looked.dy) > 8);
    if (overBody !== hover || moved) {
      hover = overBody;
      looked = look;
      petContents().send('kipPet:hover', { over: overBody, look });
    }
    if (tucked && !menuOpen && !noticing) peek(overBody);
  }

  // ---- idle moves ------------------------------------------------------------------------------------------------
  function stopMoves() {
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = null;
  }

  // Now and then he grows legs and walks, hops or waves, or kicks his legs while he hangs on to a side.
  const FLOOR_MOVES = ['walk', 'walk', 'wave', 'hop'];
  const SIDE_MOVES = ['dangle', 'wave'];
  function pickMove() {
    const moves = edge === 'bottom' ? FLOOR_MOVES : SIDE_MOVES;
    return moves[Math.floor(random() * moves.length)];
  }

  const busy = () => held || carrying || hover || menuOpen || tucked || regions.length > 0 || quiet || motion.mode() !== 'idle';

  function scheduleMove() {
    stopMoves();
    if (!alive() || reducedMotion || destroyed || env.POLYKIT_SMOKE_MODE === '1') return;
    moveTimer = setTimeout(() => {
      moveTimer = null;
      if (!alive() || reducedMotion) return;
      if (busy()) return scheduleMove();
      const move = pickMove();
      if (move === 'walk') {
        const dir = random() < 0.5 ? -1 : 1;
        pose({ pose: 'walk', dir });
        motion.walk(dir, 90 + Math.round(random() * 220));
        return;
      }
      if (move === 'hop') motion.fly((random() - 0.5) * 240, -720);
      else pose({ pose: move });
      scheduleMove();
    }, 20000 + Math.round(random() * 30000));
    moveTimer.unref?.();
  }

  // ---- tuck away ---------------------------------------------------------------------------------------------------
  /** Whether there is no other screen past this side of the one he is on. */
  function isOuter(side) {
    if (!screen.getDisplayNearestPoint) return true;
    const wa = workAreaAt(pos);
    const y = wa.y + 2;
    const past = side === 'left' ? wa.x - 5 : wa.x + wa.width + 5;
    return screen.getDisplayNearestPoint({ x: past, y }) === screen.getDisplayNearestPoint({ x: wa.x + 2, y });
  }

  function outerSide() {
    const wa = workAreaAt(pos);
    const near = pos.x + Geometry.bodySize(size).width / 2 < wa.x + wa.width / 2 ? 'left' : 'right';
    const far = near === 'left' ? 'right' : 'left';
    return isOuter(near) || !isOuter(far) ? near : far;
  }

  /** How much of his glass shows now, tucked. */
  function shown() {
    if (noticing) return Geometry.TUCK.speak;
    return peeking ? Geometry.TUCK.peek : Geometry.TUCK.rest;
  }
  const tuckSpot = (from) => Geometry.tuckedBody(from, edge, workAreaAt(from), size, platform, shown());

  function tuck(on, side = outerSide()) {
    const next = typeof on === 'boolean' ? on : !tucked;
    if (!alive()) return { success: false, message: 'Kip is not out' };
    menuHome = null;
    if (next === tucked) return { success: true, tucked };
    stopNotice();
    motion.stop();
    stopMoves();
    if (menuOpen) release();
    if (next) {
      preTuck = { pos: { ...pos }, edge };
      edge = side;
      tucked = true;
      peeking = false;
      motion.glide(tuckSpot(pos), () => pose({ pose: 'tucked' }));
    } else {
      tucked = false;
      peeking = false;
      const back = preTuck || { pos, edge: 'bottom' };
      preTuck = null;
      edge = back.edge;
      motion.glide(Geometry.restingBody(back.pos, edge, boundsAt(back.pos)), () => {
        pose({ pose: 'idle' });
        scheduleMove();
      });
    }
    pose({ pose: next ? 'tucked' : 'idle' });
    persist();
    tellMain();
    return { success: true, tucked };
  }

  // A tucked Kip leans out while the cursor is on him and back once it leaves.
  function peek(over) {
    if (over === peeking || motion.mode() !== 'idle') return;
    peeking = over;
    slide();
  }

  function slide(done) {
    motion.glide(tuckSpot(pos), done);
    pose({ pose: 'tucked' });
  }

  function stopNotice() {
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = null;
    noticing = false;
  }

  /** Something important while tucked: he leans further out and says it beside him, then goes back. */
  function announce(msg) {
    if (menuOpen || held || carrying) return pose(msg);
    stopNotice();
    noticing = true;
    peeking = false;
    motion.stop();
    slide(() => pose(msg));
    noticeTimer = setTimeout(endNotice, NOTICE_MS); // unless his page says sooner that the bubble is gone
    noticeTimer.unref?.();
  }

  function endNotice() {
    if (!noticing) return;
    stopNotice();
    if (!alive() || !tucked || menuOpen) return;
    peeking = false;
    motion.stop();
    slide();
  }

  function setSize(next) {
    if (!Geometry.SIZES[next]) return { success: false, message: `Expected size to be one of: ${Object.keys(Geometry.SIZES).join(', ')}` };
    if (!alive()) loadPrefs();
    const before = Geometry.bodySize(size);
    const anchor = { x: pos.x + before.width / 2, y: pos.y + before.height };
    size = next;
    if (alive()) {
      motion.stop();
      const after = Geometry.bodySize(size);
      const moved = { x: Math.round(anchor.x - after.width / 2), y: Math.round(anchor.y - after.height) };
      setBody(tucked ? tuckSpot(moved) : Geometry.restingBody(moved, edge, boundsAt(moved)));
      regions = [];
      pose({ pose: 'size' });
    }
    persist();
    tellMain();
    return { success: true, size };
  }

  // ---- the window ------------------------------------------------------------------------------------------------
  function reclamp() {
    if (!alive()) return;
    motion.stop();
    // Still saying something: he stays leaning out on the new screen until it is done.
    if (noticing && !menuOpen) {
      setBody(tuckSpot(pos));
      pose({ pose: 'tucked' });
      return persist();
    }
    stopNotice();
    // Open petals stay fully on screen: a tucked Kip goes back only when they close.
    if (menuOpen) {
      setBody(Geometry.menuSpot(pos, edge, workAreaAt(pos), size, platform));
      return persist();
    }
    peeking = false;
    menuHome = null;
    if (!tucked) letGoOnFloor();
    setBody(tucked ? tuckSpot(pos) : Geometry.restingBody(pos, edge, boundsAt(pos)));
    pose({ pose: tucked ? 'tucked' : 'idle' });
    persist();
  }

  /** At the very bottom of the screen there is nothing to hang on to a side for: he stands. */
  function letGoOnFloor() {
    if (pos.y >= boundsAt(pos).maxY) edge = 'bottom';
  }

  function startPosition(point) {
    // A drop point centres Kip there; otherwise he appears bottom-right of the display holding the main window.
    const main = mainAlive();
    const mb = main?.getBounds?.();
    const anchor = point || (mb ? { x: mb.x + Math.round(mb.width / 2), y: mb.y + Math.round(mb.height / 2) } : null);
    const display = (anchor && screen.getDisplayNearestPoint?.(anchor)) || screen.getPrimaryDisplay();
    const bounds = Geometry.boundsFor(display.workArea, size, platform);
    const b = Geometry.bodySize(size);
    const start = point ? { x: point.x - b.width / 2, y: point.y - b.height / 2 } : { x: bounds.maxX - 40, y: bounds.maxY };
    return Geometry.clampBody(start, bounds);
  }

  function createWindow() {
    win = new BrowserWindow({
      ...Geometry.windowFor(pos, size),
      minWidth: Geometry.WINDOW.width,
      minHeight: Geometry.WINDOW.height,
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
      // macOS: made focusable only on a click or key activation. Windows: see the note at the top.
      focusable: platform === 'win32',
      ...(platform === 'win32' ? { type: 'toolbar' } : {}), // focusable, yet never listed in Alt+Tab
      // macOS: a panel takes clicks and keys without activating PolyKit, so a full-screen app stays where it is.
      // Never hiddenInMissionControl, which makes the window "transient", which fades out on every Space switch.
      ...(platform === 'darwin' ? { type: 'panel', acceptFirstMouse: true } : {}),
      ...(platform === 'linux' ? { roundedCorners: false } : {}), // Kip has his own outline
      enableLargerThanScreen: true,
      title: 'Kip',
      webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    });
    win.setAlwaysOnTop(true, onTopLevel(platform));
    if (platform === 'darwin') win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    macPanel?.adopt(win, { stationary: true });
    ignoring = null;
    applyInteractivity(false);
    if (env.POLYKIT_E2E !== '1') {
      pollTimer = setInterval(pollCursor, POLL_MS);
      pollTimer.unref?.();
    }
    installNavigationGuards?.(win, { appIndexUrl: pageUrl(), shell, log });
    win.webContents.setWebRTCIPHandlingPolicy?.('disable_non_proxied_udp');
    // His size is his own setting: the app menu's zoom shortcuts must never shrink him.
    win.removeMenu?.();
    win.webContents.on('before-input-event', (event, input) => {
      if ((input.control || input.meta) && ['+', '-', '=', '_', '0'].includes(input.key)) event.preventDefault();
    });
    win.webContents.on('did-finish-load', () => {
      win?.webContents.setZoomFactor?.(1);
      pose({ pose: carrying ? 'carried' : tucked ? 'tucked' : 'idle' });
      if (lastSnapshot) petContents().send('kipPet:state', lastSnapshot);
      if (pendingMenu) {
        pendingMenu = false;
        petContents().send('kipPet:openMenu');
      }
      if (alive()) win.showInactive();
    });
    // Clicking anywhere else takes focus from him, which folds the petals away.
    win.on('blur', () => {
      if (!menuOpen) return;
      if (now() - activatedAt < BLUR_GRACE_MS) {
        if (!refocused) {
          refocused = true;
          win.focus();
          watchFocus();
        }
        return;
      }
      pose({ pose: 'dismiss' });
      release();
    });
    win.on('closed', () => {
      win = null;
    });
    win.loadURL(pageUrl());
    if (!displayListener && screen?.on) {
      displayListener = () => reclamp();
      for (const name of ['display-metrics-changed', 'display-removed', 'display-added']) screen.on(name, displayListener);
    }
    scheduleMove();
  }

  function clearTimers() {
    stopMoves();
    stopNotice();
    motion.stop();
    for (const t of [focusTimer, holdTimer, settleTimer]) if (t) clearTimeout(t);
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = focusTimer = holdTimer = settleTimer = null;
  }

  function closeWindow() {
    clearTimers();
    if (displayListener && screen?.removeListener) {
      for (const name of ['display-metrics-changed', 'display-removed', 'display-added']) screen.removeListener(name, displayListener);
    }
    displayListener = null;
    held = carrying = yanking = hover = menuOpen = catchAll = peeking = carriedFromTuck = false;
    menuHome = null;
    regions = [];
    panel?.close();
    if (alive()) {
      try {
        win.destroy();
      } catch {
        // already gone
      }
    }
    win = null;
  }

  function popOut(point) {
    if (destroyed) return { success: false, message: 'Kip is shutting down' };
    if (alive()) return { success: true, popped: true };
    loadPrefs();
    const valid = point && finite(point.x) && finite(point.y) ? { x: point.x, y: point.y } : null;
    pos = startPosition(valid);
    const bounds = boundsAt(pos);
    edge = 'bottom';
    tucked = false;
    popped = true;
    pos = { x: pos.x, y: bounds.maxY };
    createWindow();
    persist();
    tellMain();
    onPoppedChange?.(true);
    return { success: true, popped: true };
  }

  function dockBack() {
    const wasPopped = popped || alive();
    if (alive()) persist();
    closeWindow();
    popped = false;
    tucked = false;
    persist();
    if (wasPopped) {
      tellMain();
      onPoppedChange?.(false);
    }
    return { success: true, popped: false };
  }

  const toggle = () => (popped && alive() ? dockBack() : popOut());

  /** Called once the app is ready: brings Kip back if he was out when PolyKit last closed. */
  function restore() {
    const saved = loadPrefs();
    if (env.POLYKIT_SMOKE_MODE === '1' && env.POLYKIT_KIP_PET !== '1') return false;
    if (!saved || saved.popped !== true) return false;
    edge = Geometry.EDGES.includes(saved.edge) ? saved.edge : 'bottom';
    pos = finite(saved.bx) && finite(saved.by) ? { x: saved.bx, y: saved.by } : startPosition(null);
    letGoOnFloor();
    pos = Geometry.restingBody(pos, edge, boundsAt(pos));
    popped = true;
    tucked = false;
    createWindow();
    if (saved.tucked === true) tuck(true, ['left', 'right'].includes(saved.edge) && isOuter(saved.edge) ? saved.edge : undefined);
    onPoppedChange?.(true);
    return true;
  }

  function publish(snapshot) {
    const clean = sanitizeSnapshot(snapshot);
    if (!clean) return { success: false, message: 'Invalid Kip snapshot' };
    if (panelMode === 'capture') delete clean.speech; // nothing talks over a capture prompt
    // Tucked away, only what is urgent reaches him, and the rest is never replayed.
    const line = clean.speech;
    let notice = null;
    if (line && (tucked || line.id === mutedId)) {
      delete clean.speech;
      if (tucked && line.id !== mutedId && line.urgent) notice = line;
      mutedId = line.id;
    }
    lastSnapshot = clean;
    petContents().send('kipPet:state', clean); // updates never show, focus or re-raise the window
    if (notice && alive()) announce({ pose: 'say', ...notice });
    return { success: true };
  }

  // ---- picking him up -----------------------------------------------------------------------------------------------
  function grabOffset() {
    const c = screen.getCursorScreenPoint?.();
    return c ? { x: c.x - pos.x, y: c.y - pos.y } : null;
  }

  function startCarry(grab) {
    stopMoves();
    stopNotice();
    carriedFromTuck = tucked;
    menuHome = null;
    carrying = true;
    tucked = false;
    peeking = false;
    edge = 'bottom';
    pose({ pose: 'carried' });
    if (carriedFromTuck) tellMain();
    motion.carry(grab, dragEnd);
  }

  /** Kip's own page: (0, 0) means pressed; any movement after that picks him up. */
  function moveBy(dx, dy) {
    if (!alive() || !finite(dx) || !finite(dy)) return { success: false };
    if (!held && !carrying) {
      held = true;
      motion.stop();
      stopMoves();
      applyInteractivity(true);
      // A press that is never followed by a release still lets go.
      holdTimer = setTimeout(dragEnd, 20000);
      holdTimer.unref?.();
    }
    if ((dx || dy) && !carrying) {
      const grab = grabOffset();
      const b = Geometry.bodySize(size);
      startCarry(grab ? { x: grab.x - dx, y: grab.y - dy } : { x: b.width / 2, y: b.height / 3 });
    }
    return { success: true };
  }

  /** Pulled out of his card in the main window: he appears under the cursor and follows it until dragEnd. */
  function yank() {
    const c = screen.getCursorScreenPoint?.();
    if (!c || destroyed) return { success: false, message: 'Cannot pick Kip up right now' };
    const wasOut = alive();
    if (!wasOut) popOut(c);
    if (menuOpen) release();
    const b = Geometry.bodySize(size);
    yanking = true;
    applyInteractivity();
    startCarry({ x: b.width / 2, y: b.height / 3 });
    return { success: true, popped: true };
  }

  function dragEnd() {
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = null;
    const wasCarried = carrying;
    held = carrying = yanking = false;
    if (!alive()) return { success: false };
    applyInteractivity();
    const wasTucked = wasCarried && carriedFromTuck;
    carriedFromTuck = false;
    if (wasTucked && stillAtSide()) tuck(true); // only a real pull into the open desktop untucks him
    else if (wasCarried) motion.drop({ reducedMotion });
    else scheduleMove();
    return { success: true };
  }

  function stillAtSide() {
    motion.stop();
    const bounds = boundsAt(pos);
    const reach = Geometry.bodySize(size).width / 2;
    return pos.x <= bounds.minX + reach || pos.x >= bounds.maxX - reach;
  }

  // ---- focus, petals and bubbles -------------------------------------------------------------------------------------
  /**
   * The user clicked or pressed a key on Kip: only now may the window take focus. He moves where his petals fit
   * (a tucked Kip slides out for as long as they are open) and reports the screen around that spot, so his page
   * can fan them inside it.
   */
  function activate() {
    if (!alive()) return { success: false };
    menuOpen = true;
    stopMoves();
    stopNotice();
    motion.stop();
    const wa = workAreaAt(pos);
    const spot = Geometry.menuSpot(pos, edge, wa, size, platform);
    if (tucked) {
      menuHome = menuHome || { ...pos };
      peeking = true;
    }
    motion.glide(spot);
    const area = Geometry.areaAround(spot, size, wa);
    setFocusable(true);
    activatedAt = now();
    refocused = false;
    win.focus();
    watchFocus();
    return { success: true, area };
  }

  // If the OS refused focus there will be no blur, so catch the next click on the window instead.
  function watchFocus() {
    if (focusTimer) clearTimeout(focusTimer);
    focusTimer = setTimeout(() => {
      focusTimer = null;
      catchAll = menuOpen && alive() && win.isFocused?.() === false;
      applyInteractivity();
    }, 250);
    focusTimer.unref?.();
  }

  function release() {
    if (!alive()) return { success: false };
    menuOpen = false;
    catchAll = false;
    win.blur?.();
    setFocusable(false);
    // macOS blur() also sends the window to the back: bring him forward again, without focus.
    if (platform === 'darwin') win.showInactive();
    ignoring = null;
    applyInteractivity(false);
    if (tucked && menuHome) {
      // Still tucked: back half off the edge, whatever was picked from the petals.
      peeking = false;
      motion.stop();
      motion.glide(tuckSpot(menuHome), () => pose({ pose: 'tucked' }));
    }
    menuHome = null;
    scheduleMove();
    return { success: true };
  }

  /** Rectangles (window coordinates) that catch clicks besides his body: petals, bubble and input. */
  function setRegions(list) {
    if (!Array.isArray(list) || list.length > MAX_REGIONS) return { success: false, message: `Expected up to ${MAX_REGIONS} {x, y, width, height} rectangles` };
    regions = list
      .filter((r) => r && finite(r.x) && finite(r.y) && finite(r.width) && finite(r.height))
      .map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
    if (noticing && !regions.length && motion.mode() === 'idle') endNotice(); // dismissed: back he goes
    return { success: true };
  }

  /** Keyboard route to the petals: pops Kip out if needed, then opens them with focus. */
  function openMenu() {
    if (!alive()) {
      popOut();
      pendingMenu = true;
      activate();
      return { success: true };
    }
    petContents().send('kipPet:openMenu'); // his page activates the window as it opens them
    return { success: true };
  }

  function setPrefs(prefs) {
    reducedMotion = Boolean(prefs?.reducedMotion);
    quiet = Boolean(prefs?.quiet); // a focus session: no wandering
    if (reducedMotion || quiet) {
      stopMoves();
      if (motion.mode() === 'walk') motion.stop();
    } else if (!moveTimer) scheduleMove();
    return { success: true };
  }

  // ---- actions -------------------------------------------------------------------------------------------------------
  const deliver = (msg) => mainContents().send('kipPet:doAction', msg);

  function markBridgeReady() {
    bridgeReady = true;
    const queue = pendingActions;
    pendingActions = [];
    queue.forEach(deliver);
    return { success: true, popped: popped && alive(), size, tucked };
  }

  function mainClosed() {
    bridgeReady = false;
    pendingActions = [];
    if (alive()) persist();
    closeWindow(); // saved `popped` stays true, so restore() brings him back
  }

  /** A line from the main process; with `act` the card has a button that opens that place. */
  function say(text, act, { title = '', urgent = false } = {}) {
    if (panelMode === 'capture' || (tucked && !urgent)) return;
    const label = act && BUBBLE_LABELS[act.kind];
    const line = cleanSpeech({ text, title, kind: title ? 'heads' : 'say', tone: 'addon', buttons: label ? [[label, act.kind]] : [] });
    if (!line) return;
    const msg = { pose: 'say', ...line };
    if (tucked) announce(msg);
    else pose(msg);
  }

  /** The desktop panel opened (its mode) or closed (null). While a capture waits, his bubble stays quiet. */
  function setPanel(mode) {
    panelMode = mode || null;
    pose({ pose: 'lock', locked: panelMode === 'capture' });
  }

  // Only these bring the main window forward; the rest happen quietly behind whatever the user is doing.
  const needsFront = (id, payload) => id === 'studyHub' || (id === 'bubble' && !QUIET_KINDS.includes(payload.kind));

  function action(id, payload) {
    if (!isAction(id)) return { success: false, message: `Unknown Kip action. Expected one of: ${ACTIONS.join(', ')}` };
    const clean = actionPayload(id, payload);
    if (!clean) return { success: false, message: `Invalid payload for ${id}` };
    if (id === 'dockBack') return dockBack();
    if (PANEL_ACTIONS[id]) return panel ? panel.open(PANEL_ACTIONS[id]) : { success: false, message: 'The panel is not available' };
    if (id === 'pickColor') {
      if (!pickColor) return { success: false, message: 'The colour picker is not available' };
      if (menuOpen) release();
      const done = (res) => {
        resetInteraction();
        // The OS settles focus a moment after the picker is gone: hit-test once more then.
        if (settleTimer) clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
          settleTimer = null;
          ignoring = null;
          applyInteractivity();
          pollCursor();
        }, 250);
        settleTimer.unref?.();
        if (res?.message) say(res.message, null, { title: 'Colour picker', urgent: true }); // they asked for it
      };
      Promise.resolve(pickColor()).then(done, (err) => {
        warn('colour picker', err?.message);
        done(null);
      });
      return { success: true };
    }
    if (needsFront(id, clean)) {
      if (!mainAlive()) bridgeReady = false;
      focusMainWindow?.();
    }
    const msg = { id, payload: clean };
    if (bridgeReady && mainAlive()) deliver(msg);
    else pendingActions.push(msg);
    return { success: true };
  }

  function getState() {
    const open = alive();
    return {
      popped: popped && open,
      edge,
      size,
      tucked,
      bounds: open ? win.getBounds() : null,
      body: open ? { ...pos, ...Geometry.bodySize(size) } : null,
      motion: motion.mode(),
      hover,
      menuOpen,
      focusable: open ? win.isFocusable?.() !== false : false,
    };
  }

  function destroy() {
    if (alive()) persist();
    destroyed = true;
    closeWindow(); // keeps the saved `popped` flag so Kip returns on the next launch
  }

  return {
    popOut, dockBack, toggle, restore, publish, moveBy, yank, dragEnd, activate, release, setRegions, openMenu,
    setPrefs, setSize, tuck, action, say, setPanel, markBridgeReady, mainClosed, getState, destroy,
    getWindow: () => (alive() ? win : null),
    isPetSender: (sender) => alive() && win.webContents === sender,
    isMainSender: (sender) => Boolean(mainAlive()) && mainAlive().webContents === sender,
  };
}

module.exports = { createKipPet, sanitizeSnapshot, actionPayload, isAction, stripDashes, ACTIONS, PANEL_ACTIONS, BUBBLE_KINDS, TOUCHES };
