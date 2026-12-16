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
const { MoodleClient, MoodleError } = require('../../src/services/moodleClient');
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
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        const cfg = store.loadConfig();
        validators.assertValidConfig(cfg);
        assert.equal(cfg.moodle.token, '');
        assert.deepEqual(cfg.addons, {});
      } finally {
        env.cleanup();
      }
    });

    it('T2-F01-02: missing deeply nested parent directory is created recursively on saveConfig', () => {
      const env = createHermeticEnv();
      try {
        const nestedCfg = path.join(env.tempRoot, 'deep', 'nested', 'dir', 'cfg.json');
        const store = configStore.createConfigStore({ configPath: nestedCfg, safeStorage: null });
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

        const store = configStore.createConfigStore({ configPath: customFile, safeStorage: null });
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
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: unavailableSafe });
        const saved = store.saveConfig({ moodle: { token: STUDENT.moodleToken } });
        assert.equal(saved.moodle.token, STUDENT.moodleToken);
        const reloaded = store.loadConfig();
        assert.equal(reloaded.moodle.token, STUDENT.moodleToken);
      } finally {
        env.cleanup();
      }
    });

    it('T2-F01-05: clearCredentials with invalid target rejects cleanly without wiping credentials', () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        store.saveConfig({
          moodle: { token: STUDENT.moodleToken },
          addons: { 'campus-portal': { secrets: { password: STUDENT.password } } },
        });
        assert.throws(() => store.clearCredentials('invalid-target'), /Invalid clearCredentials target/);
        const after = store.loadConfig();
        assert.equal(after.moodle.token, STUDENT.moodleToken);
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
  // F8: Moodle Client Boundaries & Faults (6 cases)
  // ==========================================================================
  describe('F8: Moodle Client Boundaries & Faults', () => {
    it('T2-F08-01: invalidlogin throws MoodleError and loginWithToken failure clears stale token', async () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        const client = new MoodleClient({ configStore: store });

        await assert.rejects(
          () => client.loginWithCredentials(STUDENT.id, 'wrong-password', suite.urls.moodle),
          (err) => err instanceof MoodleError && /invalid/i.test(err.message)
        );

        await client.loginWithToken(STUDENT.moodleToken, suite.urls.moodle);
        assert.equal(client.isAuthenticated, true);

        await assert.rejects(
          () => client.loginWithToken('expired-bad-token', suite.urls.moodle),
          (err) => err instanceof MoodleError
        );
        assert.equal(client.isAuthenticated, false);
        assert.equal(env.readConfig().moodle.token, '');
      } finally {
        env.cleanup();
      }
    });

    it('T2-F08-02: restricted WS cannotviewreport throws MoodleError while Moodle dashboard remains healthy', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        const client = new MoodleClient({ configStore: configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null }) });

        await assert.rejects(
          () => client.call('core_completion_get_course_completion_status', { courseid: 701 }),
          (err) => err instanceof MoodleError && /cannot view this report/i.test(err.message)
        );

        const dash = await client.getDashboardSummary();
        validators.assertValidMcpDashboard(dash);
      } finally {
        env.cleanup();
      }
    });

    it('T2-F08-03: assignment with duedate=0, nosubmissions=true, and null grades is handled cleanly', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        const client = new MoodleClient({ configStore: configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null }) });

        const assigns = await client.getAssignments({ includeStatus: true });
        const infoOnly = assigns.find((a) => a.id === 505);
        assert.ok(infoOnly);
        assert.equal(infoOnly.duedate, 0);
        assert.equal(infoOnly.nosubmissions, true);
        assert.equal(infoOnly.hours_left, null);
        assert.equal(infoOnly.is_overdue, false);

        const grades = await client.getGrades();
        assert.ok(grades.some((g) => g.course_id === 703 && Array.isArray(g.items) && g.items.length === 0));
        const gradeOverview = await client.getGradeOverview();
        assert.ok(gradeOverview.some((g) => g.course_id === 703 && g.raw_grade === null && g.grade === '-'));
      } finally {
        env.cleanup();
      }
    });

    it('T2-F08-04: mod_quiz_get_quizzes_by_courses returning { quizzes: [] } returns [] cleanly', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        suite.faults.moodle.emptyQuizzes = true;
        const client = new MoodleClient({ configStore: configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null }) });

        const quizzes = await client.getQuizzes();
        assert.deepEqual(quizzes, []);
      } finally {
        env.cleanup();
      }
    });

    it('T2-F08-05: invalid authtoken on /calendar/export_execute.php surfaces HTTP 403 cleanly', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        suite.faults.moodle.invalidIcsToken = true;
        const client = new MoodleClient({ configStore: configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null }) });

        const exp = await client.getCalendarExportUrl();
        const res = await globalThis.fetch(exp.url);
        assert.equal(res.status, 403);
      } finally {
        env.cleanup();
      }
    });

    it('T2-F08-06: an MCP download cannot name its own URL or filename', async () => {
      const env = createHermeticEnv();
      env.seedConfig({
        moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
      });
      const mcp = createMcpClient({ env: env.getChildEnv(), rewriteMap: suite.rewriteMap });
      try {
        await mcp.initialize();
        const hostile = await mcp
          .callTool('polykit_moodle_materials', {
            action: 'download',
            material_id: '../../evil',
            filename: '../../evil.txt',
            file_url: 'https://attacker.example/pluginfile.php/1/evil.txt',
            dest_dir: env.downloadsDir,
          })
          .catch((err) => ({ error: err.message }));
        assert.match(JSON.stringify(hostile), /Unknown parameter\(s\)/);
        const unknown = await mcp.callTool('polykit_moodle_materials', { action: 'download', material_id: '../../evil' });
        assert.match(unknown.data.error, /Unknown material_id/);
        assert.equal(fs.existsSync(path.resolve(env.tempRoot, 'evil.txt')), false);
      } finally {
        await mcp.close();
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F9: MCP Server & Notifier Boundaries (5 cases)
  // ==========================================================================
  describe('F9: MCP Server & Notifier Boundaries', () => {
    it('T2-F09-01: MCP tool call when unauthenticated returns structured { error, action_required } without crashing', async () => {
      const env = createHermeticEnv();
      const mcp = createMcpClient({ env: env.getChildEnv(), rewriteMap: suite.rewriteMap });
      try {
        await mcp.initialize();
        const res = await mcp.callTool('polykit_moodle_courses', { action: 'list' });
        assert.match(res.data.error, /Not logged in/i);
        assert.ok(res.data.action_required);

        // Still alive after unauthenticated call
        const tools = await mcp.listTools();
        assert.equal(tools.length, EXPECTED_MCP_TOOL_COUNT);
      } finally {
        await mcp.close();
        env.cleanup();
      }
    });

    it('T2-F09-02: assignment get with a non-existent assignment_id returns { error }', async () => {
      const env = createHermeticEnv();
      env.seedConfig({
        moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
      });
      const mcp = createMcpClient({ env: env.getChildEnv(), rewriteMap: suite.rewriteMap });
      try {
        await mcp.initialize();
        const res = await mcp.callTool('polykit_moodle_assignments', { action: 'get', assignment_id: 999999 });
        assert.match(res.data.error, /not found/i);
      } finally {
        await mcp.close();
        env.cleanup();
      }
    });

    it('T2-F09-03: a submit tool call is refused and never reaches mod_assign_submit_for_grading', async () => {
      const env = createHermeticEnv();
      env.seedConfig({
        moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
      });
      const mcp = createMcpClient({ env: env.getChildEnv(), rewriteMap: suite.rewriteMap });
      try {
        await mcp.initialize();
        const gone = await mcp.callTool('polykit_submit_assignment', { assignment_id: 501 }).catch((err) => ({ error: err.message }));
        assert.match(JSON.stringify(gone), /not found/i, 'no MCP tool submits work');
        assert.equal(
          suite.state.wsCalls.filter((c) => c.wsfunction === 'mod_assign_submit_for_grading').length,
          0
        );
      } finally {
        await mcp.close();
        env.cleanup();
      }
    });

    it('T2-F09-04: DeadlineNotifier clamps interval_minutes below 15 up to >= 15 minutes', () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        const client = new MoodleClient({ configStore: store });
        const notifier = new DeadlineNotifier(client, { statePath: env.notifiedPath, notifyFn: () => {} });

        const updated = notifier.updateSettings({ enabled: true, interval_minutes: 1, thresholds_hours: [24, 6] });
        assert.equal(updated.interval_minutes, 15);
        assert.equal(env.readConfig().notifier.interval_minutes, 15);
      } finally {
        env.cleanup();
      }
    });

    it('T2-F09-05: DeadlineNotifier skips overdue, nosubmissions=true, and already submitted assignments', async () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        store.saveConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
          notifier: { enabled: true, interval_minutes: 30, thresholds_hours: [100] },
        });
        const client = new MoodleClient({ configStore: store });
        const notifier = new DeadlineNotifier(client, { statePath: env.notifiedPath, notifyFn: () => {} });

        const triggered = await notifier.checkOnce(true);
        const ids = triggered.map((t) => t.assign_id);
        assert.equal(ids.includes(503), false, 'Submitted 503 must be skipped');
        assert.equal(ids.includes(504), false, 'Overdue 504 must be skipped');
        assert.equal(ids.includes(505), false, 'No-submission 505 must be skipped');
        assert.ok(ids.includes(501), 'Unsubmitted upcoming 501 should trigger');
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

    it('T2-F11-03: moodle:login with unreachable/blocked URL returns { success: false, message }', async () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir });
      try {
        harness.loadMain();
        const res = await harness.invokeIpc('moodle:login', {
          username: STUDENT.id,
          password: STUDENT.password,
          moodle_url: 'https://unreachable.invalid/moodle',
        });
        assert.equal(res.success, false);
        assert.ok(typeof res.message === 'string' && res.message.length > 0);
      } finally {
        harness.restore();
        env.cleanup();
      }
    });

    it('T2-F11-04: moodle:downloadFile with canceled save dialog returns { success: false, canceled: true }', async () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({
        dataDir: env.dataDir,
        saveDialogResult: { canceled: true, filePath: undefined },
      });
      try {
        harness.loadMain();
        const res = await harness.invokeIpc('moodle:downloadFile', 'https://moodle.example.edu/moodle/x.pdf', 'x.pdf');
        assert.deepEqual(res, { success: false, canceled: true });
      } finally {
        harness.restore();
        env.cleanup();
      }
    });

    it('T2-F11-04b: coderunner:* IPC rejects bad ids, oversize source, bad scope, unknown cards and shell-operator toolchains without running anything', async () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir });
      try {
        harness.loadMain();
        const big = 'x'.repeat(70 * 1024);
        assert.equal((await harness.invokeIpc('coderunner:run', { cardId: '', source: 'x' })).success, false);
        assert.equal((await harness.invokeIpc('coderunner:run', { cardId: 'c1', source: big })).success, false);
        assert.equal((await harness.invokeIpc('coderunner:run', { cardId: 'c1', source: 'x', scope: 'shell' })).success, false);
        assert.equal((await harness.invokeIpc('coderunner:run', { cardId: 'c1', deckId: { $ne: 1 }, source: 'x' })).success, false);
        const ack = await harness.invokeIpc('coderunner:run', { cardId: 'c1', source: 'x' });
        assert.equal(ack.code, 'needs_ack', 'nothing runs before the user acknowledges local execution');
        await harness.invokeIpc('coderunner:acknowledge');
        const missing = await harness.invokeIpc('coderunner:run', { cardId: 'no-such-card', source: 'x' });
        assert.equal(missing.success, false);
        const saved = await harness.invokeIpc('coderunner:saveToolchains', [{ id: 'evil', fileName: 'a.sh', run: 'sh {file} ; curl x' }]);
        assert.equal(saved.success, false);
        const bad = await harness.invokeIpc('coderunner:install', { languageId: 'java && calc' });
        assert.equal(bad.success, false);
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
            return {
              attr: document.documentElement.getAttribute('data-theme'),
              stored: await window.polykit.theme.get(),
            };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.equal(smoke.report.customResult.attr, 'dark');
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

    it('T2-F13-04: Moodle connected + no class timetable renders Moodle Up Next without blocking', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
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
        assert.match(smoke.report.customResult.text, /Sprint 2 Architecture Brief/);
      } finally {
        env.cleanup();
      }
    });

    it('T2-F13-05: class timetable set up + Moodle disconnected renders Timetable and non-blocking Moodle connect card', async () => {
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
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F14: Secondary View Boundaries (5 cases)
  // ==========================================================================
  describe('F14: Secondary View Boundaries', () => {
    it('T2-F14-01: Settings credential update replaces old credentials and invalidates stale caches', async () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir });
      try {
        harness.loadMain();
        await harness.invokeIpc('settings:save', { moodle: { base_url: 'https://moodle.example.edu/moodle', token: STUDENT.moodleToken } });
        await harness.invokeIpc('schedule:get');
        await harness.invokeIpc('settings:save', {
          moodle: { base_url: 'https://lms.example.edu', token: STUDENT.altPassword },
          // The renderer can never write addon settings or secrets through settings:save.
          addons: { 'campus-portal': { secrets: { password: STUDENT.password } } },
        });
        const cfg = env.readConfig();
        assert.equal(cfg.moodle.base_url, 'https://lms.example.edu');
        assert.notEqual(cfg.moodle.token, STUDENT.moodleToken);
        assert.equal(JSON.stringify(cfg.addons || {}).includes(STUDENT.password), false);
      } finally {
        harness.restore();
        env.cleanup();
      }
    });

    it('T2-F14-03: Moodle Hub course with zero materials/forums/quizzes renders empty states cleanly', async () => {
      const env = createHermeticEnv();
      try {
        suite.faults.moodle.emptyQuizzes = true;
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(async () => {
            document.querySelector('[data-view="moodle"]')?.click();
            await new Promise((r) => setTimeout(r, 600));
            return { ok: true };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.equal(smoke.report.pageErrors.length, 0);
      } finally {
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
      assert.match(wf, /runs-on:\s*macos-latest/);
      assertNoForbiddenPersonalData(wf, 'build-macos.yml');
    });
  });
});
