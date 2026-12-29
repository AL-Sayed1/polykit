'use strict';

// What the tests that drive a real PolyKit.app on a Mac share (test-mac-update.js, test-mac-quit.js).

const { execFileSync, spawnSync } = require('node:child_process');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (file, ...args) => execFileSync(file, args, { encoding: 'utf8' }).trim();

async function until(what, fn, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) {
    const value = await fn();
    if (value) return value;
  }
  throw new Error(`Timed out: ${what}`);
}

/** The processes whose command line starts with `path`. */
const pidsUnder = (path) => (spawnSync('pgrep', ['-f', `^${path}`], { encoding: 'utf8' }).stdout || '').split('\n').filter(Boolean).map(Number);

async function killAll(path) {
  for (const pid of pidsUnder(path)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // it went first
    }
  }
  await until('PolyKit to stop', () => !pidsUnder(path).length, 10000);
}

/** Runs code in PolyKit's window, through the debugging port it was started with: a number, or a function that finds it. */
async function inWindow(port, expression) {
  const page = await until('the PolyKit window', async () => {
    const at = typeof port === 'function' ? port() : port;
    const list = await fetch(`http://127.0.0.1:${at}/json`, { signal: AbortSignal.timeout(2000) }).then((r) => r.json()).catch(() => []);
    return list.find((t) => /renderer\/index\.html/.test(t.url));
  }, 60000);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  try {
    return await new Promise((resolve, reject) => {
      ws.onmessage = ({ data }) => {
        const { result, error } = JSON.parse(data);
        if (error) reject(new Error(error.message));
        else if (result.exceptionDetails) reject(new Error(JSON.stringify(result.exceptionDetails)));
        else resolve(result.result.value);
      };
      ws.onclose = () => resolve(undefined); // PolyKit quit
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
  } finally {
    ws.close();
  }
}

/** Waits for the page. While it loads, the window answers with an error or not at all. */
const loaded = (port) => until('PolyKit to load', () => inWindow(port, 'document.readyState === "complete" && Boolean(window.polykit?.updates)').catch(() => false), 60000);

/**
 * What macOS itself knows of the app, one entry for each of its main processes: its type ('Foreground' has a Dock icon,
 * 'UIElement' has none) and whether it has quit and left something running, which macOS 27 shows with a faded dot under
 * the icon.
 */
const appRecords = (bundleId) => run('lsappinfo', 'list').split(/^\s*\d+\) /m)
  .filter((text) => text.includes(`bundleID="${bundleId}"`))
  .map((text) => ({ type: /type="(\w+)"/.exec(text)?.[1] || '', leftSomething: text.includes('exited-with-subordinates') }));

const inDock = (script) => run('osascript', '-e', `tell application "System Events" to tell process "Dock"\n${script}\nend tell`);
/** How many icons the Dock shows for the app. */
const dockIcons = (name) => Number(inDock(`return count of (UI elements of list 1 whose name is "${name}")`));
/** Opens the menu of the app's Dock icon, chooses an item when one is named, and answers with the menu's items. */
const dockMenu = (name, choose = '') => inDock(`set icon to first UI element of list 1 whose name is "${name}"
  perform action "AXShowMenu" of icon
  delay 1
  set found to name of menu items of menu 1 of icon
  ${choose ? `click menu item "${choose}" of menu 1 of icon` : 'key code 53'}
  return found`);

const inAlerts = (script) => spawnSync('osascript', ['-e', `tell application "System Events" to tell (first process whose bundle identifier is "com.apple.notificationcenterui")\n${script}\nend tell`], { encoding: 'utf8', timeout: 20000 });
/** Everything macOS shows as an alert now, a line for each part of it. */
const alerts = () => { const r = inAlerts(`set out to ""
  repeat with w in windows
    repeat with e in (entire contents of w)
      try
        set out to out & (role of e) & " | " & (subrole of e as text) & " | " & (description of e as text) & " | " & (value of e as text) & " | " & (name of actions of e as text) & linefeed
      end try
    end repeat
  end repeat
  return out`); return `${r.stdout}${r.stderr}`; };
/** Answers "Allow" where macOS asks whether the app may send notifications. */
const allowAlerts = () => { const r = inAlerts(`repeat with w in windows
    repeat with e in (entire contents of w)
      try
        if (role of e as text) is "AXButton" and ((name of e as text) is "Allow" or (description of e as text) is "Allow") then
          click e
          return "by its button"
        end if
      end try
      try
        repeat with a in (actions of e)
          if (name of a as text) contains "Allow" and (name of a as text) does not contain "Don" then
            perform a
            return "by its action"
          end if
        end repeat
      end try
    end repeat
  end repeat
  return "nothing to allow"`); return `${r.stdout}${r.stderr}`.trim(); };
/** Presses the alert whose words include `text`. */
const pressAlert = (text) => inAlerts(`repeat with w in windows
    repeat with e in (entire contents of w)
      try
        if (subrole of e as text) contains "Notification" and ((description of e as text) contains "${text}") then
          perform action "AXPress" of e
          return "pressed"
        end if
      end try
    end repeat
  end repeat
  return "not there"`).stdout.trim();

/** Asks the app to quit as its Dock menu does. */
const askToQuit = (pid) => run('osascript', '-l', 'JavaScript', '-e', `ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationWithProcessIdentifier(${Number(pid)}).terminate`);

/** Why a process does not end: what its main thread waits for, and the windows on the screen. */
function describeStuck(pid) {
  const text = (file, ...args) => spawnSync(file, args, { encoding: 'utf8', maxBuffer: 1 << 28 }).stdout || '';
  const thread = text('sample', String(pid), '1', '-mayDie').split('\n').filter((line) => line.trim());
  const start = thread.findIndex((line) => line.startsWith('Call graph'));
  const windows = text('osascript', '-l', 'JavaScript', '-e', `ObjC.import('CoreGraphics'); JSON.stringify(ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1, 0))).map((w) => w.kCGWindowOwnerName + ' ' + w.kCGWindowOwnerPID))`);
  return [text('ps', '-o', 'pid,ppid,stat,etime,command', '-p', String(pid)), `windows: ${windows}`, ...thread.slice(start, start + 60)].join('\n');
}

module.exports = { sleep, run, until, pidsUnder, killAll, inWindow, loaded, appRecords, dockIcons, dockMenu, alerts, allowAlerts, pressAlert, askToQuit, describeStuck };
