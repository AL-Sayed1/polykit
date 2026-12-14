const test = require('node:test');
const { EXPECTED_MCP_TOOL_COUNT, EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createElectronMockHarness } = require('../e2e/helpers/electronRunner');

function makeTempDir(prefix = 'polykit-m2-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('topbar.js formats titles, builds menus, and guards non-darwin platforms', () => {
  const tmp = makeTempDir();
  const harness = createElectronMockHarness({ dataDir: tmp, platform: 'darwin' });
  try {
    const topbar = harness.loadModule('src/main/topbar.js');

    assert.equal(topbar.formatTopbarTitle(null), 'PolyKit');
    assert.equal(topbar.formatTopbarTitle({ show_next_event: false, nextClass: { label: 'IT 6011' } }), 'PolyKit');
    assert.equal(topbar.formatTopbarTitle({ show_next_event: true, nextClass: { course: 'IT 6011', time: '10:00' } }), 'IT 6011 · 10:00');

    const longLabel = 'X'.repeat(140);
    const truncated = topbar.formatTopbarTitle({ show_next_event: true, nextClass: { label: longLabel } });
    assert.ok(truncated.length <= 60);
    assert.ok(truncated.endsWith('…'));

    const actionsLog = [];
    const menuTpl = topbar.buildTopbarMenuTemplate(
      { nextClass: { course: 'IT 6011', time: '10:00' } },
      {
        openApp: () => actionsLog.push('openApp'),
        navigate: (v) => actionsLog.push(`nav:${v}`),
        refreshPortals: () => actionsLog.push('refresh'),
        openExternalLink: (u) => actionsLog.push(`link:${u}`),
        addonMenuItems: () => [
          { label: 'Campus view', view: 'campus-view', where: 'tray' },
          { label: 'Campus site', url: 'https://campus.example.edu', where: 'both' },
          { label: 'Bad scheme', url: 'javascript:alert(1)' },
          { label: 'Menu only', view: 'menu-only', where: 'menu' },
        ],
        quit: () => actionsLog.push('quit'),
      }
    );
    menuTpl.filter((x) => typeof x.click === 'function').forEach((x) => x.click());
    assert.deepEqual(actionsLog, [
      'openApp',
      'nav:dashboard',
      'nav:campus-view',
      'refresh',
      'link:https://campus.example.edu',
      'nav:settings',
      'quit',
    ]);

    const mgr = topbar.createTopbarManager({
      app: harness.electronMock.app,
      Tray: harness.electronMock.Tray,
      Menu: harness.electronMock.Menu,
      nativeImage: harness.electronMock.nativeImage,
      iconPath: '',
      onAction: () => {},
    });
    assert.equal(mgr.isSupported, true);
    assert.equal(harness.trayInstances.length, 1);

    mgr.updateSummary({ show_next_event: true, nextDeadline: { title: 'Sprint 1', hoursLeft: 4.5 } });
    assert.equal(harness.trayInstances.length, 1);
    assert.match(harness.trayInstances[0].title, /Sprint 1/);

    mgr.setEnabled(false);
    assert.equal(harness.trayInstances[0].destroyed, true);
    mgr.setEnabled(true);
    assert.equal(harness.trayInstances.length, 2);
    mgr.destroy();
  } finally {
    harness.restore();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('macOS: any quit leaves PolyKit in the menu bar while it keeps running in the background', () => {
  const tmp = makeTempDir();
  const harness = createElectronMockHarness({ dataDir: tmp, platform: 'darwin' });
  try {
    const topbar = harness.loadModule('src/main/topbar.js');
    const appMenu = topbar.buildApplicationMenuTemplate({})[0].submenu;
    assert.equal(appMenu.some((x) => x.role === 'quit'), true);
    assert.equal(appMenu.some((x) => /Cmd\+Q/.test(x.accelerator || '')), false, 'no key is handled on its own');

    const { quitKeepsRunning } = require('../../src/main/tray');
    assert.equal(quitKeepsRunning({}, 'darwin', {}), true);
    assert.equal(quitKeepsRunning({ close_to_tray: false }, 'darwin', {}), false);
    assert.equal(quitKeepsRunning({ topbar: { enabled: false } }, 'darwin', {}), false, 'no menu bar item to stop it from');
    assert.equal(quitKeepsRunning({}, 'win32', {}), false);
    assert.equal(quitKeepsRunning({}, 'darwin', { POLYKIT_E2E: '1' }), false);
    const main = fs.readFileSync(path.join(__dirname, '../../src/main/main.js'), 'utf8');
    assert.match(main, /if \(!isQuitting && quitKeepsRunning\(store\.loadConfig\(\)\)\) \{\s*e\.preventDefault\(\);/);
    assert.match(main, /powerMonitor\?\.on\?\.\('shutdown'/);

    const { quitToMenuBar } = require('../../src/main/tray');
    const calls = [];
    let leave = null;
    const app = { dock: { hide: () => calls.push('dock') } };
    const win = (full) => ({ isFullScreen: () => full, close: () => calls.push('close'), once: (_, fn) => { leave = fn; } });
    quitToMenuBar({ app, win: win(false), kipPanel: { close: () => calls.push('panel') } });
    assert.deepEqual(calls.splice(0), ['panel', 'close', 'dock']);
    quitToMenuBar({ app, win: win(true) });
    assert.deepEqual(calls, ['close'], 'the Dock icon stays until full screen has ended');
    leave();
    assert.deepEqual(calls, ['close', 'dock']);
  } finally {
    harness.restore();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('topbar.js safely no-ops Tray creation on win32', () => {
  const tmp = makeTempDir();
  const harness = createElectronMockHarness({ dataDir: tmp, platform: 'win32' });
  try {
    const topbar = harness.loadModule('src/main/topbar.js');
    const mgr = topbar.createTopbarManager({
      app: harness.electronMock.app,
      Tray: harness.electronMock.Tray,
      Menu: harness.electronMock.Menu,
      nativeImage: harness.electronMock.nativeImage,
      iconPath: '',
    });
    assert.equal(mgr.isSupported, false);
    assert.equal(harness.trayInstances.length, 0);
    mgr.updateSummary({ show_next_event: true, nextClass: { label: 'IT 6011' } });
    assert.equal(harness.trayInstances.length, 0);
    mgr.destroy();
  } finally {
    harness.restore();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('main.js IPC handlers & preload.js window.polykit bridge work with packaged ASAR path resolution', async () => {
  const tmp = makeTempDir();
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;
  const harness = createElectronMockHarness({ dataDir: tmp, platform: 'darwin' });

  try {
    const api = harness.loadPreload();
    for (const key of ['platform', 'window', 'settings', 'theme', 'moodle', 'schedule', 'addons', 'notifier', 'topbar']) {
      assert.ok(api[key] !== undefined, `Missing window.polykit.${key}`);
    }

    const mainMod = harness.loadMain();
    assert.equal(typeof mainMod.resolveMcpScriptPath, 'function');

    // Dev path + IDE/AI app config paths + embedded Streamable HTTP MCP toggle/test
    const devMcp = await harness.invokeIpc('moodle:mcpConfig');
    assert.equal(devMcp.success, true);
    assert.equal(devMcp.enabled, true);
    assert.equal(devMcp.running, true);
    assert.equal(devMcp.turbo_mode, false);

    const turboOn = await harness.invokeIpc('moodle:setMcpSettings', { turbo_mode: true });
    assert.equal(turboOn.turbo_mode, true);
    assert.equal(turboOn.running, true);
    const turboOff = await harness.invokeIpc('moodle:setMcpSettings', { turbo_mode: false });
    assert.equal(turboOff.turbo_mode, false);
    assert.match(devMcp.token, /^pk_mcp_/);
    assert.match(devMcp.http_endpoint, /^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
    assert.match(devMcp.agent_prompt, /@PolyKit/);
    assert.match(devMcp.agent_prompt, /Streamable HTTP/);
    assert.match(devMcp.agent_prompt, /mcp-remote/);
    assert.match(devMcp.agent_prompt, /supports Streamable HTTP MCP servers natively/);
    assert.match(devMcp.agent_prompt, /cannot connect to local \(127\.0\.0\.1\) MCP servers/);
    assert.match(devMcp.agent_prompt, /cannot write persistent configuration from this chat/);
    assert.match(devMcp.agent_prompt, new RegExp(`"Authorization": "Bearer ${devMcp.token}"`));
    assert.match(devMcp.agent_prompt, /"url": "http:\/\/127\.0\.0\.1:\d+\/mcp"/);
    assert.match(devMcp.agent_prompt, /"command": "npx"/);
    assert.ok(devMcp.mcp_remote_json?.mcpServers?.polykit);
    assert.ok(devMcp.mcp_script.endsWith(path.join('src', 'mcp', 'mcpServer.js')));
    assert.ok(devMcp.antigravity_config_path.endsWith(path.join('.gemini', 'config', 'mcp_config.json')));
    assert.ok(devMcp.vscode_user_config_path.endsWith('mcp.json'));
    assert.ok(devMcp.claude_desktop_config_path.endsWith('claude_desktop_config.json'));
    assert.ok(devMcp.codex_config_path.endsWith(path.join('.codex', 'config.toml')));
    assert.match(devMcp.codex_toml, /\[mcp_servers\.polykit\]/);
    assert.match(devMcp.claude_code_cli_cmd, /^claude mcp add polykit -- node /);
    assert.match(devMcp.http_start_cmd, /--http --port \d+$/);
    assert.equal(devMcp.universal_mcp_json?.mcpServers?.polykit?.command, 'node');

    const mcpTest = await harness.invokeIpc('moodle:testMcp');
    assert.equal(mcpTest.success, true);
    assert.equal(mcpTest.toolCount, EXPECTED_MCP_TOOL_COUNT);

    const disabledMcp = await harness.invokeIpc('moodle:setMcpSettings', { enabled: false });
    assert.equal(disabledMcp.enabled, false);
    assert.equal(disabledMcp.running, false);
    assert.equal(disabledMcp.agent_prompt, '');

    const disabledTest = await harness.invokeIpc('moodle:testMcp');
    assert.equal(disabledTest.success, false);
    assert.equal(disabledTest.disabled, true);

    const reenabledMcp = await harness.invokeIpc('moodle:setMcpSettings', { enabled: true, regenerateToken: true });
    assert.equal(reenabledMcp.enabled, true);
    assert.equal(reenabledMcp.running, true);
    assert.notEqual(reenabledMcp.token, devMcp.token);

    // Cleanly stop embedded server before tearing down test harness
    await harness.invokeIpc('moodle:setMcpSettings', { enabled: false });

    // Packaged app.asar.unpacked path
    harness.electronMock.app.isPackaged = true;
    const origRes = process.resourcesPath;
    Object.defineProperty(process, 'resourcesPath', { value: 'C:\\MockResources', configurable: true });
    try {
      const packedPath = mainMod.resolveMcpScriptPath();
      assert.equal(
        packedPath,
        path.join('C:\\MockResources', 'app.asar.unpacked', 'src', 'mcp', 'mcpServer.js')
      );
    } finally {
      harness.electronMock.app.isPackaged = false;
      Object.defineProperty(process, 'resourcesPath', { value: origRes, configurable: true });
    }

    // Theme + Settings + Notifier + Topbar IPCs
    assert.equal(await harness.invokeIpc('theme:set', 'light'), 'light');
    assert.equal(await harness.invokeIpc('theme:get'), 'light');

    const saved = await harness.invokeIpc('settings:save', {
      theme: 'dark',
      notifier: { enabled: true, interval_minutes: 5, thresholds_hours: [72, 12] },
    });
    assert.equal(saved.theme, 'dark');
    assert.equal(saved.notifier.interval_minutes, 15);
    assert.deepEqual(saved.notifier.thresholds_hours, [12, 72]);

    const paths = await harness.invokeIpc('settings:getPaths');
    assert.equal(paths.userDataDir, path.resolve(tmp));

    const addonList = await harness.invokeIpc('addons:list');
    assert.equal(addonList.success, true);
    assert.deepEqual(addonList.addons, []);
    const badInstall = await harness.invokeIpc('addons:install', { name: 'x.zip', data: '' });
    assert.equal(badInstall.success, false);

    const topbarRes = await harness.invokeIpc('topbar:updateSummary', {
      nextClass: { course: 'IT 6011', time: '10:00' },
    });
    assert.equal(topbarRes.success, true);
    assert.equal(harness.trayInstances.length, 1);
  } finally {
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    harness.restore();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
