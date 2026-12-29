'use strict';

// PolyKit in the background on a Mac. ⌘Q and the Dock's Quit close the app and leave one copy of it with no window and no
// Dock icon, which keeps reminders, the MCP server, addons and the menu bar item going. macOS 27 sees that something of
// the app is still running: it keeps the Dock icon with a faded dot and offers "Stop Running in Background" there.
//
//   Quitting   The app that quits starts PolyKit again with --background as its last step, then ends. The copy waits for
//              that end before it touches the data folder or asks to be the only PolyKit.
//   Opening    From the Dock, a notification, the menu bar, a file or a link, the copy ends and macOS opens PolyKit
//              afresh. It cannot turn into the app itself: the Dock only follows apps that macOS opened.
//   Stopping   From the Dock, macOS ends the copy's helper processes but not the copy, which takes that as its own end.
//
// build/mac-background marks the copy as one that never enters the Dock. Development builds lack it, so there ⌘Q ends PolyKit.

const fs = require('node:fs');
const path = require('node:path');
const childProcess = require('node:child_process');
const { ADDONS_OFF_FLAG, BACKGROUND_FLAG, NEXT_FLAG, relaunchArgs } = require('./startup');

const LIBRARY = 'libPolyKitBackground.dylib';
const ON_DISK_IMAGE = /^\/Volumes\/|\/AppTranslocation\//; // opened from the download: staying on would keep it from being ejected
const SIGTERM = 15;
const PIPE = 3; // between the app that quits and the copy it leaves
// What the background copy may ask of the app it opens: the messages the menu bar and Kip's panel send the page.
const PASSED_ON = ['topbar:navigate', 'topbar:refresh', 'topbar:pomodoro', 'shortcuts:run', 'updates:check'];
// Waits until the copy ($1) has ended, then lets macOS open the app.
// macOS can still be putting the old copy away, and then refuses to open the app; so it is asked again for a few seconds.
const OPEN_AFTER = 'i=0; while kill -0 "$1" 2>/dev/null; do i=$((i+1)); [ $i -gt 200 ] && kill -9 "$1"; sleep 0.05; done; shift; for wait in 0.3 0.7 1.5 3; do /usr/bin/open "$@" && exit; sleep $wait; done; exec /usr/bin/open "$@"';

function createBackground({
  app,
  BrowserWindow = null,
  systemPreferences = null,
  platform = process.platform,
  systemVersion = process.getSystemVersion?.() || '',
  argv = process.argv,
  env = process.env,
  execPath = process.execPath,
  pid = process.pid,
  spawn = (...args) => childProcess.spawn(...args),
  exists = fs.existsSync,
  onSignal = (name, fn) => process.on(name, fn),
  waitForParent = waitForEnd,
  now = Date.now,
} = {}) {
  const bundle = platform === 'darwin' ? /^(.*?\.app)\/Contents\/MacOS\//.exec(execPath)?.[1] || '' : '';
  const available = Boolean(bundle) && !ON_DISK_IMAGE.test(bundle) && env.POLYKIT_SMOKE_MODE !== '1' && exists(path.join(bundle, 'Contents', 'Frameworks', LIBRARY));
  const active = available && argv.includes(BACKGROUND_FLAG);
  let ending = active; // a quit that ends PolyKit for good; asked of the background copy, every quit does
  let poweringOffAt = 0;
  let stopping = false;
  let reopening = null; // the background copy is on its way out, and what the app it opens is to do

  /** First thing at start, before the data folder and the single-instance lock. */
  function begin() {
    if (!available) return;
    // Asked to end by the system or a script, not by the person. Once ready, or Chromium's own handler replaces this one.
    app.whenReady().then(() => onSignal('SIGTERM', () => {
      ending = true;
      quit();
    }));
    if (!active) {
      // Logging out, restarting and shutting down leave nothing behind. The person can still cancel them.
      systemPreferences?.subscribeWorkspaceNotification?.('NSWorkspaceWillPowerOffNotification', () => { poweringOffAt = now(); });
      return;
    }
    waitForParent();
    app.on('activate', () => comeBack());
    app.on('child-process-gone', (_event, { reason, exitCode } = {}) => {
      if (reason === 'killed' && exitCode === SIGTERM) stop();
    });
  }

  /** The page's process is gone or going, so its window cannot be asked to close. */
  function stop() {
    if (stopping) return;
    stopping = true;
    for (const win of BrowserWindow?.getAllWindows?.() || []) win.destroy();
    quit();
    setTimeout(() => app.exit(0), 6000).unref?.(); // addons get three seconds
  }

  const quit = () => (app.isReady?.() === false ? app.whenReady().then(() => app.quit()) : app.quit());

  /** Whether quitting now leaves PolyKit in the background. Before macOS 27 only the menu bar item shows that it is there. */
  function staysAfterQuit(cfg) {
    if (!available || ending || cfg?.close_to_tray === false || now() - poweringOffAt < 120000) return false;
    return parseInt(systemVersion, 10) >= 27 || cfg?.topbar?.enabled !== false;
  }

  /** The last step of quitting: starts the background copy, and resolves once it is there and waits for this one to end. */
  function leaveBehind() {
    return new Promise((resolve) => {
      const args = [...relaunchArgs(argv, { addonsOff: argv.includes(ADDONS_OFF_FLAG) }), BACKGROUND_FLAG];
      const copy = spawn(execPath, args, { detached: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe'], env: ownEnv() });
      copy.once('error', resolve);
      copy.once('exit', resolve);
      copy.stdio?.[PIPE]?.once('data', resolve);
      setTimeout(resolve, 8000).unref?.();
    });
  }

  /** The environment without what --addons-off set for this run. */
  function ownEnv() {
    if (!argv.includes(ADDONS_OFF_FLAG)) return env;
    const { POLYKIT_ADDONS, ...rest } = env;
    return rest;
  }

  /** Has macOS open the app once this process has ended. A copy started any other way gets no faded dot when it quits. */
  function openAfterQuit(args) {
    const own = Object.entries(ownEnv()).filter(([name]) => name.startsWith('POLYKIT_')).flatMap(([name, value]) => ['--env', `${name}=${value}`]);
    spawn('/bin/sh', ['-c', OPEN_AFTER, 'sh', String(pid), '-a', bundle, ...own, '--args', ...args], { detached: true, stdio: 'ignore' }).unref?.();
  }

  /** The person wants PolyKit back, with these files or links. Later in the same turn, tell() can add what to do there. */
  function comeBack(items = []) {
    if (reopening) return void reopening.items.push(...items);
    reopening = { items: [...items], messages: [] };
    setImmediate(() => {
      const next = reopening.messages.length ? [`${NEXT_FLAG}${Buffer.from(JSON.stringify(reopening.messages)).toString('base64url')}`] : [];
      openAfterQuit([...relaunchArgs(argv), ...next, ...reopening.items]);
      quit();
    });
  }

  function tell(channel, payload) {
    if (reopening && PASSED_ON.includes(channel)) reopening.messages.push(payload === undefined ? [channel] : [channel, payload]);
  }

  /** What the background copy asked this one to do: [[channel, payload]]. */
  function askedFor() {
    const flag = argv.find((a) => String(a).startsWith(NEXT_FLAG));
    if (!flag) return [];
    try {
      const messages = JSON.parse(Buffer.from(flag.slice(NEXT_FLAG.length), 'base64url').toString('utf8'));
      return messages.filter((m) => Array.isArray(m) && PASSED_ON.includes(m[0]) && (m[1] === undefined || typeof m[1] === 'string'));
    } catch {
      return [];
    }
  }

  return {
    available,
    active,
    begin,
    staysAfterQuit,
    leaveBehind,
    openAfterQuit,
    comeBack,
    tell,
    askedFor,
    isReopening: () => Boolean(reopening),
    endOnQuit: () => { ending = true; },
  };
}

/** Tells the app that quits that this copy is here, then waits until it has ended. */
function waitForEnd() {
  const parent = process.ppid;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  try {
    fs.writeSync(PIPE, '.');
    while (fs.readSync(PIPE, Buffer.alloc(16)) > 0);
    fs.closeSync(PIPE);
    // The pipe closes a moment before the app has saved everything and let go of the data folder.
    for (let i = 0; process.ppid === parent && i < 500; i += 1) Atomics.wait(pause, 0, 0, 20);
  } catch {
    // started by hand, with no pipe
  }
}

module.exports = { LIBRARY, createBackground };
