'use strict';

// Proves on a real Mac what closing and quitting do: closing the window keeps PolyKit in the Dock; ⌘Q and the Dock's Quit
// leave it in the background, where reminders and the MCP server go on, macOS 27 shows it under the Dock icon, and it can
// be opened again and stopped. GitHub Actions only: it replaces /Applications/PolyKit.app and stops any PolyKit it finds.
//   node build/test-mac-quit.js        after a macOS build (npm run build:mac)
// POLYKIT_SHOTS=<folder> also saves pictures of the screen.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { sleep, run, until, pidsUnder, killAll, inWindow, loaded, appRecords, askToQuit, dockIcons, dockMenu, alerts, pressAlert, describeStuck } = require('./mac-app-driver');
const { addCloseTestAddon } = require('./close-test-addon');

const MCP_PORT = 7831;
const BUNDLE_ID = 'app.polykit.desktop';
const BUILT = path.join(path.resolve(__dirname, '..'), 'dist', process.arch === 'arm64' ? 'mac-arm64' : 'mac', 'PolyKit.app');
const APP = '/Applications/PolyKit.app';
const PROGRAM = `${APP}/Contents/MacOS/PolyKit`;
const SHOWS_BACKGROUND = parseInt(run('sw_vers', '-productVersion'), 10) >= 27; // the faded dot
const STOP = 'Stop Running in Background';

const everyProcess = () => pidsUnder(`${APP}/Contents/`);
const mainPid = () => pidsUnder(`${PROGRAM}`)[0];
// Each PolyKit picks a port of its own and writes it down. A fixed one stays taken while the background copy starts.
const debugPort = () => {
  try {
    return Number(fs.readFileSync(path.join(lastDataDir, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
  } catch {
    return 1;
  }
};
const inPolyKit = (expression) => inWindow(debugPort, expression);
const isShown = () => inPolyKit('window.polykit.window.isShown()');
const mcpAnswers = () => fetch(`http://127.0.0.1:${MCP_PORT}/health`, { signal: AbortSignal.timeout(2000) }).then((res) => res.ok, () => false);
const command = (pid) => spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();

function shot(name) {
  if (!process.env.POLYKIT_SHOTS) return;
  fs.mkdirSync(process.env.POLYKIT_SHOTS, { recursive: true });
  run('screencapture', '-x', path.join(process.env.POLYKIT_SHOTS, `${name}.png`));
}

let lastDataDir = '';

/** Opens PolyKit the way Finder does, with a data folder of its own. */
async function open(config = {}) {
  await killAll(`${APP}/Contents/`);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-quit-'));
  lastDataDir = dataDir;
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ autostart: false, auto_update: false, mcp: { enabled: true, port: MCP_PORT }, ...config }));
  addCloseTestAddon(dataDir);
  run('open', '-a', APP, '--env', `POLYKIT_DATA_DIR=${dataDir}`, '--args', '--remote-debugging-port=0');
  await loaded(debugPort);
  assert.deepEqual(appRecords(BUNDLE_ID), [{ type: 'Foreground', leftSomething: false }]);
  await until('the MCP server', mcpAnswers, 10000);
  return { pid: mainPid(), dataDir };
}

const closeWindow = () => inPolyKit('void window.polykit.window.close()');

async function assertGone() {
  await until('every PolyKit process to end', () => !everyProcess().length, 15000);
  await until('macOS to let go of the app', () => !appRecords(BUNDLE_ID).length, 15000);
}

/** After a quit: another PolyKit runs, with no window and no Dock icon of its own. */
async function assertInBackground(before) {
  const pid = await until('the background copy to take over', () => {
    const now = mainPid();
    return now && now !== before && command(now).includes('--background') ? now : 0;
  }, 20000);
  await until('macOS to see it in the background', () => {
    const records = appRecords(BUNDLE_ID);
    return records.some((r) => r.type === 'UIElement') && !records.some((r) => r.type === 'Foreground' && !r.leftSomething);
  }, 10000);
  await loaded(debugPort);
  await until('the MCP server to answer again', mcpAnswers, 15000);
  assert.equal(await isShown(), false);
  if (SHOWS_BACKGROUND) {
    assert.ok(appRecords(BUNDLE_ID).some((r) => r.type === 'Foreground' && r.leftSomething), 'the Dock keeps the icon with a faded dot');
    assert.equal(dockIcons('PolyKit'), 1);
    assert.ok(dockMenu('PolyKit').includes(STOP));
  }
  return pid;
}

/** After opening it again: a PolyKit with its window, and nothing of the background copy. */
async function assertOpen(before) {
  const pid = await until('PolyKit to open', () => {
    const now = pidsUnder(PROGRAM).filter((p) => p !== before);
    return now.length === 1 && !command(now[0]).includes('--background') ? now[0] : 0;
  }, 20000);
  await loaded(debugPort);
  await until('its window', isShown, 10000);
  assert.ok(!pidsUnder(PROGRAM).includes(before));
  assert.deepEqual(appRecords(BUNDLE_ID), [{ type: 'Foreground', leftSomething: false }]);
  assert.equal(dockIcons('PolyKit'), 1);
  return pid;
}

const scenarios = {
  'closing the window keeps PolyKit in the Dock, and its Dock icon opens it again': async () => {
    const { pid } = await open();
    await closeWindow();
    await until('the window to close', async () => !(await isShown()), 10000);
    await sleep(2000);
    assert.deepEqual(appRecords(BUNDLE_ID), [{ type: 'Foreground', leftSomething: false }]);
    run('open', '-a', APP);
    await until('the window to come back', isShown, 10000);
    assert.equal(mainPid(), pid, 'the same PolyKit');
  },

  'quitting leaves it in the background, where a reminder is still sent; it opens again, over and over': async () => {
    let { pid, dataDir } = await open();
    shot('1-open');
    const sent = () => Object.keys(JSON.parse(fs.readFileSync(path.join(dataDir, 'notified.json'), 'utf8').toString() || '{}'));
    const inTwoHours = new Date(Date.now() + 7200000);
    const two = (n) => String(n).padStart(2, '0');
    const task = {
      title: 'Hand in the lab',
      dueDate: `${inTwoHours.getFullYear()}-${two(inTwoHours.getMonth() + 1)}-${two(inTwoHours.getDate())}`,
      dueTime: `${two(inTwoHours.getHours())}:${two(inTwoHours.getMinutes())}`,
    };
    const made = await inPolyKit(`window.polykit.tasks.create(${JSON.stringify(task)})`);
    assert.equal(made.success, true, JSON.stringify(made));
    assert.ok(!fs.existsSync(path.join(dataDir, 'notified.json')) || !sent().length);
    await inPolyKit('localStorage.setItem("quit-test", "kept")'); // where the page keeps a running Pomodoro
    askToQuit(pid);
    pid = await assertInBackground(pid);
    assert.equal(await inPolyKit('localStorage.getItem("quit-test")'), 'kept');
    shot('2-background');
    const key = await until('the reminder', () => fs.existsSync(path.join(dataDir, 'notified.json')) && sent().find((k) => k.startsWith('task:')), 40000);
    assert.equal(mainPid(), pid);
    if (SHOWS_BACKGROUND) {
      const shown = await until('macOS to take the reminder', () => run('/usr/bin/log', 'show', '--last', '1m', '--info', '--style', 'compact', '--predicate', `process == "usernoted" AND eventMessage CONTAINS "${BUNDLE_ID}" AND eventMessage BEGINSWITH "Delivering"`).split('\n').find((l) => l.includes('Delivering')), 10000);
      console.log(`  macOS: ${shown.slice(0, 200)}`);
    }
    console.log(`  the reminder ${key.replace(/:.*?:/, ':…:')} was sent from the background`);
    for (let i = 0; i < 3; i += 1) {
      const asked = Date.now();
      run('open', '-a', APP); // what a click on the Dock icon does
      await until('its window', () => isShown().catch(() => false), 20000);
      console.log(`  open again after ${Date.now() - asked} ms`);
      pid = await assertOpen(pid);
      if (!i) shot('3-open-again');
      askToQuit(pid);
      pid = await assertInBackground(pid);
    }
    run('open', '-a', APP, 'polykit://open/view/tasks');
    pid = await assertOpen(pid);
    await until('the link to open Tasks', () => inPolyKit('!document.getElementById("view-tasks").classList.contains("hidden")'), 15000);
    assert.equal(await inPolyKit('window.polykit.tasks.getState().then((s) => JSON.stringify(s).includes("Hand in the lab"))'), true);
  },

  'a click on the alert of an addon brings PolyKit back, where the addon wants it': async () => {
    const { pid } = await open();
    await until('the test addon', () => inPolyKit('Boolean(window.closeTest)'), 15000);
    await closeWindow();
    await until('the window to close', async () => !(await isShown()), 10000);
    assert.equal(await inPolyKit('closeTest.alert("Kip has news")'), true, 'it was sent');
    await sleep(3000);
    shot('5-alert');
    const say = (what, file, ...args) => { const o = spawnSync(file, args, { encoding: 'utf8', timeout: 40000 }); console.log(`--- ${what}\n${(o.stdout + o.stderr).slice(-3500)}`); };
    // The runner has the part of macOS that draws alerts turned off.
    const uid = process.getuid();
    say('list', 'sh', '-c', 'launchctl print-disabled gui/$(id -u) | grep -i notif; ls /System/Library/LaunchAgents | grep -i notificationcenter; launchctl list | grep -i notif');
    for (const cmd of [`launchctl enable gui/${uid}/com.apple.notificationcenterui.agent`, `launchctl enable gui/${uid}/com.apple.notificationcenterui`, `launchctl bootstrap gui/${uid} /System/Library/LaunchAgents/com.apple.notificationcenterui.plist`, `launchctl kickstart -k gui/${uid}/com.apple.notificationcenterui.agent`]) say(cmd, 'sh', '-c', cmd);
    await sleep(5000);
    console.log(`first: ${alerts()}`);
    say('allow', 'osascript', '-e', `tell application "System Events" to tell (first process whose bundle identifier is "com.apple.notificationcenterui")
      repeat with w in windows
        repeat with e in (entire contents of w)
          try
            repeat with a in (actions of e)
              if (description of a as text) contains "Allow" or (name of a as text) contains "Name:Allow" then
                perform a
                return "allowed"
              end if
            end repeat
            if (role of e as text) is "AXButton" and ((name of e as text) is "Allow" or (description of e as text) is "Allow") then
              click e
              return "allowed by its button"
            end if
          end try
        end repeat
      end repeat
      return "nothing to allow"
    end tell`);
    await sleep(2000);
    await inPolyKit('closeTest.alert("Kip has more news")');
    await sleep(2500);
    shot('6-alert');
    console.log(`second: ${alerts()}`);
    await until('the alert', () => pressAlert('Kip has') === 'pressed', 10000);
    await until('the addon to hear of it', () => inPolyKit('closeTest.clicked'), 10000);
    await until('the window', isShown, 10000);
    assert.equal(mainPid(), pid);
    assert.equal(await inPolyKit('!document.getElementById("view-tasks").classList.contains("hidden")'), true, 'on the page the addon chose');
  },

  'it stays in the background, and "Stop Running in Background" in the Dock ends it': async () => {
    let { pid } = await open();
    askToQuit(pid);
    pid = await assertInBackground(pid);
    if (SHOWS_BACKGROUND) {
      await sleep(35000); // macOS looks again after 31 seconds
      assert.equal(mainPid(), pid);
      dockMenu('PolyKit', STOP);
    } else {
      askToQuit(pid);
    }
    await assertGone();
    assert.equal(await mcpAnswers(), false);
    shot('4-stopped');
  },

  'with background running off, quitting ends it': async () => {
    const { pid } = await open();
    const saved = await inPolyKit('window.polykit.settings.save({ close_to_tray: false })');
    assert.equal(saved.close_to_tray, false);
    askToQuit(pid);
    await assertGone();
  },

  'with background running off, closing the window ends it': async () => {
    await open({ close_to_tray: false });
    await closeWindow();
    await assertGone();
  },

  'a game stops and saves when the window closes and when PolyKit quits, and does not come back by itself': async () => {
    const play = async () => {
      await until('the test addon', () => inPolyKit('Boolean(window.closeTest)'), 15000);
      await inPolyKit('closeTest.play()');
      assert.equal(await inPolyKit('closeTest.playing()'), true);
    };
    const stopped = async () => {
      await until('the test addon', () => inPolyKit('Boolean(window.closeTest)'), 15000);
      assert.deepEqual([await inPolyKit('closeTest.playing()'), await inPolyKit('closeTest.saved()')], [false, 'window']);
    };
    let { pid } = await open();
    await play();
    await closeWindow();
    await until('the window to close', async () => !(await isShown()), 10000);
    await stopped();
    run('open', '-a', APP);
    await until('the window to come back', isShown, 10000);
    await stopped();
    await play();
    askToQuit(pid);
    pid = await assertInBackground(pid);
    await stopped();
    run('open', '-a', APP);
    pid = await assertOpen(pid);
    await stopped();
  },

  'a restart from Settings opens one PolyKit, which quits to the background like any other': async () => {
    let { pid } = await open();
    await inPolyKit('void window.polykit.settings.restart()');
    pid = await assertOpen(pid);
    askToQuit(pid);
    await assertInBackground(pid);
  },

  'asked to end by the system, it ends': async () => {
    const { pid } = await open();
    process.kill(pid, 'SIGTERM');
    await assertGone();
  },
};

async function main() {
  if (process.platform !== 'darwin' || !process.env.CI) throw new Error('This test replaces /Applications/PolyKit.app, so it only runs on a Mac in GitHub Actions.');
  console.log(`[quit test] macOS ${run('sw_vers', '-productVersion')}`);
  await killAll(`${APP}/Contents/`);
  fs.rmSync(APP, { recursive: true, force: true });
  run('ditto', BUILT, APP);
  for (const [title, check] of Object.entries(scenarios).filter(([name]) => !process.env.POLYKIT_ONLY || new RegExp(process.env.POLYKIT_ONLY).test(name))) {
    try {
      await check();
    } catch (err) {
      console.log(`[quit test] FAILED: ${title}`);
      console.log(`  processes:\n${everyProcess().map((p) => command(p).slice(0, 260)).join('\n') || 'none'}\n  macOS says: ${JSON.stringify(appRecords(BUNDLE_ID))}`);
      console.log(`  pages: ${await fetch(`http://127.0.0.1:${debugPort()}/json`, { signal: AbortSignal.timeout(2000) }).then((res) => res.text(), String)}`);
      const log = path.join(lastDataDir, 'logs', 'main.log');
      if (fs.existsSync(log)) console.log(fs.readFileSync(log, 'utf8').slice(-4000));
      if (mainPid()) console.log(describeStuck(mainPid()));
      shot('failed');
      throw err;
    } finally {
      await killAll(`${APP}/Contents/`);
    }
    console.log(`[quit test] ok: ${title}`);
  }
  fs.rmSync(APP, { recursive: true, force: true });
}

main().then(() => process.exit(0), (err) => {
  console.error(err);
  process.exit(1);
});
