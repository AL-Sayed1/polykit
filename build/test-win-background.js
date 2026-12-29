'use strict';

// Proves on a real Windows what closing, opening again, quitting, updating and removing do to an installed PolyKit.
// GitHub Actions only: it installs PolyKit for this user, removes it again and stops any PolyKit it finds.
//   node build/test-win-background.js [older Setup.exe]        after a Windows build (npm run build:win)
// POLYKIT_SHOTS=<folder> also saves pictures of the screen.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const { sleep, until, inWindow, loaded } = require('./mac-app-driver');
const { addCloseTestAddon } = require('./close-test-addon');
const { version } = require('../package.json');

const DIST = path.join(__dirname, '..', 'dist');
const SETUP = path.join(DIST, fs.readdirSync(DIST).find((name) => /-Setup\.exe$/.test(name)) || '');
const HOME = path.join(process.env.LOCALAPPDATA, 'Programs', 'PolyKit');
const EXE = path.join(HOME, 'PolyKit.exe');
const MCP_PORT = 7831;
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const APPROVED_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';

const ps = (command) => execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim();
const desk = (...args) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'win-desktop.ps1'), ...args], { encoding: 'utf8' }).trim();
const shot = (name) => process.env.POLYKIT_SHOTS && (fs.mkdirSync(process.env.POLYKIT_SHOTS, { recursive: true }), desk('shot', path.join(process.env.POLYKIT_SHOTS, `${name}.jpg`)));
const isVisible = () => desk('visible') === 'True';
/** PolyKit's processes: [{ pid, main, command }]. Setup is another program. */
function processes() {
  const text = ps("Get-CimInstance Win32_Process -Filter \"Name='PolyKit.exe'\" | ForEach-Object { \"$($_.ProcessId)|$($_.CommandLine)\" }");
  return text.split(/\r?\n/).filter(Boolean).map((line) => {
    const [pid, command = ''] = line.split(/\|(.*)/);
    return { pid: Number(pid), command, main: !command.includes('--type=') };
  });
}
const mainPids = () => processes().filter((p) => p.main).map((p) => p.pid);
const gone = (ms = 12000) => until('every PolyKit process to end', () => !processes().length, ms);
const killAll = async () => { spawnSync('taskkill', ['/F', '/IM', 'PolyKit.exe']); await gone(); };
const mcpAnswers = () => fetch(`http://127.0.0.1:${MCP_PORT}/health`, { signal: AbortSignal.timeout(2000) }).then((res) => res.ok, () => false);

let dataDir = '';
const env = () => ({ ...process.env, POLYKIT_DATA_DIR: dataDir, POLYKIT_UPDATE_FIRST_MS: '3600000' });
const start = (file, ...args) => spawn(file, args, { detached: true, stdio: 'ignore', env: env() }).on('error', (err) => console.log(`  ${err.message}`)).unref();
const debugPort = () => {
  try {
    return Number(fs.readFileSync(path.join(dataDir, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
  } catch {
    return 1;
  }
};
const inPolyKit = (expression) => inWindow(debugPort, expression);
const config = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'));

/** Starts the installed PolyKit with a data folder of its own (or the last one), and waits for its page. */
async function open({ settings = {}, keep = false, args = [] } = {}) {
  await killAll();
  if (!keep) {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-win-'));
    fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ autostart: false, auto_update: false, mcp: { enabled: true, port: MCP_PORT }, ...settings }));
    addCloseTestAddon(dataDir);
  }
  fs.rmSync(path.join(dataDir, 'DevToolsActivePort'), { force: true });
  start(EXE, '--remote-debugging-port=0', ...args);
  await loaded(debugPort);
  await until('the test addon', () => inPolyKit('Boolean(window.closeTest)').catch(() => false), 15000);
  const [pid] = mainPids();
  return pid;
}
const stoppedProperly = () => fs.existsSync(path.join(dataDir, 'stopped-properly'));

async function assertInTray(pid) {
  await until('the window to go', () => !isVisible(), 8000);
  assert.deepEqual(mainPids(), [pid]);
  assert.equal(await inPolyKit('window.polykit.window.isShown()'), false);
  assert.equal(await mcpAnswers(), true, 'the MCP server');
}

/** Runs Setup the way PolyKit's own updater does, and closes it when it has finished. */
async function install(setup) {
  start(setup, '--elevated-install', '--dir', HOME, '--desktop', '0', '--startmenu', '1');
  await until('Setup to finish', () => desk('press', 'Done') === 'pressed', 180000);
  await until('its window to close', () => !ps('Get-Process *Setup* | ForEach-Object Id'), 10000);
  assert.ok(fs.existsSync(EXE), 'PolyKit.exe');
}

const scenarios = {
  'Setup replaces an older PolyKit that waits in the tray': async () => {
    const older = process.argv[2];
    if (!older) return console.log('  no older Setup given');
    await install(path.resolve(older));
    const pid = await open();
    desk('close', 'x');
    await assertInTray(pid);
    await install(SETUP);
    assert.deepEqual(processes(), []);
    return undefined;
  },

  'it is installed, with its name everywhere Windows shows it': async () => {
    if (!fs.existsSync(EXE) || !process.argv[2]) await install(SETUP);
    const info = JSON.parse(ps(`(Get-Item '${EXE}').VersionInfo | Select-Object FileDescription, ProductName, CompanyName, ProductVersion | ConvertTo-Json`));
    console.log(`  Task Manager and Startup read: ${JSON.stringify(info)}`);
    assert.equal(info.FileDescription, 'PolyKit');
    assert.equal(info.ProductName, 'PolyKit');
    assert.equal(info.CompanyName, 'PolyKit Community');
    assert.ok(info.ProductVersion.startsWith(version));
  },

  'the X, Alt+F4 and Close window on the taskbar leave it in the tray; starting it again brings the same one back': async () => {
    const pid = await open();
    for (const how of ['button', 'x', 'taskbar']) {
      await inPolyKit('closeTest.play()');
      assert.equal(await inPolyKit('closeTest.playing()'), true);
      if (how === 'button') await inPolyKit('void window.polykit.window.close()');
      else desk('close', how);
      await assertInTray(pid);
      await until('the game to stop', async () => !(await inPolyKit('closeTest.playing()')), 5000);
      assert.equal(await inPolyKit('closeTest.saved()'), 'window', 'it saved');
      if (how === 'button') {
        await sleep(1500);
        desk('notifications');
        shot('1-first-close');
        desk('notifications');
        assert.equal(config().told_background, true, 'it said that it is still running');
      }
      start(EXE);
      await until('the window to come back', isVisible, 10000);
      await sleep(1500);
      assert.deepEqual(mainPids(), [pid], 'no second copy');
      assert.equal(await inPolyKit('closeTest.playing()'), false, 'the game does not come back by itself');
    }
  },

  'a click on the alert of an addon brings it back from the tray, where the addon wants it': async () => {
    ps("Start-Process 'ms-actioncenter:'; Start-Sleep 4"); // a fresh runner has not started what draws alerts
    desk('notifications');
    const pid = await open();
    desk('close', 'x');
    await assertInTray(pid);
    let seen = '';
    const pressed = () => { seen = desk('alert', 'Kip has news'); return /pressed/.test(seen); };
    assert.equal(await inPolyKit('closeTest.alert("Kip has news")'), true, 'it was sent');
    await sleep(1200);
    shot('2-alert');
    if (!(await until('it to pop up', pressed, 4000).catch(() => false))) {
      console.log(`--- no pop-up\n${seen}\n${desk('windows')}`);
      for (const what of [
        "Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings' -ErrorAction SilentlyContinue | Out-String; Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings' -ErrorAction SilentlyContinue | Out-String; Get-ItemProperty 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer','HKLM:\\Software\\Policies\\Microsoft\\Windows\\Explorer' -ErrorAction SilentlyContinue | Out-String",
        "Get-Process | Where-Object { $_.Name -match 'Shell|Start|Experience' } | ForEach-Object { \"$($_.Name) $($_.Id) $($_.Threads[0].ThreadState) $($_.Threads[0].WaitReason)\" }; query session",
        "Start-Process 'ms-actioncenter:'; Start-Sleep 3; Get-Process ShellExperienceHost -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Name) $($_.Id) $($_.Threads[0].WaitReason)\" }",
      ]) { try { console.log(`--- ${ps(what)}`); } catch (err) { console.log(String(err.stderr || err).slice(0, 600)); } }
      console.log(desk('alert', 'Kip has news'), desk('windows'));
      desk('notifications');
      await sleep(1500);
      shot('3-list');
      await until('the alert', pressed, 10000).catch((err) => { console.log(`${seen}\n${desk('windows')}`); throw err; });
    }
    console.log(`  ${seen}`);
    await until('the addon to hear of it', () => inPolyKit('closeTest.clicked'), 10000);
    await until('the window', isVisible, 10000);
    assert.equal(await inPolyKit('!document.getElementById("view-tasks").classList.contains("hidden")'), true, 'on the page the addon chose');
  },

  'its tray icon opens it on a click and quits it from its menu': async () => {
    const pid = await open();
    desk('close', 'x');
    await assertInTray(pid);
    console.log(`  ${desk('tray', 'open').slice(0, 1500)}`);
    await until('the window to open from the tray', isVisible, 8000);
    desk('close', 'x');
    await assertInTray(pid);
    console.log(`  ${desk('tray', 'menu').split(/\r?\n/)[0]}`);
    shot('2-tray-menu');
    ps("Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait('{ESC}')");
    desk('tray', 'quit');
    await gone();
    assert.equal(stoppedProperly(), true);
  },

  'a reminder comes from the tray': async () => {
    await open();
    const due = new Date(Date.now() + 7200000);
    const two = (n) => String(n).padStart(2, '0');
    const task = { title: 'Hand in the lab', dueDate: `${due.getFullYear()}-${two(due.getMonth() + 1)}-${two(due.getDate())}`, dueTime: `${two(due.getHours())}:${two(due.getMinutes())}` };
    assert.equal((await inPolyKit(`window.polykit.tasks.create(${JSON.stringify(task)})`)).success, true);
    desk('close', 'x');
    const sent = path.join(dataDir, 'notified.json');
    await until('the reminder', () => fs.existsSync(sent) && Object.keys(JSON.parse(fs.readFileSync(sent, 'utf8'))).some((key) => key.startsWith('task:')), 40000);
    desk('notifications');
    shot('3-reminder');
    desk('notifications');
  },

  'with background running off, closing the window ends it': async () => {
    await open({ settings: { close_to_tray: false } });
    await inPolyKit('closeTest.play()');
    desk('close', 'x');
    await gone();
    assert.equal(stoppedProperly(), true);
    await open({ keep: true });
    assert.deepEqual([await inPolyKit('closeTest.saved()'), await inPolyKit('closeTest.playing()')], ['window', false]);
  },

  'signing out and an installer that needs it closed end it, open or in the tray': async () => {
    for (const [inTray, flag] of [[false, '0'], [true, '0'], [true, '1']]) {
      const pid = await open();
      if (inTray) {
        desk('close', 'x');
        await assertInTray(pid);
      }
      assert.match(desk('end-session', flag), /agrees: 1/, 'it never holds Windows up');
      await gone();
      assert.equal(stoppedProperly(), true);
    }
  },

  'it starts with Windows quietly, and a switch turned off in Windows stays off': async () => {
    await open({ settings: { start_hidden: true } });
    assert.equal((await inPolyKit('window.polykit.settings.setAutostart(true)')).success, true);
    const names = ps(`(Get-Item 'Registry::${RUN_KEY}').Property | Where-Object { (Get-ItemProperty 'Registry::${RUN_KEY}').$_ -like '*PolyKit.exe*' }`).split(/\r?\n/).filter(Boolean);
    assert.equal(names.length, 1);
    const [name] = names;
    const value = ps(`(Get-ItemProperty 'Registry::${RUN_KEY}').'${name}'`);
    console.log(`  Windows starts "${name}": ${value}`);
    assert.match(value, /--at-login/);
    const pid = await open({ keep: true, args: ['--at-login'] });
    await sleep(1500);
    await assertInTray(pid);
    // What Task Manager and Settings write when the person turns it off.
    ps(`Set-ItemProperty 'Registry::${APPROVED_KEY}' -Name '${name}' -Type Binary -Value ([byte[]](3,0,0,0,1,2,3,4,5,6,7,8))`);
    await open({ keep: true });
    await sleep(1500);
    const offInWindows = () => ps(`$v = (Get-ItemProperty 'Registry::${APPROVED_KEY}').'${name}'; if ($v) { $v[0] % 2 -eq 1 } else { $false }`) === 'True'; // odd is off
    assert.equal(offInWindows(), true, 'PolyKit does not turn it on again');
    assert.equal((await inPolyKit('window.polykit.settings.getAutostart()')).enabled, false, 'and its Settings show that');
    await inPolyKit('window.polykit.settings.setAutostart(true)');
    assert.equal(offInWindows(), false, 'until the person turns it on there');
    await inPolyKit('window.polykit.settings.setAutostart(false)');
  },

  'an update closes the one in the tray properly': async () => {
    const pid = await open();
    desk('close', 'x');
    await assertInTray(pid);
    await install(SETUP);
    assert.equal(stoppedProperly(), true);
    assert.deepEqual(processes(), []);
  },

  'removing PolyKit closes the one in the tray properly and leaves nothing running or starting': async () => {
    const pid = await open();
    await inPolyKit('window.polykit.settings.setAutostart(true)');
    desk('close', 'x');
    await assertInTray(pid);
    start(path.join(HOME, 'Uninstall PolyKit.exe'), '--uninstall');
    await until('the question', () => desk('press', 'Remove PolyKit') === 'pressed', 30000);
    await until('it to finish', () => desk('press', 'Close') === 'pressed', 60000);
    assert.equal(stoppedProperly(), true);
    assert.deepEqual(processes(), []);
    assert.equal(ps(`(Get-ItemProperty 'Registry::${RUN_KEY}').PSObject.Properties | Where-Object { "$($_.Value)" -like '*PolyKit.exe*' } | ForEach-Object Name`), '');
    await until('its folder to go', () => !fs.existsSync(HOME), 30000);
  },
};

async function main() {
  if (process.platform !== 'win32' || !process.env.CI) throw new Error('This test installs and removes PolyKit, so it only runs on Windows in GitHub Actions.');
  console.log(`[background test] ${os.version()} ${os.release()}`);
  let failed = 0;
  for (const [title, check] of Object.entries(scenarios).filter(([name]) => !process.env.POLYKIT_ONLY || new RegExp(process.env.POLYKIT_ONLY).test(name))) {
    try {
      await check();
      console.log(`[background test] ok: ${title}`);
    } catch (err) {
      failed += 1;
      console.log(`[background test] FAILED: ${title}\n${err.stack}\n  processes: ${JSON.stringify(processes()).slice(0, 1500)}`);
      const log = path.join(dataDir, 'logs', 'main.log');
      if (fs.existsSync(log)) console.log(fs.readFileSync(log, 'utf8').slice(-2000));
      shot(`failed-${failed}`);
    }
  }
  await killAll();
  if (failed) throw new Error(`${failed} of ${Object.keys(scenarios).length} failed`);
}

main().then(() => process.exit(0), (err) => {
  console.error(err);
  process.exit(1);
});
