const test = require('node:test');
const { EXPECTED_MCP_TOOL_COUNT, EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const osIntegration = require('../../src/services/osIntegration');
const configStore = require('../../src/services/configStore');
const deskCompanion = require('../../src/renderer/deskCompanion');
const { createElectronMockHarness } = require('../e2e/helpers/electronRunner');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function makeTempDir(prefix = 'polykit-m10-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('osIntegration: macOS push notifications handle show, failed, silent drop & Windows icon path cleanly', async () => {
  const activeSet = new Set();

  // 1. macOS Notification 'show' succeeds -> no osascript duplicate
  let osascriptCalls = 0;
  class ShowOkNotification {
    constructor(opts) {
      this.opts = opts;
      this.handlers = new Map();
    }
    static isSupported() {
      return true;
    }
    on(ev, fn) {
      this.handlers.set(ev, fn);
    }
    show() {
      setImmediate(() => this.handlers.get('show')?.());
    }
  }
  const okRes = osIntegration.sendDesktopNotification({
    title: 'PolyKit Alert',
    body: 'Deadline soon',
    icon: { fake: true },
    Notification: ShowOkNotification,
    platform: 'darwin',
    execFileFn: () => {
      osascriptCalls += 1;
    },
    fallbackDelayMs: 60,
    isSmokeMode: false,
    activeSet,
  });
  const okOutcome = await okRes.promise;
  assert.equal(okOutcome.ok, true);
  assert.equal(okOutcome.method, 'electron');
  assert.equal(osascriptCalls, 0);

  // 2. macOS Notification 'failed' -> triggers osascript fallback via argv
  const osascriptInvocations = [];
  class FailedNotification {
    constructor(opts) {
      this.opts = opts;
      this.handlers = new Map();
    }
    static isSupported() {
      return true;
    }
    on(ev, fn) {
      this.handlers.set(ev, fn);
    }
    show() {
      setImmediate(() => this.handlers.get('failed')?.({}, 'denied'));
    }
  }
  const failRes = osIntegration.sendDesktopNotification({
    title: 'PolyKit "Exam" $Alert',
    body: 'Line 1\nLine 2',
    Notification: FailedNotification,
    platform: 'darwin',
    execFileFn: (cmd, args, opts, cb) => {
      osascriptInvocations.push({ cmd, args, opts });
      cb(null);
    },
    fallbackDelayMs: 60,
    isSmokeMode: false,
    activeSet,
  });
  const failOutcome = await failRes.promise;
  assert.equal(failOutcome.ok, true);
  assert.equal(failOutcome.method, 'darwin-osascript');
  assert.equal(osascriptInvocations.length, 1);
  assert.equal(osascriptInvocations[0].cmd, 'osascript');
  assert.equal(osascriptInvocations[0].args.includes('PolyKit "Exam" $Alert'), true);

  // 3. macOS silent drop (no 'show' before fallbackDelayMs) -> triggers osascript fallback
  let silentFallbackCalls = 0;
  class SilentDropNotification {
    static isSupported() {
      return true;
    }
    on() {}
    show() {}
  }
  const dropRes = osIntegration.sendDesktopNotification({
    title: 'Silent Drop',
    body: 'Test body',
    silent: true,
    Notification: SilentDropNotification,
    platform: 'darwin',
    execFileFn: (cmd, args, opts, cb) => {
      silentFallbackCalls += 1;
      assert.equal(args[args.length - 1], '1');
      cb(null);
    },
    fallbackDelayMs: 50,
    isSmokeMode: false,
    activeSet,
  });
  const dropOutcome = await dropRes.promise;
  assert.equal(dropOutcome.ok, true);
  assert.equal(dropOutcome.method, 'darwin-osascript');
  assert.equal(silentFallbackCalls, 1);

  // 4. Windows Notification passes icon and never calls osascript
  let winOsascriptCalls = 0;
  let capturedOpts = null;
  class WinNotification {
    constructor(opts) {
      capturedOpts = opts;
    }
    static isSupported() {
      return true;
    }
    on() {}
    show() {}
  }
  const winIcon = { isWinIcon: true };
  const winRes = osIntegration.sendDesktopNotification({
    title: 'Win Alert',
    body: 'Class in 10m',
    icon: winIcon,
    Notification: WinNotification,
    platform: 'win32',
    execFileFn: () => {
      winOsascriptCalls += 1;
    },
    isSmokeMode: false,
    activeSet,
  });
  const winOutcome = await winRes.promise;
  assert.equal(winOutcome.ok, true);
  assert.equal(winOutcome.method, 'electron');
  assert.equal(capturedOpts.icon, winIcon);
  assert.equal(winOsascriptCalls, 0);
});

test('osIntegration: macOS LaunchAgent fallback + SMAppService + Windows login item autostart', () => {
  const tmp = makeTempDir('polykit-auto-');
  try {
    // 1. macOS unsigned/unregistered SMAppService falls back to LaunchAgent plist
    const mockMacAppNoReg = {
      setLoginItemSettings() {},
      getLoginItemSettings: () => ({ openAtLogin: false, status: 'not-registered' }),
    };
    const enabledRes = osIntegration.applyAutostart(true, {
      app: mockMacAppNoReg,
      platform: 'darwin',
      execPath: '/Applications/PolyKit.app/Contents/MacOS/PolyKit',
      isPackaged: true,
      rootDir: REPO_ROOT,
      homedir: tmp,
      isSmokeMode: false,
    });
    assert.equal(enabledRes.enabled, true);
    assert.equal(enabledRes.osOpenAtLogin, true);
    assert.equal(enabledRes.method, 'darwin-launch-agent');
    const plistPath = osIntegration.getLaunchAgentPath(tmp);
    assert.equal(fs.existsSync(plistPath), true);
    const plistContent = fs.readFileSync(plistPath, 'utf8');
    assert.equal(plistContent.includes('app.polykit.desktop'), true);
    assert.equal(plistContent.includes('/usr/bin/open'), true);
    assert.equal(plistContent.includes('/Applications/PolyKit.app'), true);
    assert.equal(plistContent.includes('<key>RunAtLoad</key>'), true);

    const stateCheck = osIntegration.getAutostartState(true, {
      app: mockMacAppNoReg,
      platform: 'darwin',
      homedir: tmp,
      isSmokeMode: false,
    });
    assert.equal(stateCheck.osOpenAtLogin, true);
    assert.equal(stateCheck.method, 'darwin-launch-agent');

    // 2. macOS disable removes LaunchAgent plist cleanly
    const disabledRes = osIntegration.applyAutostart(false, {
      app: mockMacAppNoReg,
      platform: 'darwin',
      homedir: tmp,
      isSmokeMode: false,
    });
    assert.equal(disabledRes.enabled, false);
    assert.equal(disabledRes.osOpenAtLogin, false);
    assert.equal(fs.existsSync(plistPath), false);

    // 3. macOS native SMAppService active cleans up redundant plist
    fs.mkdirSync(path.dirname(plistPath), { recursive: true });
    fs.writeFileSync(plistPath, 'stale', 'utf8');
    const mockMacAppReg = {
      setLoginItemSettings() {},
      getLoginItemSettings: () => ({ openAtLogin: true, status: 'enabled' }),
    };
    const nativeRes = osIntegration.applyAutostart(true, {
      app: mockMacAppReg,
      platform: 'darwin',
      execPath: '/Applications/PolyKit.app/Contents/MacOS/PolyKit',
      isPackaged: true,
      homedir: tmp,
      isSmokeMode: false,
    });
    assert.equal(nativeRes.method, 'darwin-login-item');
    assert.equal(fs.existsSync(plistPath), false);

    // 4. Windows setLoginItemSettings & getLoginItemSettings use explicit path and args
    let winLoginSettings = null;
    const mockWinApp = {
      setLoginItemSettings(s) {
        winLoginSettings = s;
      },
      getLoginItemSettings(q) {
        assert.equal(q.path, 'C:\\Apps\\PolyKit\\PolyKit.exe');
        assert.deepEqual(q.args, []);
        return { openAtLogin: Boolean(winLoginSettings?.openAtLogin) };
      },
    };
    const winEnable = osIntegration.applyAutostart(true, {
      app: mockWinApp,
      platform: 'win32',
      execPath: 'C:\\Apps\\PolyKit\\PolyKit.exe',
      isPackaged: true,
      rootDir: REPO_ROOT,
      isSmokeMode: false,
    });
    assert.equal(winEnable.method, 'win32-login-item');
    assert.equal(winEnable.osOpenAtLogin, true);
    assert.equal(winLoginSettings.openAtLogin, true);
    assert.equal(winLoginSettings.path, 'C:\\Apps\\PolyKit\\PolyKit.exe');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Main/Packaging macOS alert metadata, background lifecycle & notifier:send IPC', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.build?.mac?.extendInfo?.NSUserNotificationAlertStyle, 'alert');

  const installerDir = path.join(REPO_ROOT, 'build', 'win-installer', 'src');
  const installerCs = fs.readdirSync(installerDir)
    .filter((name) => name.endsWith('.cs'))
    .map((name) => fs.readFileSync(path.join(installerDir, name), 'utf8'))
    .join('\n');
  assert.equal(installerCs.includes('TrySetShortcutAppUserModelId'), true);
  assert.equal(installerCs.includes('app.polykit.desktop'), true);

  const mainSrc = readSourceGroup('main');
  const windowClosedBlock = mainSrc.match(/app\.on\('window-all-closed'[\s\S]*?\}\);/);
  assert.ok(windowClosedBlock);
  assert.equal(windowClosedBlock[0].indexOf("process.platform !== 'darwin'") < windowClosedBlock[0].indexOf('notifier.stop()'), true);

  const tmp = makeTempDir('polykit-m10-ipc-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;
  const harness = createElectronMockHarness({ dataDir: tmp, platform: 'darwin' });
  try {
    const api = harness.loadPreload();
    assert.equal(typeof api.notifier.send, 'function');
    assert.equal(typeof api.topbar.onPomodoro, 'function');
    harness.loadMain();

    const sendRes = await harness.invokeIpc('notifier:send', {
      title: 'Pomodoro Done',
      body: 'Take a 5m break',
    });
    assert.equal(sendRes.success, true);
    assert.equal(harness.notifications.length >= 1, true);
  } finally {
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    harness.restore();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('configStore persists and clamps Pomodoro settings cleanly without clobbering autostart or study', () => {
  const tmp = makeTempDir('polykit-pomo-cfg-');
  try {
    const store = configStore.createConfigStore({ dataDir: tmp, safeStorage: null });
    const def = store.loadConfig();
    assert.equal(def.pomodoro.focus_minutes, 25);
    assert.equal(def.pomodoro.short_break_minutes, 5);
    assert.equal(def.pomodoro.long_break_minutes, 15);
    assert.equal(def.pomodoro.cycles_before_long_break, 4);
    assert.equal(def.pomodoro.alert_sound, 'marimba');
    assert.equal(def.pomodoro.alert_volume, 80);
    assert.equal(def.pomodoro.desktop_notification, true);

    store.saveConfig({ autostart: true });
    const saved = store.saveConfig({
      pomodoro: {
        focus_minutes: 50,
        short_break_minutes: 10,
        long_break_minutes: 25,
        cycles_before_long_break: 3,
        alert_sound: 'gong',
        auto_start_focus: true,
      },
    });
    assert.equal(saved.autostart, true);
    assert.equal(saved.pomodoro.focus_minutes, 50);
    assert.equal(saved.pomodoro.short_break_minutes, 10);
    assert.equal(saved.pomodoro.long_break_minutes, 25);
    assert.equal(saved.pomodoro.cycles_before_long_break, 3);
    assert.equal(saved.pomodoro.alert_sound, 'gong');
    assert.equal(saved.pomodoro.auto_start_focus, true);

    const clamped = store.saveConfig({
      pomodoro: { focus_minutes: 999, short_break_minutes: 0, alert_sound: 'invalid' },
    });
    assert.equal(clamped.pomodoro.focus_minutes, 180);
    assert.equal(clamped.pomodoro.short_break_minutes, 1);
    assert.equal(clamped.pomodoro.alert_sound, 'gong');

    assert.equal(store.saveConfig({ pomodoro: { alert_sound: 'bell' } }).pomodoro.alert_sound, 'marimba', 'the old bell is the marimba');
    assert.equal(store.saveConfig({ pomodoro: { alert_volume: 250 } }).pomodoro.alert_volume, 100);
    assert.equal(store.saveConfig({ pomodoro: { alert_volume: 0 } }).pomodoro.alert_volume, 0);
    assert.equal(store.saveConfig({ pomodoro: { alert_volume: 'loud' } }).pomodoro.alert_volume, 0, 'junk keeps the last value');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Kip companion adds 100+ new zero-em-dash messages, 20+ new expressions, and context resolution', () => {
  const stats = deskCompanion.getMessageCatalogStats();
  assert.equal(stats.total >= 295, true, `Expected >= 295 unique messages (100+ new), got ${stats.total}`);
  assert.equal(stats.emDashCount, 0, 'All Kip messages must contain zero em dashes or en dashes');

  const expressions = deskCompanion.getExpressionCatalog();
  assert.equal(expressions.length >= 31, true, `Expected >= 31 total expressions (20+ new), got ${expressions.length}`);

  const renderedSvgs = new Set();
  for (const expr of expressions) {
    const svg = deskCompanion.buildCompanionSceneSvg({ mood: expr, vibe: 'study', lampOn: true, weather: 'rain' });
    assert.equal(svg.includes('<svg'), true, `Expression ${expr} failed to render SVG`);
    renderedSvgs.add(svg);
  }
  assert.equal(renderedSvgs.size, expressions.length, 'Each Kip expression should render distinct screen SVG');

  // Context resolution checks
  const focusExpr = deskCompanion.resolveExpression({ pomodoro: { active: true, paused: false, phase: 'focus' } }, {});
  assert.equal(focusExpr.expression, 'pomodoro_focus');
  const breakExpr = deskCompanion.resolveExpression({ pomodoro: { active: true, paused: false, phase: 'short_break' } }, {});
  assert.equal(breakExpr.expression, 'pomodoro_break');
  const alertSig = deskCompanion.resolveExpression({
    addonSignals: [{ priority: 'alert', expression: 'addon_alert', label: 'Heads Up', pillTone: 'pill-urgent', lines: ['Addon alert line.'] }],
  }, {});
  assert.equal(alertSig.expression, 'addon_alert');
  const streakExpr = deskCompanion.resolveExpression({ streakDays: 5 }, {});
  assert.equal(streakExpr.expression, 'streak_fire');
  const wkndExpr = deskCompanion.resolveExpression({ isWeekend: true, hr: 19 }, {});
  assert.equal(wkndExpr.expression, 'weekend_shades');

  // Ensure context messages built with full context have zero em dashes
  const ctxMsgs = deskCompanion.buildContextMessages({
    pomodoro: { active: true, phase: 'focus', cycle: 2, totalCycles: 4, timeText: '18:20', label: 'IT7001' },
    streakDays: 4,
    unreadMessages: 2,
    dueCards: 10,
    hr: 9,
    isWeekend: true,
    dayName: 'Friday',
  });
  assert.equal(ctxMsgs.length >= 10, true);
  for (const m of ctxMsgs) {
    assert.equal(/[\u2014\u2013]/.test(m), false, `Found em/en dash in generated message: ${m}`);
  }
});

test('Renderer contracts: Kip responsiveness, Topbar Pomodoro + Refresh icon, Spotlight & shortcut', () => {
  const html = readSourceGroup('html');
  const css = readSourceGroup('styles');
  const appJs = readSourceGroup('renderer');
  const topbarJs = fs.readFileSync(path.join(REPO_ROOT, 'src', 'main', 'topbar.js'), 'utf8');

  // 1. Kip widget container-query responsiveness
  assert.equal(css.includes('container-name: kipcard'), true);
  assert.equal(css.includes('@container kipcard'), true);
  assert.equal(css.includes('flex-wrap: wrap'), true);

  // 2. Topbar Sync All text button replaced by Pomodoro timer + Refresh icon button with hover detail
  assert.equal(html.includes('>Sync All</button>'), false);
  assert.equal(html.includes('id="btn-pomodoro"'), true);
  assert.equal(html.includes('id="btn-sync-all"'), true);
  assert.equal(html.includes('id="sync-hover-detail"'), true);
  assert.equal(html.includes('id="pomo-hover-detail"'), true);
  assert.equal(html.includes('id="pomodoro-sheet"'), true);
  // The Help key cards are drawn from the docs pages now (welcome page, 'Keys worth learning first').
  assert.equal(fs.readFileSync(path.join(__dirname, '../../src/renderer/features/help/pages/start.js'), 'utf8').includes("'help-key-pomodoro'"), true);

  // 3. Red focus & green break ticking border classes
  assert.equal(css.includes('.btn-toolbar-pomo.is-pomo-focus'), true);
  assert.equal(css.includes('.btn-toolbar-pomo.is-pomo-break'), true);
  assert.equal(css.includes('@keyframes pomo-tick-red'), true);
  assert.equal(css.includes('@keyframes pomo-tick-green'), true);

  // 4. Keyboard shortcut Mod+Shift+P & Spotlight integration
  assert.equal(appJs.includes("'study.pomodoro': () =>"), true);
  assert.equal(appJs.includes('Pomodoro Focus Timer'), true);
  assert.equal(appJs.includes('openPomodoroSheet'), true);
  assert.equal(topbarJs.includes("item('Pomodoro Timer', 'study.pomodoro'"), true);
});

test('Windows & macOS background close-to-tray config, main process behavior & OS-gated Settings UI', async () => {
  const tmp = makeTempDir('polykit-winbg-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;
  const harness = createElectronMockHarness({ dataDir: tmp, platform: 'win32' });

  try {
    const mainMod = harness.loadMain();
    assert.equal(typeof mainMod.shouldMinimizeToTrayOnClose, 'function');
    assert.equal(mainMod.shouldMinimizeToTrayOnClose({ close_to_tray: true }, 'win32'), true);
    assert.equal(mainMod.shouldMinimizeToTrayOnClose({ close_to_tray: false }, 'win32'), false);
    assert.equal(mainMod.shouldMinimizeToTrayOnClose({ close_to_tray: true }, 'darwin'), true);
    assert.equal(mainMod.shouldMinimizeToTrayOnClose({ close_to_tray: false }, 'darwin'), false);

    const safeDef = await harness.invokeIpc('settings:get');
    assert.equal(safeDef.close_to_tray, true);
    assert.equal(safeDef.autostart, true);
    assert.equal(safeDef.arcade_fullscreen, true);

    const updated = await harness.invokeIpc('settings:save', { close_to_tray: false, arcade_fullscreen: false });
    assert.equal(updated.close_to_tray, false);
    assert.equal(updated.arcade_fullscreen, false);

    const store = configStore.createConfigStore({ dataDir: tmp });
    assert.equal(store.loadConfig().close_to_tray, false);
    assert.equal(store.loadConfig().arcade_fullscreen, false);
    const savedBack = store.saveConfig({ close_to_tray: true, arcade_fullscreen: true });
    assert.equal(savedBack.close_to_tray, true);
    assert.equal(savedBack.arcade_fullscreen, true);

    // Settings UI contracts: Background keep-alive offered on Windows and macOS, with OS-specific wording
    const html = readSourceGroup('html');
    const appJs = readSourceGroup('renderer');
    assert.equal(html.includes('id="settings-win-bg-row"'), true);
    assert.equal(html.includes('id="set-close-to-tray"'), true);
    assert.equal(html.includes('id="settings-arcade-fs-row"'), true);
    assert.equal(html.includes('id="set-arcade-fullscreen"'), true);
    assert.equal(appJs.includes('syncBackgroundSettingRow'), true);
    assert.equal(appJs.includes("const supported = !plat || plat === 'win32' || plat === 'darwin';"), true);
    assert.equal(appJs.includes('only Quit in its menu bar menu stops it'), true);
    assert.equal(appJs.includes('polykit_pomodoro_runtime_v1'), true);
    assert.equal(appJs.includes('savePomodoroRuntimeState'), true);
    assert.equal(appJs.includes('restorePomodoroRuntimeState'), true);
    assert.equal(appJs.includes('visibilitychange'), true);
  } finally {
    harness.restore();
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function parseMcpBody(rawText, contentType) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('text/event-stream')) {
    const lines = String(rawText || '')
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    return JSON.parse(lines[lines.length - 1]);
  }
  return JSON.parse(String(rawText || '{}'));
}

test('Windows single-instance fast restore, unthrottled background ticking & live background MCP AI integration', async () => {
  const tmp1 = makeTempDir('polykit-si-locked-');
  const tmp2 = makeTempDir('polykit-si-bg-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;

  // 1. Duplicate launch exits immediately without creating any BrowserWindow
  process.env.POLYKIT_DATA_DIR = tmp1;
  const dupHarness = createElectronMockHarness({
    dataDir: tmp1,
    platform: 'win32',
    singleInstanceLock: false,
  });
  try {
    const dupMod = dupHarness.loadMain();
    assert.equal(dupMod.gotSingleInstanceLock, false);
    assert.equal(dupHarness.quitCount, 1);
    assert.equal(dupHarness.createdWindows.length, 0);
  } finally {
    dupHarness.restore();
    fs.rmSync(tmp1, { recursive: true, force: true });
  }

  // 2. Primary background instance hides on close, keeps MCP AI server live, and restores instantly on second-instance
  const freePort = await getFreePort();
  process.env.POLYKIT_DATA_DIR = tmp2;
  const store = configStore.createConfigStore({ dataDir: tmp2, safeStorage: null });
  store.saveConfig({
    close_to_tray: true,
    mcp: { enabled: true, port: freePort, token: 'pk_test_bg_token_123456' },
  });

  const harness = createElectronMockHarness({
    dataDir: tmp2,
    platform: 'win32',
    singleInstanceLock: true,
  });
  let mainMod = null;
  try {
    mainMod = harness.loadMain();
    assert.equal(mainMod.gotSingleInstanceLock, true);

    const win = mainMod.createWindow();
    assert.equal(harness.createdWindows.length, 1);
    assert.equal(win.options.webPreferences.backgroundThrottling, false);

    const mcpStatus = await mainMod.syncEmbeddedMcpServer();
    assert.equal(mcpStatus.running, true);
    assert.equal(mainMod.getMcpRuntimeStatus().running, true);

    // Simulate user clicking window Close -> hides to Windows tray without destroying window or stopping MCP
    win.close();
    assert.equal(win.closed, false);
    assert.equal(win.hidden, true);
    assert.equal(win.hideCount, 1);
    assert.equal(harness.trayInstances.length >= 1, true);

    // AI / MCP integration must remain fully reachable while PolyKit is running in the background
    const healthRes = await fetch(`http://127.0.0.1:${mcpStatus.port}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);

    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${mcpStatus.token}`,
    };
    const initRes = await fetch(mcpStatus.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'polykit-bg-test', version: '1.0.0' },
        },
      }),
    });
    assert.equal(initRes.status, 200);
    parseMcpBody(await initRes.text(), initRes.headers.get('content-type'));

    const toolsRes = await fetch(mcpStatus.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      }),
    });
    assert.equal(toolsRes.status, 200);
    const toolsPayload = parseMcpBody(await toolsRes.text(), toolsRes.headers.get('content-type'));
    assert.equal(toolsPayload.result?.tools?.length, EXPECTED_MCP_TOOL_COUNT);

    // Reopening the app signals 'second-instance' and restores the existing hidden window cleanly
    harness.emitAppEvent('second-instance');
    assert.equal(harness.createdWindows.length, 1);
    assert.equal(win.hidden, false);
    assert.equal(win.showCount >= 1, true);
    assert.equal(win.moveTopCount >= 1, true);
    assert.equal(win.focused, true);
  } finally {
    harness.emitAppEvent('will-quit');
    if (mainMod && typeof mainMod.stopEmbeddedMcpServer === 'function') {
      await mainMod.stopEmbeddedMcpServer().catch(() => {});
    }
    harness.restore();
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp2, { recursive: true, force: true });
  }
});
