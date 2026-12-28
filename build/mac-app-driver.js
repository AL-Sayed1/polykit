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

/** Runs code in PolyKit's window, through the debugging port it was started with. */
async function inWindow(port, expression) {
  const page = await until('the PolyKit window', async () => {
    const list = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => []);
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
 * What macOS itself knows of the app: null, or its type ('Foreground' has a Dock icon) and whether it has quit and left
 * something running, which macOS 27 shows as "Running in Background" under the icon.
 */
function appRecord(bundleId) {
  const entry = run('lsappinfo', 'list').split(/^\s*\d+\) /m).find((text) => text.includes(`bundleID="${bundleId}"`));
  return entry ? { type: /type="(\w+)"/.exec(entry)?.[1] || '', leftSomething: entry.includes('exited-with-subordinates') } : null;
}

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

module.exports = { sleep, run, until, pidsUnder, killAll, inWindow, loaded, appRecord, askToQuit, describeStuck };
