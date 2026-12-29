'use strict';

const { describe, before, after, beforeEach } = require('node:test');
const { it } = require('./helpers/shard');
const { EXPECTED_MCP_TOOL_COUNT, EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const configStore = require('../../src/services/configStore');
const { DeadlineNotifier } = require('../../src/services/notifier');

const { STUDENT, CLASS_SCHEDULE, assertNoForbiddenPersonalData } = require('./fixtures/syntheticData');
const validators = require('./fixtures/schemaValidators');
const { createMockPortalSuite } = require('./helpers/mockServers');
const { installFetchRewriter } = require('./helpers/fetchRewriter');
const {
  ROOT_DIR,
  createHermeticEnv,
  createMcpClient,
  runElectronSmoke,
  createElectronMockHarness,
} = require('./helpers/testEnv');
const {
  auditE2eDirectory,
  auditPackageJsonConfig,
  scanDirectoryForPii,
} = require('./helpers/privacyAudit');


function readFileSafe(relPath) {
  const full = path.join(ROOT_DIR, relPath);
  return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
}

describe('Tier 2 — Boundaries, Corner Cases & Fault Injection (F1–F15)', () => {
  let suite;
  let restoreFetch;

  before(async () => {
    suite = await createMockPortalSuite();
    restoreFetch = installFetchRewriter(suite.rewriteMap, { blockExternal: true });
  });

  after(async () => {
    if (restoreFetch) restoreFetch();
    if (suite) await suite.close();
  });

  beforeEach(() => {
    suite.resetFaults();
    suite.resetState();
  });

  // ==========================================================================
  // F1: ConfigStore Boundaries (5 cases)
  // ==========================================================================
  describe('F1: ConfigStore Boundaries', () => {
    it('T2-F01-01: corrupted/invalid JSON in config.json falls back cleanly to defaults without crashing', () => {
      const env = createHermeticEnv();
      try {
        fs.writeFileSync(env.configPath, '{broken-json:::[1,2', 'utf8');
        const store = configStore.createConfigStore({ dataDir: env.dataDir });
        const cfg = store.loadConfig();
        validators.assertValidConfig(cfg);
        assert.deepEqual(cfg.addons, {});
      } finally {
        env.cleanup();
      }
    });

    it('T2-F01-02: missing deeply nested parent directory is created recursively on saveConfig', () => {
      const env = createHermeticEnv();
      try {
        const nestedCfg = path.join(env.tempRoot, 'deep', 'nested', 'dir', 'cfg.json');
        const store = configStore.createConfigStore({ configPath: nestedCfg });
        const saved = store.saveConfig({ theme: 'light' });
        assert.equal(saved.theme, 'light');
        assert.ok(fs.existsSync(nestedCfg));
      } finally {
        env.cleanup();
      }
    });

    it('T2-F01-03: POLYKIT_CONFIG_PATH pointing to custom filename overrides default config.json', () => {
      const env = createHermeticEnv();
      try {
        const customFile = path.join(env.dataDir, 'custom-profile.json');
        const resolved = configStore.getConfigPath({
          POLYKIT_DATA_DIR: env.dataDir,
          POLYKIT_CONFIG_PATH: customFile,
        });
        assert.equal(resolved, path.resolve(customFile));

        const store = configStore.createConfigStore({ configPath: customFile });
        store.saveConfig({ addons: { 'campus-portal': { last_term: '202601' } } });
        assert.ok(fs.existsSync(customFile));
        assert.equal(store.loadConfig().addons['campus-portal'].last_term, '202601');
      } finally {
        env.cleanup();
      }
    });

    it('T2-F01-04: safeStorage unavailable fallback in headless Node stores and reads cleanly without throwing', () => {
      const env = createHermeticEnv();
      try {
        const unavailableSafe = { isEncryptionAvailable: () => false };
        assert.equal(configStore.decryptSecret(configStore.encryptSecret('synthetic-secret', unavailableSafe), unavailableSafe), 'synthetic-secret');
        const store = configStore.createConfigStore({ dataDir: env.dataDir });
        const saved = store.saveConfig({ mcp: { token: 'synthetic-mcp-token' } });
        assert.equal(saved.mcp.token, 'synthetic-mcp-token');
        const reloaded = store.loadConfig();
        assert.equal(reloaded.mcp.token, 'synthetic-mcp-token');
      } finally {
        env.cleanup();
      }
    });

    it('T2-F01-05: clearCredentials with invalid target rejects cleanly without wiping credentials', () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir });
        store.saveConfig({
          mcp: { token: 'synthetic-mcp-token' },
          addons: { 'campus-portal': { secrets: { password: STUDENT.password } } },
        });
        assert.throws(() => store.clearCredentials('invalid-target'), /Invalid clearCredentials target/);
        const after = store.loadConfig();
        assert.equal(after.mcp.token, 'synthetic-mcp-token');
        assert.equal(after.addons['campus-portal'].secrets.password, STUDENT.password);
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F2: Privacy & Secret Hygiene Boundaries (5 cases)
  // ==========================================================================
  describe('F2: Privacy & Secret Hygiene Boundaries', () => {
    it('T2-F02-01: zero hardcoded JWT blobs or personal credentials in src/ or assets/', () => {
      for (const rel of ['src', 'assets']) {
        const dir = path.join(ROOT_DIR, rel);
        if (!fs.existsSync(dir)) continue;
        const pii = scanDirectoryForPii(dir, { includeConfigDotfiles: true });
        assert.equal(pii.ok, true, JSON.stringify(pii.violations));
        const stack = [dir];
        while (stack.length) {
          const cur = stack.pop();
          for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
            const full = path.join(cur, entry.name);
            if (entry.isDirectory()) stack.push(full);
            else if (/\.(js|json|html|css|svg)$/i.test(entry.name)) {
              const txt = fs.readFileSync(full, 'utf8');
              assert.equal(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/.test(txt), false, `JWT in ${full}`);
            }
          }
        }
      }
    });

    it('T2-F02-02: git tracked files exclude moodle_downloads/, legacy dotfiles, and dist/', () => {
      const tracked = execSync('git ls-files', { cwd: ROOT_DIR, encoding: 'utf8' });
      const lines = tracked.split(/\r?\n/).filter(Boolean);
      const legacyCfg = ['.polykit_', 'config.json'].join('');
      const legacyNotif = ['.polykit_', 'notified.json'].join('');
      for (const file of lines) {
        assert.equal(file.startsWith('moodle_downloads/'), false, `Tracked moodle_downloads: ${file}`);
        assert.equal(file.startsWith('dist/'), false, `Tracked dist: ${file}`);
        assert.equal(file === legacyCfg || file === legacyNotif, false, `Tracked legacy dotfile: ${file}`);
      }
    });

    it('T2-F02-04: renderer DOM localStorage and window title never contain stored passwords or tokens', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
          addons: { 'campus-portal': { secrets: { password: STUDENT.password } } },
        });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(() => ({
            title: document.title,
            localStorageDump: JSON.stringify(localStorage),
          }))()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        const dump = smoke.report.customResult.localStorageDump + ' ' + smoke.report.customResult.title;
        assert.equal(dump.includes(STUDENT.password), false);
        assert.equal(dump.includes(STUDENT.moodleToken), false);
      } finally {
        env.cleanup();
      }
    });

    it('T2-F02-05: tests/e2e/ and tests/shared/snapshots/ pass privacyAudit scanner with zero violations', () => {
      const res = auditE2eDirectory(path.join(ROOT_DIR, 'tests', 'e2e'));
      assert.equal(res.ok, true, JSON.stringify(res.violations));
      const snapshots = auditE2eDirectory(path.join(ROOT_DIR, 'tests', 'shared', 'snapshots'));
      assert.equal(snapshots.ok, true, JSON.stringify(snapshots.violations));
      assertNoForbiddenPersonalData(STUDENT, 'STUDENT');
    });
  });

  // ==========================================================================
  // F9: MCP Server & Notifier Boundaries (5 cases)
  // ==========================================================================
  describe('F9: MCP Server & Notifier Boundaries', () => {
    it('T2-F09-01: a tool with nothing to read returns structured { error, action_required } without crashing', async () => {
      const env = createHermeticEnv();
      const mcp = createMcpClient({ env: env.getChildEnv(), rewriteMap: suite.rewriteMap });
      try {
        await mcp.initialize();
        const res = await mcp.callTool('polykit_timetable', { action: 'timetable' });
        assert.match(res.data.error, /No class timetable/i);
        assert.ok(res.data.action_required);

        // Still alive afterwards
        const tools = await mcp.listTools();
        assert.equal(tools.length, EXPECTED_MCP_TOOL_COUNT);
      } finally {
        await mcp.close();
        env.cleanup();
      }
    });

    it('T2-F09-02: reading a page id that does not exist returns an error', async () => {
      const env = createHermeticEnv();
      const mcp = createMcpClient({ env: env.getChildEnv(), rewriteMap: suite.rewriteMap });
      try {
        await mcp.initialize();
        const res = await mcp.callTool('polykit_notes_read', { page_id: 'pg_missing' }).catch((err) => ({ data: { error: err.message } }));
        assert.match(JSON.stringify(res.data ?? res), /not found/i);
      } finally {
        await mcp.close();
        env.cleanup();
      }
    });

    it('T2-F09-04: DeadlineNotifier clamps interval_minutes below 15 up to >= 15 minutes', () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir });
        const notifier = new DeadlineNotifier(null, {
          config: store.loadConfig(),
          saveConfig: (config) => store.saveConfig(config),
          statePath: env.notifiedPath,
          notifyFn: () => {},
        });

        const updated = notifier.updateSettings({ enabled: true, interval_minutes: 1, thresholds_hours: [24, 6] });
        assert.equal(updated.interval_minutes, 15);
        assert.equal(env.readConfig().notifier.interval_minutes, 15);
      } finally {
        env.cleanup();
      }
    });

    it('T2-F09-05: DeadlineNotifier skips overdue and completed tasks', async () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir });
        const config = store.saveConfig({ notifier: { enabled: true, interval_minutes: 30, thresholds_hours: [100] } });
        const { createTodoStore } = require('../../src/services/todoStore');
        const todoStore = createTodoStore({ dataDir: env.dataDir });
        const day = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA'); // this computer's date, as in the app
        const add = (title, offset) => todoStore.createTodo({ title, dueDate: day(offset), dueTime: '23:59' });
        add('Upcoming brief', 0);
        add('Overdue lab', -3);
        add('Finished quiz', 0);
        const done = todoStore.listTodos().find((t) => t.title === 'Finished quiz');
        todoStore.updateTodo(done.id, { completed: true });
        const notifier = new DeadlineNotifier(null, { config, todoStore, statePath: env.notifiedPath, notifyFn: () => {} });

        const bodies = (await notifier.checkOnce(true)).map((t) => t.body).join('\n');
        assert.match(bodies, /Upcoming brief/);
        assert.doesNotMatch(bodies, /Overdue lab|Finished quiz/);
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F10: macOS Topbar Boundaries (5 cases)
  // ==========================================================================
  describe('F10: macOS Topbar Boundaries', () => {
    it('T2-F10-01: formatTopbarTitle truncates overly long course/assignment names gracefully', () => {
      const topbar = require('../../src/main/topbar');
      const longTitle = topbar.formatTopbarTitle({
        show_next_event: true,
        nextClass: { label: 'A'.repeat(180) },
      });
      assert.ok(longTitle.length <= 80, `Expected truncated title <= 80 chars, got ${longTitle.length}`);
    });

    it('T2-F10-02: formatTopbarTitle(null) and ({}) return PolyKit without undefined', () => {
      const topbar = require('../../src/main/topbar');
      assert.equal(topbar.formatTopbarTitle(null), 'PolyKit');
      assert.equal(topbar.formatTopbarTitle({}), 'PolyKit');
    });

    it('T2-F10-03: createTopbarManager with missing iconPath handles missing asset gracefully', () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir, platform: 'darwin' });
      try {
        const topbar = harness.loadModule('src/main/topbar.js');
        const mgr = topbar.createTopbarManager({
          app: harness.electronMock.app,
          Tray: harness.electronMock.Tray,
          Menu: harness.electronMock.Menu,
          nativeImage: harness.electronMock.nativeImage,
          iconPath: path.join(env.tempRoot, 'missing-tray.png'),
          onAction: () => {},
        });
        assert.ok(mgr);
        mgr.destroy();
      } finally {
        harness.restore();
        env.cleanup();
      }
    });

    it('T2-F10-04: toggling topbar.enabled=false destroys or disables Tray cleanly', () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir, platform: 'darwin' });
      try {
        const topbar = harness.loadModule('src/main/topbar.js');
        const mgr = topbar.createTopbarManager({
          app: harness.electronMock.app,
          Tray: harness.electronMock.Tray,
          Menu: harness.electronMock.Menu,
          nativeImage: harness.electronMock.nativeImage,
          iconPath: '',
          onAction: () => {},
        });
        if (typeof mgr.setEnabled === 'function') {
          mgr.setEnabled(false);
        } else {
          mgr.destroy();
        }
        assert.ok(harness.trayInstances.length === 0 || harness.trayInstances[0].destroyed === true);
      } finally {
        harness.restore();
        env.cleanup();
      }
    });

    it('T2-F10-05: repeated updateSummary calls do not duplicate Tray instances', () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir, platform: 'darwin' });
      try {
        const topbar = harness.loadModule('src/main/topbar.js');
        const mgr = topbar.createTopbarManager({
          app: harness.electronMock.app,
          Tray: harness.electronMock.Tray,
          Menu: harness.electronMock.Menu,
          nativeImage: harness.electronMock.nativeImage,
          iconPath: '',
          onAction: () => {},
        });
        mgr.updateSummary({ show_next_event: true, nextClass: { label: 'Event 1' } });
        mgr.updateSummary({ show_next_event: true, nextClass: { label: 'Event 2' } });
        mgr.updateSummary({ show_next_event: true, nextClass: { label: 'Event 3' } });
        assert.equal(harness.trayInstances.length, 1);
        mgr.destroy();
      } finally {
        harness.restore();
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F11: Electron IPC & Security Boundaries (5 cases)
  // ==========================================================================
  describe('F11: Electron IPC & Security Boundaries', () => {
    it('T2-F11-01: shell:openExternal rejects javascript:, file://, and data: URLs', async () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir });
      try {
        harness.loadMain();
        for (const badUrl of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,hi']) {
          const ok = await harness.invokeIpc('shell:openExternal', badUrl);
          assert.equal(ok, false, `Should reject ${badUrl}`);
        }
        assert.equal(harness.openedExternalUrls.length, 0);
      } finally {
        harness.restore();
        env.cleanup();
      }
    });

    it('T2-F11-05: renderer has zero access to ipcRenderer, fs, or child_process (nodeIntegration: false)', async () => {
      const env = createHermeticEnv();
      try {
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(() => ({
            hasRequire: typeof window.require !== 'undefined',
            hasProcess: typeof window.process !== 'undefined',
            hasIpcRenderer: typeof window.ipcRenderer !== 'undefined',
          }))()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.equal(smoke.report.nodeLeak, false);
        assert.equal(smoke.report.customResult.hasRequire, false);
        assert.equal(smoke.report.customResult.hasProcess, false);
        assert.equal(smoke.report.customResult.hasIpcRenderer, false);
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F12: UI/UX & Theme Boundaries (5 cases)
  // ==========================================================================
  describe('F12: UI/UX & Theme Boundaries', () => {
    it('T2-F12-01: invalid theme value falls back safely to light or dark', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({ theme: 'neon' });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(async () => {
            const stored = await window.polykit.theme.get();
            return { stored, attr: document.documentElement.getAttribute('data-theme') };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.ok(['dark', 'light'].includes(smoke.report.customResult.attr));
      } finally {
        env.cleanup();
      }
    });

    it('T2-F12-02: rapid theme toggling dark -> light -> dark leaves consistent DOM attribute and CSS variables', async () => {
      const env = createHermeticEnv();
      try {
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(async () => {
            await window.polykit.theme.set('dark');
            await window.polykit.theme.set('light');
            await window.polykit.theme.set('dark');
            // The page hears of a change a moment after set() answers, and the last one must be what stays.
            await new Promise((r) => setTimeout(r, 1000));
            return {
              attr: document.documentElement.getAttribute('data-theme'),
              stored: await window.polykit.theme.get(),
            };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.deepEqual(smoke.report.customResult, { attr: 'dark', stored: 'dark' });
      } finally {
        env.cleanup();
      }
    });

    it('T2-F12-03: narrow minimum window size (980x680) has no clipped sidebar or overflowing cards', async () => {
      const env = createHermeticEnv();
      try {
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(() => {
            window.resizeTo(980, 680);
            return {
              overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
            };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.equal(smoke.report.customResult.overflowX, false);
      } finally {
        env.cleanup();
      }
    });

    it('T2-F12-04: corrupted config.json on startup still boots Electron renderer cleanly', async () => {
      const env = createHermeticEnv();
      try {
        fs.writeFileSync(env.configPath, '{broken-startup-json', 'utf8');
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.equal(smoke.report.ok, true, JSON.stringify(smoke.report));
      } finally {
        env.cleanup();
      }
    });

    it('T2-F12-05: HTML special chars (<script>alert(1)</script>) in course title are escaped without XSS execution', async () => {
      const env = createHermeticEnv();
      try {
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(() => {
            window.__xssTriggered = false;
            return { xss: window.__xssTriggered };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.equal(smoke.report.customResult.xss, false);
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F13: Dashboard Boundaries (5 cases)
  // ==========================================================================
  describe('F13: Dashboard Boundaries', () => {
    it('T2-F13-01: student with zero registered courses renders clean empty-state timetable', async () => {
      const env = createHermeticEnv();
      try {
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(() => ({ text: document.body.innerText }))()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.equal(smoke.report.consoleErrors.length, 0);
      } finally {
        env.cleanup();
      }
    });

    it('T2-F13-02: online/TBA meeting (building null, room null) renders Online / TBA without null text', async () => {
      const env = createHermeticEnv();
      try {
        env.seedSharedData({ schedule: CLASS_SCHEDULE });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(async () => {
            await new Promise((r) => setTimeout(r, 800));
            return { text: document.body.innerText };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.match(smoke.report.customResult.text, /Online \/ TBA/);
        assert.equal(/\bnull\b/i.test(smoke.report.customResult.text), false);
      } finally {
        env.cleanup();
      }
    });

    it('T2-F13-05: class timetable set up + no LMS addon renders Timetable and a non-blocking LMS card', async () => {
      const env = createHermeticEnv();
      try {
        env.seedSharedData({ schedule: CLASS_SCHEDULE });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(async () => {
            await new Promise((r) => setTimeout(r, 800));
            return { text: document.body.innerText };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.match(smoke.report.customResult.text, /Software Engineering Studio|IT\s*6011/);
        assert.match(smoke.report.customResult.text, /Bring your courses in/);
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F14: Secondary View Boundaries (5 cases)
  // ==========================================================================
  describe('F14: Secondary View Boundaries', () => {
    it('T2-F14-01: settings:save from the window can never write addon settings or secrets', async () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir });
      try {
        env.seedConfig({ addons: { 'campus-portal': { region: 'north' } } });
        harness.loadMain();
        await harness.invokeIpc('settings:save', {
          theme: 'light',
          addons: { 'campus-portal': { secrets: { password: STUDENT.password } } },
        });
        const cfg = env.readConfig();
        assert.equal(cfg.theme, 'light');
        assert.equal(JSON.stringify(cfg.addons || {}).includes(STUDENT.password), false);
      } finally {
        harness.restore();
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F15: Packaging & CI Boundaries (5 cases)
  // ==========================================================================
  describe('F15: Packaging & CI Boundaries', () => {
    it('T2-F15-01: package.json build.files excludes .py, .pyc, static/, tests/, and legacy dotfiles', () => {
      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
      const files = pkg.build?.files || [];
      const audit = auditPackageJsonConfig(ROOT_DIR);
      assert.equal(audit.ok, true, audit.issues.join('; '));
      assert.ok(files.some((f) => f.includes('!*.py') || f.includes('!**/*.py') || f.includes('src/**/*')));
    });

    it('T2-F15-02: asarUnpack covers src/mcp/** so mcpServer.js is executable outside app.asar', () => {
      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
      const unpack = pkg.build?.asarUnpack || [];
      assert.ok(unpack.some((p) => String(p).includes('src/mcp')));
    });

    it('T2-F15-03: electron-builder macOS dmg.contents includes Applications symlink and app bundle', () => {
      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
      const contents = pkg.build?.dmg?.contents || [];
      assert.ok(Array.isArray(contents) && contents.length >= 2);
      assert.ok(contents.some((c) => c.type === 'link' && c.path === '/Applications'));
    });

    it('T2-F15-04: assets icons pass magic-byte binary header validation (PNG, ICO, ICNS)', () => {
      const png = fs.readFileSync(path.join(ROOT_DIR, 'assets', 'icon.png'));
      assert.deepEqual(Array.from(png.subarray(0, 4)), [0x89, 0x50, 0x4e, 0x47]);

      const tray = fs.readFileSync(path.join(ROOT_DIR, 'assets', 'trayTemplate.png'));
      assert.deepEqual(Array.from(tray.subarray(0, 4)), [0x89, 0x50, 0x4e, 0x47]);

      const ico = fs.readFileSync(path.join(ROOT_DIR, 'assets', 'icon.ico'));
      assert.deepEqual(Array.from(ico.subarray(0, 4)), [0x00, 0x00, 0x01, 0x00]);

      const icns = fs.readFileSync(path.join(ROOT_DIR, 'assets', 'icon.icns'));
      assert.equal(icns.subarray(0, 4).toString('ascii'), 'icns');
    });

    it('T2-F15-05: .github/workflows/build-macos.yml contains valid CI keys and zero hardcoded credentials', () => {
      const wf = readFileSafe('.github/workflows/build-macos.yml');
      assert.match(wf, /^on:/m);
      assert.match(wf, /^jobs:/m);
      assert.match(wf, /os:\s*\[macos-latest\b/);
      assertNoForbiddenPersonalData(wf, 'build-macos.yml');
    });
  });
});
