'use strict';

const { describe, before, after, beforeEach, afterEach } = require('node:test');
const { it } = require('./helpers/shard');
const { EXPECTED_MCP_TOOL_COUNT, EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('node:fs');
const path = require('node:path');

const configStore = require('../../src/services/configStore');
const { MoodleClient } = require('../../src/services/moodleClient');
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
  placeWidgetsOnToday,
  createElectronMockHarness,
} = require('./helpers/testEnv');
const {
  auditWorkingRepo,
  auditPackageJsonConfig,
  auditPackagedBuild,
  scanDirectoryForPii,
} = require('./helpers/privacyAudit');


const LEGACY_CONFIG_NAME = ['.polykit_', 'config.json'].join('');
const LEGACY_NOTIFIED_NAME = ['.polykit_', 'notified.json'].join('');

function readFileSafe(relPath) {
  const full = path.join(ROOT_DIR, relPath);
  return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
}

describe('Tier 1 — Core Feature Contracts (F1–F15)', () => {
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
  // F1: Shared OS userData Config & Credential Store (5 cases)
  // ==========================================================================
  describe('F1: Shared OS userData Config & Credential Store', () => {
    it('T1-F01-01: getUserDataDir honors POLYKIT_DATA_DIR and POLYKIT_CONFIG_PATH overrides', () => {
      const env = createHermeticEnv();
      try {
        assert.equal(configStore.getUserDataDir(), path.resolve(env.dataDir));
        assert.equal(configStore.getConfigPath(), path.resolve(env.configPath));

        const customCfg = path.join(env.tempRoot, 'custom-dir', 'my-polykit.json');
        assert.equal(
          configStore.getConfigPath({ POLYKIT_CONFIG_PATH: customCfg }),
          path.resolve(customCfg)
        );
        assert.equal(
          configStore.getUserDataDir({ POLYKIT_CONFIG_PATH: customCfg }),
          path.dirname(path.resolve(customCfg))
        );

        const winPath = configStore.getUserDataDir(
          { APPDATA: 'C:\\Users\\Synthetic\\AppData\\Roaming' },
          'win32',
          'C:\\Users\\Synthetic'
        );
        assert.equal(winPath, path.join('C:\\Users\\Synthetic\\AppData\\Roaming', 'PolyKit'));

        const macPath = configStore.getUserDataDir({}, 'darwin', '/Users/synthetic');
        assert.equal(macPath, path.join('/Users/synthetic', 'Library', 'Application Support', 'PolyKit'));

        const linuxPath = configStore.getUserDataDir({}, 'linux', '/home/synthetic');
        assert.equal(linuxPath, path.join('/home/synthetic', '.config', 'PolyKit'));
      } finally {
        env.cleanup();
      }
    });

    it('T1-F01-02: loadConfig returns clean default schema with empty credentials when no file exists', () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        const cfg = store.loadConfig();
        validators.assertValidConfig(cfg);
        assert.equal(cfg.moodle.token, '');
        assert.equal(cfg.moodle.user_info, null);
        assert.equal(cfg.moodle.base_url, '');
        assert.deepEqual(cfg.addons, {});
        assert.deepEqual(cfg.notifier.thresholds_hours, [48, 24, 6, 2]);
        assert.equal(cfg.notifier.enabled, true);
        assert.equal(cfg.notifier.interval_minutes, 45);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F01-03: saveConfig merges partial updates without clobbering sibling keys and sets 0o600 on POSIX', () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        store.saveConfig({
          theme: 'light',
          notifier: { enabled: true, interval_minutes: 30, thresholds_hours: [24, 6] },
          addons: { 'campus-portal': { region: 'north', secrets: { password: 'enc:x' } } },
        });
        const merged = store.saveConfig({
          theme: 'dark',
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken },
        });
        validators.assertValidConfig(merged);
        assert.equal(merged.theme, 'dark');
        assert.deepEqual(merged.addons['campus-portal'], { region: 'north', secrets: { password: 'enc:x' } });
        assert.equal(merged.moodle.token, STUDENT.moodleToken);
        assert.equal(merged.notifier.interval_minutes, 30);
        assert.deepEqual(merged.notifier.thresholds_hours, [6, 24]);

        if (process.platform !== 'win32') {
          const mode = fs.statSync(store.getConfigPath()).mode & 0o777;
          assert.equal(mode, 0o600);
        }
      } finally {
        env.cleanup();
      }
    });

    it('T1-F01-04: clearCredentials selectively wipes moodle, one addon, or all while preserving theme and notifier', () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        store.saveConfig({
          theme: 'light',
          notifier: { enabled: false, interval_minutes: 60, thresholds_hours: [12, 3] },
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
          addons: { 'campus-portal': { region: 'north', secrets: { password: 'enc:x' } } },
        });

        const afterMoodle = store.clearCredentials('moodle');
        assert.equal(afterMoodle.moodle.token, '');
        assert.equal(afterMoodle.moodle.user_info, null);
        assert.deepEqual(afterMoodle.addons['campus-portal'].secrets, { password: 'enc:x' });
        assert.equal(afterMoodle.theme, 'light');
        assert.equal(afterMoodle.notifier.enabled, false);

        store.saveConfig({ moodle: { token: STUDENT.moodleToken } });
        const afterAddon = store.clearCredentials('addon:campus-portal');
        assert.deepEqual(afterAddon.addons['campus-portal'], { region: 'north', secrets: {} });
        assert.equal(afterAddon.moodle.token, STUDENT.moodleToken);

        store.saveConfig({ addons: { 'campus-portal': { region: 'north', secrets: { password: 'enc:y' } } } });
        const afterAll = store.clearCredentials('all');
        assert.equal(afterAll.moodle.token, '');
        assert.deepEqual(afterAll.addons['campus-portal'].secrets, {});
        assert.equal(afterAll.theme, 'light');
        assert.deepEqual(afterAll.notifier.thresholds_hours, [3, 12]);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F01-05: getDefaultDownloadsDir and getNotifiedPath resolve strictly inside getUserDataDir', () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        const userData = path.resolve(store.getUserDataDir());
        const dlDir = path.resolve(store.getDefaultDownloadsDir());
        const notified = path.resolve(store.getNotifiedPath());

        assert.equal(userData, path.resolve(env.dataDir));
        assert.ok(dlDir.startsWith(userData + path.sep), `Downloads dir ${dlDir} outside ${userData}`);
        assert.ok(notified.startsWith(userData + path.sep), `Notified path ${notified} outside ${userData}`);
        assert.equal(dlDir.startsWith(ROOT_DIR + path.sep), false);
        assert.equal(notified.startsWith(ROOT_DIR + path.sep), false);
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F2: Privacy Unlinking — Repo & Defaults Scrub (5 cases)
  // ==========================================================================
  describe('F2: Privacy Unlinking — Repo & Defaults Scrub', () => {
    it('T1-F02-01: repo root does not contain legacy config or notified dotfiles or moodle_downloads', () => {
      const env = createHermeticEnv();
      try {
        env.assertNoRepoArtifacts();
        assert.equal(fs.existsSync(path.join(ROOT_DIR, LEGACY_CONFIG_NAME)), false);
        assert.equal(fs.existsSync(path.join(ROOT_DIR, LEGACY_NOTIFIED_NAME)), false);
        assert.equal(fs.existsSync(path.join(ROOT_DIR, 'moodle_downloads')), false);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F02-02: recursive scan of src, assets, package.json, .github, and static finds zero personal PII', () => {
      const audit = auditWorkingRepo(ROOT_DIR, { includeStatic: true, checkConfigDotfilesInSrc: true });
      assert.equal(
        audit.violations.length,
        0,
        `Privacy violations in working repo: ${JSON.stringify(audit.violations)}`
      );
      assert.equal(audit.rootArtifacts.length, 0);
      assert.ok(audit.scannedFiles > 0);
    });

    it('T1-F02-03: default config generated in fresh POLYKIT_DATA_DIR contains zero prefilled credentials', () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        const def = store.getDefaultConfig();
        assertNoForbiddenPersonalData(def, 'defaultConfig');
        assert.equal(def.moodle.token, '');
        assert.equal(def.moodle.user_info, null);
        assert.equal(def.moodle.base_url, '');
        assert.deepEqual(def.addons, {});
      } finally {
        env.cleanup();
      }
    });

    it('T1-F02-04: src/renderer/index.html placeholders contain zero personal literals', () => {
      const rendererHtml = readSourceGroup('html');
      assert.ok(rendererHtml.length > 0);
      assertNoForbiddenPersonalData(rendererHtml, 'src/renderer/index.html');
      const srcPii = scanDirectoryForPii(path.join(ROOT_DIR, 'src'), { includeConfigDotfiles: true });
      assert.equal(srcPii.ok, true, JSON.stringify(srcPii.violations));
      for (const legacy of ['app.py', 'mcp_server.py', 'moodle_client.py', 'notifier.py', 'requirements.txt', 'static']) {
        assert.equal(fs.existsSync(path.join(ROOT_DIR, legacy)), false, `legacy v1 artifact ${legacy} must not exist`);
      }
    });

    it('T1-F02-05: fresh MoodleClient and DeadlineNotifier create zero files in repo root', async () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        const moodle = new MoodleClient({ configStore: store });
        const notifier = new DeadlineNotifier(moodle, {
          statePath: store.getNotifiedPath(),
          notifyFn: () => {},
        });

        assert.equal(moodle.isAuthenticated, false);
        await notifier.checkOnce(false);
        env.assertNoNewRepoArtifacts();
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F8: Preserved & Expanded Moodle Client (6 cases)
  // ==========================================================================
  describe('F8: Preserved & Expanded Moodle Client', () => {
    it('T1-F08-01: loginWithCredentials exchanges credentials, validates via site info, and saves token in configStore', async () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        const client = new MoodleClient({ configStore: store });
        const userInfo = await client.loginWithCredentials(STUDENT.id, STUDENT.password, suite.urls.moodle);

        assert.equal(userInfo.userid, STUDENT.moodleUserId);
        assert.equal(client.isAuthenticated, true);
        assert.equal(client.token, STUDENT.moodleToken);

        const diskCfg = env.readConfig();
        assert.equal(diskCfg.moodle.token, STUDENT.moodleToken);
        env.assertNoNewRepoArtifacts();
      } finally {
        env.cleanup();
      }
    });

    it('T1-F08-02: preserves getCourses, getAssignments, getSubmissionStatus, getCourseContents, getGrades, getAnnouncements, and getDashboardSummary', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        const client = new MoodleClient({ configStore: configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null }) });

        const courses = await client.getCourses();
        validators.assertValidMoodleCourses(courses);

        const assignments = await client.getAssignments({ includeStatus: true });
        validators.assertValidMoodleAssignments(assignments);

        const teamSub = await client.getSubmissionStatus(502);
        assert.equal(teamSub.is_team, true);
        assert.equal(teamSub.status, 'draft');

        const contents = await client.getCourseContents(701);
        assert.ok(contents.length >= 1);

        const grades = await client.getGrades();
        validators.assertValidMoodleGrades(grades);

        const announcements = await client.getAnnouncements();
        assert.ok(announcements.length >= 1);

        const dash = await client.getDashboardSummary();
        validators.assertValidMcpDashboard(dash);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F08-03: getQuizzes calls mod_quiz_get_quizzes_by_courses and normalizes quiz fields', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        const client = new MoodleClient({ configStore: configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null }) });

        const quizzes = await client.getQuizzes([701, 702]);
        validators.assertValidMoodleQuizzes(quizzes);
        assert.ok(quizzes.length >= 2);
        const q = quizzes.find((x) => x.id === 801);
        assert.ok(q);
        assert.equal(q.timelimit, 1800);
        assert.equal(q.attempts, 2);
        assert.equal(q.grade, 10);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F08-04: getCalendarExportUrl calls core_calendar_get_calendar_export_token and produces working .ics URL', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        const client = new MoodleClient({ configStore: configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null }) });

        const exp = await client.getCalendarExportUrl();
        assert.equal(exp.authtoken, STUDENT.calendarAuthToken);
        assert.match(exp.url, /\/calendar\/export_execute\.php\?/);

        const res = await globalThis.fetch(exp.url);
        assert.equal(res.status, 200);
        validators.assertValidMoodleIcs(await res.text());
      } finally {
        env.cleanup();
      }
    });

    it('T1-F08-05: getNotificationsAndMessages fetches unread notification count and conversations', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        const client = new MoodleClient({ configStore: configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null }) });

        const notif = await client.getNotificationsAndMessages();
        validators.assertValidMoodleNotifications(notif);
        assert.equal(notif.unread_notifications_count, 3);
        assert.ok(notif.conversations.length >= 1);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F08-06: getEnrolledCoursesOverview, getGradeOverview, saveAssignmentDraft, and submitAssignment work end-to-end', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        const client = new MoodleClient({ configStore: configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null }) });

        const inProgress = await client.getEnrolledCoursesOverview('inprogress');
        assert.ok(inProgress.length >= 3);
        assert.equal(inProgress.some((c) => c.id === 699), false);

        const overviewGrades = await client.getGradeOverview();
        assert.ok(overviewGrades.length >= 2);
        assert.equal(overviewGrades[0].grade, '88.50');

        const draftFile = env.writeWorkspaceFile('solution.txt', 'synthetic solution');
        const draftRes = await client.saveAssignmentDraft(501, {
          onlineText: '<p>Draft answer</p>',
          filePaths: [draftFile],
        });
        assert.equal(draftRes.success, true);
        assert.equal(draftRes.mode, 'draft');

        let status = await client.getSubmissionStatus(501, true);
        assert.equal(status.status, 'draft');

        const subRes = await client.submitAssignment(501, true);
        assert.equal(subRes.success, true);
        assert.equal(subRes.mode, 'submitted');

        status = await client.getSubmissionStatus(501, true);
        assert.equal(status.status, 'submitted');
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F9: Preserved stdio MCP Server & Configurable Notifier (6 cases)
  // ==========================================================================
  describe('F9: Preserved stdio MCP Server & Configurable Notifier', () => {
    it('T1-F09-01: mcpServer.js completes JSON-RPC initialize and lists the full expected tool set', async () => {
      const env = createHermeticEnv();
      const mcp = createMcpClient({ env: env.getChildEnv(), rewriteMap: suite.rewriteMap });
      try {
        const info = await mcp.initialize();
        assert.equal(info.name, 'PolyKit');
        const tools = await mcp.listTools();
        assert.equal(tools.length, EXPECTED_MCP_TOOL_COUNT);
        const names = tools.map((t) => t.name).sort();
        assert.deepEqual(names, [...EXPECTED_MCP_TOOL_NAMES]);
        const createdDeck = await mcp.callTool('polykit_study_decks', {
          action: 'create',
          title: 'MCP Study Test',
          course_code: 'IT6011',
          cards: [
            { type: 'mcq', prompt: 'Pick A', options: ['A', 'B'], correct_indices: [0] },
            { type: 'match', prompt: 'Match ports', pairs: [{ prompt: 'SSH', match: '22' }] },
          ],
        });
        assert.equal(createdDeck.data.success, true);
        assert.equal(createdDeck.data.deck.cardCount, 2);

        const deletedDeck = await mcp.callTool('polykit_study_decks', {
          deck_id: createdDeck.data.deck.id,
          action: 'delete_deck',
        });
        assert.equal(deletedDeck.data.success, true);
        assert.equal(deletedDeck.data.result.deleted, true);
      } finally {
        await mcp.close();
        env.cleanup();
      }
    });

    it('T1-F09-02: MCP read tools return valid JSON payloads from desktop-saved POLYKIT_DATA_DIR config', async () => {
      const env = createHermeticEnv();
      env.seedConfig({
        moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
      });
      const mcp = createMcpClient({ env: env.getChildEnv(), rewriteMap: suite.rewriteMap });
      try {
        await mcp.initialize();
        const dash = await mcp.callTool('polykit_moodle_courses', { action: 'dashboard' });
        validators.assertValidMcpDashboard(dash.data);

        const courses = await mcp.callTool('polykit_moodle_courses', { action: 'list' });
        validators.assertValidMoodleCourses(courses.data);

        const assigns = await mcp.callTool('polykit_moodle_assignments', { action: 'list', only_unsubmitted: true });
        assert.ok(Array.isArray(assigns.data));
        assert.ok(assigns.data.some((a) => a.id === 501));

        const grades = await mcp.callTool('polykit_moodle_assessments', { action: 'grades' });
        validators.assertValidMoodleGrades(grades.data);

        const ann = await mcp.callTool('polykit_moodle_courses', { action: 'announcements', limit: 5 });
        assert.ok(Array.isArray(ann.data));

        const mats = await mcp.callTool('polykit_moodle_materials', { action: 'list', course_id: 701 });
        assert.ok(Array.isArray(mats.data.sections));
      } finally {
        await mcp.close();
        env.cleanup();
      }
    });

    it('T1-F09-03: assignment and material downloads save files strictly inside POLYKIT_DATA_DIR/downloads', async () => {
      const env = createHermeticEnv();
      env.seedConfig({
        moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
      });
      const mcp = createMcpClient({ env: env.getChildEnv(), rewriteMap: suite.rewriteMap });
      try {
        await mcp.initialize();
        const assignRes = await mcp.callTool('polykit_moodle_assignments', {
          action: 'get',
          assignment_id: 501,
          download_attachments: true,
        });
        assert.equal(assignRes.data.downloaded_attachments.length, 1);
        const attPath = path.resolve(assignRes.data.downloaded_attachments[0].local_path);
        assert.ok(attPath.startsWith(path.resolve(env.downloadsDir) + path.sep));
        assert.ok(fs.existsSync(attPath));

        const found = await mcp.callTool('polykit_moodle_materials', { action: 'list', course_id: 701 });
        const slides = found.data.sections.flatMap((sec) => sec.modules.flatMap((m) => m.files)).find((f) => /\.pdf$/i.test(f.filename));
        const matRes = await mcp.callTool('polykit_moodle_materials', { action: 'download', material_id: slides.material_id });
        assert.equal(matRes.data.success, true);
        const matPath = path.resolve(matRes.data.local_path);
        assert.ok(matPath.startsWith(path.resolve(env.downloadsDir) + path.sep));
        assert.ok(fs.existsSync(matPath));
        env.assertNoNewRepoArtifacts();
      } finally {
        await mcp.close();
        env.cleanup();
      }
    });

    it('T1-F09-04: no MCP tool saves a draft or submits on Moodle', async () => {
      const env = createHermeticEnv();
      env.seedConfig({
        moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
      });
      const mcp = createMcpClient({ env: env.getChildEnv(), rewriteMap: suite.rewriteMap });
      try {
        await mcp.initialize();
        const writes = () => suite.state.wsCalls.filter((c) => /mod_assign_(save_submission|submit_for_grading)/.test(c.wsfunction)).length;
        const before = writes();
        const filePath = env.writeWorkspaceFile('mcp_draft.py', 'print("draft")');
        const draft = await mcp
          .callTool('polykit_save_assignment_draft', { assignment_id: 501, file_paths: [filePath] })
          .catch((err) => ({ error: err.message }));
        assert.match(JSON.stringify(draft), /not found/i);
        const gone = await mcp.callTool('polykit_submit_assignment', { assignment_id: 501, confirm: true }).catch((err) => ({ error: err.message }));
        assert.match(JSON.stringify(gone), /not found/i, 'no MCP tool submits work');
        assert.equal(writes(), before);
      } finally {
        await mcp.close();
        env.cleanup();
      }
    });

    it('T1-F09-05: the desktop client still saves a draft and submits it', async () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        store.saveConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        const moodle = new MoodleClient({ configStore: store });
        const filePath = env.writeWorkspaceFile('draft.py', 'print("draft")');
        const draft = await moodle.saveAssignmentDraft(501, { onlineText: 'Draft notes', filePaths: [filePath] });
        assert.equal(draft.mode, 'draft');
        assert.deepEqual(draft.uploaded_files, ['draft.py']);
        assert.equal(suite.state.drafts[501].status, 'draft');
        const submitted = await moodle.submitAssignment(501, true);
        assert.equal(submitted.mode, 'submitted');
        assert.equal(suite.state.drafts[501].status, 'submitted');
      } finally {
        env.cleanup();
      }
    });

    it('T1-F09-06: DeadlineNotifier honors custom thresholds_hours, deduplicates notified.json in POLYKIT_DATA_DIR, and fires notifyFn', async () => {
      const env = createHermeticEnv();
      try {
        const store = configStore.createConfigStore({ dataDir: env.dataDir, safeStorage: null });
        store.saveConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
          notifier: { enabled: true, interval_minutes: 30, thresholds_hours: [72, 12, 3] },
        });
        const client = new MoodleClient({ configStore: store });
        const fired = [];
        const notifier = new DeadlineNotifier(client, {
          statePath: store.getNotifiedPath(),
          notifyFn: (title, body) => fired.push({ title, body }),
        });

        const first = await notifier.checkOnce(true);
        assert.ok(first.length >= 1);
        assert.equal(fired.length, first.length);
        assert.ok(fs.existsSync(env.notifiedPath));

        const second = await notifier.checkOnce(true);
        assert.equal(second.length, 0);
        assert.equal(fired.length, first.length);
        env.assertNoNewRepoArtifacts();
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F10: Native macOS Topbar & Application Menu (5 cases)
  // ==========================================================================
  describe('F10: Native macOS Topbar & Application Menu', () => {
    it('T1-F10-01: formatTopbarTitle formats concise title when show_next_event=true and PolyKit when disabled', () => {
      const topbar = require('../../src/main/topbar');
      const withEvent = topbar.formatTopbarTitle({
        show_next_event: true,
        nextClass: { label: 'IT 6011 · 10:00' },
      });
      assert.equal(typeof withEvent, 'string');
      assert.ok(withEvent.includes('IT 6011') || withEvent.length > 'PolyKit'.length);

      const disabled = topbar.formatTopbarTitle({
        show_next_event: false,
        nextClass: { label: 'IT 6011 · 10:00' },
      });
      assert.equal(disabled, 'PolyKit');
    });

    it('T1-F10-02: buildTopbarMenuTemplate includes all required actions and wires click callbacks', () => {
      const topbar = require('../../src/main/topbar');
      const invoked = [];
      const tpl = topbar.buildTopbarMenuTemplate(
        { nextClass: { label: 'IT 6011 10:00' } },
        {
          openApp: () => invoked.push('openApp'),
          navigate: (v) => invoked.push(`nav:${v}`),
          refreshPortals: () => invoked.push('refresh'),
          openExternalLink: (u) => invoked.push(`link:${u}`),
          addonMenuItems: () => [
            { label: 'Campus Timetable', view: 'campus-timetable' },
            { label: 'Campus Portal', url: 'https://portal.example.edu' },
          ],
          quit: () => invoked.push('quit'),
        }
      );

      assert.ok(Array.isArray(tpl));
      const labels = tpl.map((item) => item.label || '').filter(Boolean).join(' | ');
      for (const expected of ['Open PolyKit', 'Campus Timetable', 'Settings', 'Refresh', 'Campus Portal', 'Quit']) {
        assert.match(labels, new RegExp(expected, 'i'));
      }
      const clickables = tpl.filter((item) => typeof item.click === 'function');
      assert.ok(clickables.length >= 4);
      clickables.forEach((item) => item.click());
      assert.ok(invoked.length >= 4);
    });

    it('T1-F10-03: buildApplicationMenuTemplate produces macOS App/File/View/Window menus', () => {
      const topbar = require('../../src/main/topbar');
      const appMenu = topbar.buildApplicationMenuTemplate({ navigate: () => {}, refreshPortals: () => {} });
      assert.ok(Array.isArray(appMenu));
      const topLabels = appMenu.map((m) => m.label || m.role || '');
      assert.ok(topLabels.some((l) => /PolyKit|appMenu/i.test(l)));
      assert.ok(topLabels.some((l) => /View/i.test(l)));
      assert.ok(topLabels.some((l) => /Window/i.test(l)));
    });

    it('T1-F10-04: createTopbarManager constructs Tray and Menu on darwin and updates title/menu on updateSummary', () => {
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
        assert.ok(harness.trayInstances.length >= 1);
        mgr.updateSummary({ show_next_event: true, nextClass: { label: 'IT 6024 · 08:30' } });
        assert.ok(harness.trayInstances[0].title.length > 0);
        mgr.destroy();
      } finally {
        harness.restore();
        env.cleanup();
      }
    });

    it('T1-F10-05: createTopbarManager safely no-ops without throwing on win32 and linux', () => {
      for (const plat of ['win32', 'linux']) {
        const env = createHermeticEnv();
        const harness = createElectronMockHarness({ dataDir: env.dataDir, platform: plat });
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
          assert.equal(harness.trayInstances.length, 0);
          mgr.updateSummary({ show_next_event: true, nextClass: { label: 'Test' } });
          mgr.destroy();
        } finally {
          harness.restore();
          env.cleanup();
        }
      }
    });
  });

  // ==========================================================================
  // F11: Electron Main IPC & Preload Bridge (5 cases)
  // ==========================================================================
  describe('F11: Electron Main IPC & Preload Bridge', () => {
    it('T1-F11-01: preload.js exposes complete window.polykit namespace', () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir, platform: 'darwin' });
      try {
        const api = harness.loadPreload();
        for (const ns of ['platform', 'window', 'settings', 'theme', 'moodle', 'schedule', 'addons', 'notifier', 'topbar', 'notebook']) {
          assert.ok(api[ns] !== undefined, `Missing window.polykit.${ns}`);
        }
        assert.equal(typeof api.schedule.get, 'function');
        assert.equal(typeof api.schedule.save, 'function');
        assert.equal(typeof api.addons.install, 'function');
        assert.equal(typeof api.addons.invoke, 'function');
        assert.equal(typeof api.moodle.quizzes, 'function');
        assert.equal(typeof api.moodle.calendarExportUrl, 'function');
      } finally {
        harness.restore();
        env.cleanup();
      }
    });

    it('T1-F11-02: settings:get, settings:save, settings:clearCredentials, and settings:getPaths IPC handlers manage configStore safely', async () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir });
      try {
        harness.loadMain();
        await harness.invokeIpc('settings:save', {
          theme: 'light',
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken },
        });
        const got = await harness.invokeIpc('settings:get');
        assert.equal(got.theme || got.config?.theme, 'light');
        const paths = await harness.invokeIpc('settings:getPaths');
        assert.ok(Object.values(paths).some((v) => typeof v === 'string' && v.includes(env.dataDir)));

        await harness.invokeIpc('settings:clearCredentials', 'moodle');
        const afterClear = await harness.invokeIpc('settings:get');
        const token = afterClear.moodle?.token ?? afterClear.config?.moodle?.token ?? '';
        assert.equal(token, '');
        assert.equal(env.readConfig().theme, 'light');
      } finally {
        harness.restore();
        env.cleanup();
      }
    });

    it('T1-F11-03: theme:get and theme:set persist dark/light across configStore reloads', async () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir });
      try {
        harness.loadMain();
        await harness.invokeIpc('theme:set', 'light');
        const res = await harness.invokeIpc('theme:get');
        const val = typeof res === 'string' ? res : res.theme;
        assert.equal(val, 'light');
        assert.equal(env.readConfig().theme, 'light');
      } finally {
        harness.restore();
        env.cleanup();
      }
    });

    it('T1-F11-05: moodle:mcpConfig returns valid non-asar mcp_script and shell:openExternal permits https://', async () => {
      const env = createHermeticEnv();
      const harness = createElectronMockHarness({ dataDir: env.dataDir });
      try {
        harness.loadMain();
        const cfg = await harness.invokeIpc('moodle:mcpConfig');
        validators.assertValidMcpConfig(cfg);
        assert.ok(cfg.mcp_script.endsWith(path.join('src', 'mcp', 'mcpServer.js')));

        const ok = await harness.invokeIpc('shell:openExternal', 'https://portal.example.edu/registration');
        assert.equal(ok, true);
        assert.equal(harness.openedExternalUrls.length, 1);
      } finally {
        harness.restore();
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F12: Complete UI/UX Redesign & Persistent Dark/Light Themes (5 cases)
  // ==========================================================================
  describe('F12: Complete UI/UX Redesign & Persistent Dark/Light Themes', () => {
    it('T1-F12-01: Electron smoke boot renders index.html with contextIsolation=true and zero page/console errors', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({ theme: 'dark' });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          offscreen: true,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.ok(smoke.report && smoke.report.ok, JSON.stringify(smoke.report));
        assert.equal(smoke.report.hasPolykit, true);
        assert.equal(smoke.report.nodeLeak, false);
        assert.deepEqual(smoke.report.consoleErrors, []);
        assert.deepEqual(smoke.report.pageErrors, []);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F12-02: Dark and Light theme switcher updates document root attribute and computed CSS tokens', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({ theme: 'dark' });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          testTheme: true,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.equal(smoke.report.themePersistence.supported, true);
        assert.notEqual(smoke.report.themePersistence.beforeBg, smoke.report.themePersistence.lightState.bg);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F12-03: selected theme persists across Electron window reload', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({ theme: 'dark' });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          testTheme: true,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        const tp = smoke.report.themePersistence;
        assert.equal(tp.supported, true);
        assert.equal(tp.storedLight === 'light' || tp.storedLight?.theme === 'light', true);
        assert.equal(tp.storedDark === 'dark' || tp.storedDark?.theme === 'dark', true);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F12-04: primary views mount without horizontal overflow in both Dark and Light themes', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          theme: 'light',
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        env.seedCampusData({ schedule: CLASS_SCHEDULE });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(() => {
            const navBtns = Array.from(document.querySelectorAll('[data-view]'));
            const results = [];
            for (const btn of navBtns) {
              btn.click();
              results.push({
                view: btn.dataset.view,
                overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
              });
            }
            return results;
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.ok(Array.isArray(smoke.report.customResult) && smoke.report.customResult.length >= 4);
        for (const item of smoke.report.customResult) {
          assert.equal(item.overflowX, false, `Horizontal overflow in view ${item.view}`);
        }
      } finally {
        env.cleanup();
      }
    });

    it('T1-F12-05: computed primary text/background contrast ratio meets WCAG AA (>=4.5:1) in Dark and Light themes', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({ theme: 'light' });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(async () => {
            function parseRgb(str) {
              const m = String(str).match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
              return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
            }
            function luminance([r, g, b]) {
              const s = [r, g, b].map((v) => {
                const c = v / 255;
                return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
              });
              return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
            }
            function ratio(c1, c2) {
              const l1 = luminance(parseRgb(c1));
              const l2 = luminance(parseRgb(c2));
              return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
            }
            await window.polykit.theme.set('light');
            await new Promise((r) => setTimeout(r, 100));
            const lightCs = getComputedStyle(document.body);
            const lightRatio = ratio(lightCs.color, lightCs.backgroundColor);

            await window.polykit.theme.set('dark');
            await new Promise((r) => setTimeout(r, 100));
            const darkCs = getComputedStyle(document.body);
            const darkRatio = ratio(darkCs.color, darkCs.backgroundColor);
            return { lightRatio, darkRatio };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.ok(smoke.report.customResult.lightRatio >= 4.5);
        assert.ok(smoke.report.customResult.darkRatio >= 4.5);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F12-06: bento edit mode, widget approval card and a token-styled AI widget meet WCAG AA in both themes', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({ theme: 'dark' });
        const { DashboardWidgetStore } = require('../../src/services/dashboardWidgetStore');
        const store = new DashboardWidgetStore({ dataDir: env.dataDir });
        const html = `<div class="pk-stat"><div class="pk-stat-value" id="n">7</div><div class="pk-muted" id="m">cards due</div></div>
          <script>setInterval(() => parent.postMessage({ e2eColors: {
            value: getComputedStyle(document.getElementById('n')).color,
            muted: getComputedStyle(document.getElementById('m')).color,
            scheme: getComputedStyle(document.documentElement).colorScheme,
            theme: pk.theme } }, '*'), 300);</script>`;
        store.upsert({ title: 'Sample', html }, { id: 'sample' });
        store.approve('sample');
        store.upsert({ title: 'Waiting', html: '<p>x</p>', description: 'Waiting for you', scopes: ['tasks'] }, { id: 'waiting' });
        placeWidgetsOnToday(env.dataDir, ['sample', 'waiting']);
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          timeoutMs: 30000,
          script: `(async () => {
            const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            const rgba = (c) => { const n = (String(c).match(/[\\d.]+/g) || []).map(Number); return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1]; };
            const lum = (c) => { const s = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2]; };
            // The colour actually behind an element: translucent backgrounds are composited over their ancestors.
            const behind = (el) => {
              const layers = [];
              for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
              return layers.reverse().reduce((under, c) => [0, 1, 2].map((k) => c[k] * c[3] + under[k] * (1 - c[3])), [255, 255, 255]);
            };
            const ratio = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
            let colors = null;
            window.addEventListener('message', (e) => { if (e.data?.e2eColors) colors = e.data.e2eColors; });
            await wait(1500);
            const out = {};
            const schemes = [];
            for (const theme of ['light', 'dark']) {
              await window.polykit.theme.set(theme);
              await wait(1200);
              const found = {};
              const check = (name, selector) => { const el = document.querySelector(selector); found[name] = el ? ratio(rgba(getComputedStyle(el).color), behind(el)) : 0; };
              check('consentText', '.pk-consent-intro');
              check('consentButton', '.pk-consent-actions .pk-consent-remove');
              const card = behind(document.querySelector('.pk-ai-frame'));
              // A frame whose scheme differs from the app's is painted on an opaque white backdrop.
              schemes.push([getComputedStyle(document.documentElement).colorScheme, colors?.scheme]);
              found.widgetValue = colors && colors.theme === theme ? ratio(rgba(colors.value), card) : 0;
              found.widgetMuted = colors && colors.theme === theme ? ratio(rgba(colors.muted), card) : 0;
              document.getElementById('btn-bento-edit').click();
              await wait(300);
              check('editTitle', '.pk-bento-edit-title');
              check('editRemove', '.pk-bento-remove');
              document.getElementById('btn-bento-edit').click();
              await wait(200);
              out[theme] = found;
            }
            return { out, schemes };
          })()`,
        });
        assert.ok(smoke.report, smoke.stderr);
        assert.equal(smoke.report.error, null);
        const { out, schemes } = smoke.report.customResult;
        assert.deepEqual(schemes, [['light', 'light'], ['dark', 'dark']]);
        for (const [theme, found] of Object.entries(out)) {
          for (const [name, value] of Object.entries(found)) assert.ok(value >= 4.5, `${theme} ${name}: ${value.toFixed(2)}`);
        }
      } finally {
        env.cleanup();
      }
    });

    it('T1-F12-07: Study sections, Overview and PolyNotebooks meet WCAG AA in both themes', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({ theme: 'dark' });
        const { NotebookStore } = require('../../src/services/notebookStore');
        const store = new NotebookStore({ dataDir: env.dataDir });
        const book = store.createNode({ kind: 'notebook', title: 'IT6011 Networks', courseCode: 'IT6011' });
        store.createNode({ parentId: book.id, title: 'Week 1', markdown: 'Transport layer [[Week 2]] #IT6011 @[[IT6011 Networks]]\n\n![[Week 2]]' });
        store.createNode({ parentId: book.id, title: 'Week 2', markdown: 'back to [[Week 1]]' });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          timeoutMs: 45000,
          script: `(async () => {
            const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            const rgba = (c) => { const n = (String(c).match(/[\\d.]+/g) || []).map(Number); return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1]; };
            const lum = (c) => { const s = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2]; };
            const behind = (el) => {
              const layers = [];
              for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
              return layers.reverse().reduce((under, c) => [0, 1, 2].map((k) => c[k] * c[3] + under[k] * (1 - c[3])), [255, 255, 255]);
            };
            const ratio = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
            await wait(1500);
            document.querySelector('[data-nav="study"]').click();
            const out = {};
            for (const theme of ['light', 'dark']) {
              await window.polykit.theme.set(theme);
              await wait(900);
              const found = {};
              const check = (name, selector) => { const el = document.querySelector(selector); found[name] = el ? ratio(rgba(getComputedStyle(el).color), behind(el)) : 0; };
              document.getElementById('study-tab-overview').click();
              await wait(700);
              check('tabActive', '#study-tab-overview');
              check('tab', '#study-tab-notes');
              check('statLabel', '.pk-ov-stat span');
              check('hint', '#ov-review-hint');
              check('recent', '#ov-recent .pk-nb-ref span');
              document.getElementById('study-tab-notes').click();
              await wait(700);
              [...document.querySelectorAll('#nb-tree [role="treeitem"]')].find((r) => r.textContent.includes('IT6011')).click();
              await wait(400);
              check('folderTitle', '#nb-folder h2');
              [...document.querySelectorAll('#nb-tree [role="treeitem"]')].find((r) => r.textContent.includes('Week 1')).click();
              await wait(900);
              check('treeRow', '#nb-tree .pk-nb-row.is-selected .pk-nb-name');
              check('treeHeading', '#nb-tree .pk-nb-heading');
              check('crumbs', '#nb-crumbs');
              check('title', '#nb-title');
              check('editor', '#nb-editor');
              check('chip', '#nb-chips .pk-nb-chip');
              check('tagChip', '#nb-chips .pk-nb-chip.is-tag');
              check('reference', '#nb-refs .pk-nb-ref span');
              check('notebookPill', '#nb-editor .pk-nb-pill');
              check('embedTitle', '#nb-editor .pk-transclude-head strong');
              check('embedText', '#nb-editor .pk-transclude .ProseMirror');
              check('referenceTitle', '#nb-refs .pk-nb-panel-title');
              out[theme] = found;
            }
            return out;
          })()`,
        });
        assert.ok(smoke.report, smoke.stderr);
        assert.equal(smoke.report.error, null);
        for (const [theme, found] of Object.entries(smoke.report.customResult)) {
          for (const [name, value] of Object.entries(found)) assert.ok(value >= 4.5, `${theme} ${name}: ${value.toFixed(2)}`);
        }
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F13: Dashboard with Integrated University Schedule (5 cases)
  // ==========================================================================
  describe('F13: Dashboard with Integrated Class Timetable', () => {
    it('T1-F13-01: Dashboard renders student overview alongside the saved class timetable', async () => {
      const env = createHermeticEnv();
      try {
        env.seedCampusData({ schedule: CLASS_SCHEDULE });
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId, fullname: STUDENT.fullName } },
        });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(async () => {
            await new Promise((r) => setTimeout(r, 700));
            return { text: document.body.innerText };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.match(smoke.report.customResult.text, /Software Engineering Studio|IT\s*6011/);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F13-02: Dashboard class boxes display course code, title, time, instructor and Online / TBA', async () => {
      const env = createHermeticEnv();
      try {
        env.seedCampusData({ schedule: CLASS_SCHEDULE });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(async () => {
            await new Promise((r) => setTimeout(r, 800));
            return { text: document.body.innerText, tips: [...document.querySelectorAll('.uni-tt-block')].map((b) => b.title).join('\\n') };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        const { text, tips } = smoke.report.customResult;
        assert.match(text, /Online \/ TBA/);
        // A class box shows what fits; the course code, title and instructor are always in its tooltip.
        assert.match(tips, /IT 6011 · Software Engineering Studio/);
        assert.match(tips, /Instructor: /);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F13-03: Dashboard Up Next card highlights next upcoming class or Moodle deadline', async () => {
      const env = createHermeticEnv();
      try {
        env.seedConfig({
          moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
        });
        env.seedCampusData({ schedule: CLASS_SCHEDULE });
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
        assert.match(smoke.report.customResult.text, /Up Next|Sprint 2 Architecture Brief|IT\s*6011/i);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F13-04: Moodle deadlines, upcoming quizzes, and announcements panels render on Dashboard', async () => {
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
            // Moodle data arrives after the first paint; slow CI machines need more than a fixed wait.
            for (let i = 0; i < 75 && !/Sprint 2 Architecture Brief/.test(document.body.innerText); i++) {
              await new Promise((r) => setTimeout(r, 200));
            }
            return { text: document.body.innerText };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.match(smoke.report.customResult.text, /Sprint 2 Architecture Brief/);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F13-05: with no timetable saved, Dashboard shows a non-blocking Settings prompt while Moodle panels render', async () => {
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
            // Moodle data arrives after the first paint; slow CI machines need more than a fixed wait.
            for (let i = 0; i < 75 && !/Sprint 2 Architecture Brief/.test(document.body.innerText); i++) {
              await new Promise((r) => setTimeout(r, 200));
            }
            return { text: document.body.innerText };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.match(smoke.report.customResult.text, /Sprint 2 Architecture Brief/);
        assert.match(smoke.report.customResult.text, /Settings|timetable/i);
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F14: Moodle Hub, IDE & Settings Views
  // ==========================================================================
  describe('F14: Moodle Hub, IDE & Settings Views', () => {
    it('T1-F14-01: Settings view exposes Moodle login/clear, the timetable editor, addons, Theme toggle, Notifier, and Topbar prefs', async () => {
      const env = createHermeticEnv();
      try {
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(() => {
            document.querySelector('[data-view="settings"]')?.click();
            const search = document.getElementById('settings-search-input');
            const type = (value) => {
              search.value = value;
              search.dispatchEvent(new Event('input'));
              const view = document.getElementById('view-settings');
              return {
                rows: [...view.querySelectorAll('.settings-row, .card')].filter((el) => el.offsetParent).map((el) => el.innerText.split('\\n')[0]),
                hits: view.querySelectorAll('.pk-set-hit').length,
                empty: view.querySelector('.pk-set-empty:not(.hidden)')?.textContent || '',
              };
            };
            const found = { zoom: type('interface ZOOM'), synonym: type('dark mode'), field: type('security token'), none: type('zzqqxx'), cleared: type('') };
            return {
              found,
              text: document.body.innerText,
              inputs: document.querySelectorAll('#view-settings input, [data-panel="settings"] input').length,
              ids: ['set-moodle-url', 'btn-set-moodle-save', 'set-timetable-card', 'set-addon-file', 'btn-set-addons-restart'].filter((id) => document.getElementById(id)),
            };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        const { found } = smoke.report.customResult;
        assert.ok(found.zoom.rows.includes('Interface Zoom') && !found.zoom.rows.includes('Appearance Theme'), String(found.zoom.rows));
        assert.ok(found.synonym.rows.includes('Appearance Theme'), String(found.synonym.rows));
        assert.ok(found.field.hits > 0, 'the matching control inside a card is marked');
        assert.match(found.none.empty, /No settings match/);
        assert.equal(found.none.rows.length, 0);
        // Without a search, one section shows again: Accounts.
        assert.ok(found.cleared.rows.length > 0 && !found.cleared.rows.includes('Interface Zoom') && !found.cleared.empty && !found.cleared.hits, String(found.cleared.rows));
        assert.match(smoke.report.customResult.text, /Settings/i);
        assert.deepEqual(smoke.report.customResult.ids, ['set-moodle-url', 'btn-set-moodle-save', 'set-timetable-card', 'set-addon-file', 'btn-set-addons-restart']);
        assert.ok(smoke.report.customResult.inputs >= 2);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F14-03: Moodle Hub exposes Assignments, Courses, Quizzes, Grades, Notifications, and iCal Copy button', async () => {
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
            document.querySelector('[data-view="moodle"]')?.click();
            await new Promise((r) => setTimeout(r, 600));
            return { text: document.body.innerText };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.match(smoke.report.customResult.text, /Quizzes|Calendar|\.ics/i);
      } finally {
        env.cleanup();
      }
    });

    it('T1-F14-05: IDE & Alerts view renders unpacked MCP JSON configs for VS Code and Antigravity plus Notifier controls', async () => {
      const env = createHermeticEnv();
      try {
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          rewriteMap: suite.rewriteMap,
          script: `(async () => {
            document.querySelector('[data-view="ide"]')?.click();
            // The server may retry a busy port before it answers, so wait for the config itself.
            for (let i = 0; i < 100 && document.getElementById('mcp-stdio-cmd-pre').textContent === 'Loading...'; i++) {
              await new Promise((r) => setTimeout(r, 100));
            }
            const raw = document.getElementById('mcp-manual-details');
            const startsCollapsed = !raw.open;
            raw.querySelector('summary').click();
            await new Promise((r) => setTimeout(r, 100));
            return { text: document.body.innerText, startsCollapsed };
          })()`,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.equal(smoke.report.customResult.startsCollapsed, true);
        assert.match(smoke.report.customResult.text, /mcpServer\.js/);
        assert.match(smoke.report.customResult.text, /VS Code|Antigravity/i);
      } finally {
        env.cleanup();
      }
    });
  });

  // ==========================================================================
  // F15: Windows & macOS Packaging, Icons, Legacy Exclusion & CI (5 cases)
  // ==========================================================================
  describe('F15: Windows & macOS Packaging, Icons, Legacy Exclusion & CI', () => {
    it('T1-F15-01: assets directory contains non-empty valid icon.ico, icon.icns, icon.png, trayTemplate.png, and trayTemplate@2x.png', () => {
      for (const rel of ['assets/icon.ico', 'assets/icon.icns', 'assets/icon.png', 'assets/trayTemplate.png', 'assets/trayTemplate@2x.png']) {
        const full = path.join(ROOT_DIR, rel);
        assert.ok(fs.existsSync(full), `Missing asset: ${rel}`);
        assert.ok(fs.statSync(full).size > 0, `Empty asset: ${rel}`);
      }
    });

    it('T1-F15-02: package.json build.asarUnpack includes src/mcp/** and build.files excludes legacy Python/static/tests', () => {
      const res = auditPackageJsonConfig(ROOT_DIR);
      assert.equal(res.ok, true, res.issues.join('; '));
    });

    it('T1-F15-03: package.json build.win configures nsis and build.mac + build.dmg configure Applications drag-and-drop', () => {
      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
      const winTargets = (pkg.build?.win?.target || []).map((x) => (typeof x === 'string' ? x : x.target));
      assert.ok(winTargets.includes('nsis'));
      assert.ok(pkg.build?.mac);
      assert.ok(pkg.build?.dmg);
    });

    it('T1-F15-04: .github/workflows/build-macos.yml exists, targets macos-latest, runs tests and macOS dmg build', () => {
      const wf = readFileSafe('.github/workflows/build-macos.yml');
      assert.match(wf, /macos-latest/);
      assert.match(wf, /npm test|node --test/);
      assert.match(wf, /build:mac|electron-builder/);
      assertNoForbiddenPersonalData(wf, 'build-macos.yml');
    });

    it('T1-F15-05: packaged build or build config excludes legacy Python files and includes unpacked MCP server', () => {
      const unpackedDir = path.join(ROOT_DIR, 'dist', 'win-unpacked');
      if (fs.existsSync(unpackedDir)) {
        const audit = auditPackagedBuild(ROOT_DIR, { unpackedDir });
        assert.equal(audit.ok, true, JSON.stringify(audit));
        return;
      }
      const pkgAudit = auditPackageJsonConfig(ROOT_DIR);
      assert.equal(pkgAudit.ok, true, pkgAudit.issues.join('; '));
    });
  });

  describe('F16: Vendored offline editor and pdf.js (PolyNotebooks N0)', () => {
    async function runInApp(script) {
      const env = createHermeticEnv();
      try {
        env.seedConfig({ theme: 'dark' });
        const smoke = await runElectronSmoke({
          dataDir: env.dataDir,
          configPath: env.configPath,
          electronUserData: env.electronUserData,
          offscreen: true,
          timeoutMs: 30000,
          extraEnv: { POLYKIT_SMOKE_RECORD_NETWORK: '1' },
          script,
        });
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.ok(smoke.report && smoke.report.ok, JSON.stringify(smoke.report));
        assert.deepEqual(smoke.report.consoleErrors, []);
        return smoke.report;
      } finally {
        env.cleanup();
      }
    }

    const PROBE = `
      const violations = [];
      document.addEventListener('securitypolicyviolation', (e) => violations.push(e.violatedDirective + ' ' + e.blockedURI));
      const settle = () => new Promise((r) => setTimeout(r, 200));
    `;

    it('T1-F16-01: editor bundle runs under the production CSP with no violations, network or injected styles', async () => {
      const report = await runInApp(`(async () => {
        ${PROBE}
        const load = (tag, props) => new Promise((resolve, reject) => {
          const el = Object.assign(document.createElement(tag), props, { onload: resolve, onerror: () => reject(new Error('load ' + tag)) });
          document.head.appendChild(el);
        });
        await load('link', { rel: 'stylesheet', href: './vendor/editor/editor.css' });
        await load('script', { src: './vendor/editor/polykit-editor.js' });
        const stylesBefore = document.querySelectorAll('style').length;
        const host = document.body.appendChild(document.createElement('div'));
        const markdown = '# عنوان\\n\\n- [ ] task\\n\\n| a | b |\\n| --- | --- |\\n| 1 | 2 |\\n\\n![remote](https://example.com/p.png)';
        const editor = window.PolyKitEditorKit.createEditor({ element: host, markdown, placeholder: 'Write' });
        const started = performance.now();
        editor.commands.focus('end');
        editor.commands.insertContent(' typed');
        const saved = editor.getMarkdown();
        const editMs = performance.now() - started;
        const result = {
          saved,
          editMs,
          editable: Boolean(host.querySelector('.ProseMirror[contenteditable="true"]')),
          remoteSrc: Boolean(host.querySelector('img[src^="http"]')),
          injectedStyles: document.querySelectorAll('style').length - stylesBefore,
        };
        await settle();
        editor.destroy();
        host.remove();
        return { ...result, violations };
      })()`);
      const r = report.customResult;
      assert.deepEqual(r.violations, []);
      assert.deepEqual(report.networkRequests, []);
      assert.equal(r.editable, true);
      assert.equal(r.remoteSrc, false);
      assert.equal(r.injectedStyles, 0);
      assert.match(r.saved, /^# عنوان\n\n- \[ \] task/);
      assert.match(r.saved, /typed/);
      assert.ok(r.editMs < 500, `edit + save took ${r.editMs} ms`);
    });

    it('T1-F16-02: pdf.js opens a document in a real worker under the production CSP, offline', async () => {
      const report = await runInApp(`(async () => {
        ${PROBE}
        const base = new URL('./vendor/pdfjs/', document.baseURI).href;
        const pdfjs = await import(base + 'pdf.min.mjs');
        const worker = new Worker(base + 'pdf.worker.min.mjs', { type: 'module' });
        const failed = new Promise((_, reject) => worker.addEventListener('error', () => reject(new Error('worker failed'))));
        pdfjs.GlobalWorkerOptions.workerPort = worker;
        const objects = [
          '<< /Type /Catalog /Pages 2 0 R >>',
          '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
          '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
          '<< /Length 37 >>\\nstream\\nBT /F1 12 Tf 10 50 Td (PolyKit) Tj ET\\nendstream',
          '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        ];
        let body = '%PDF-1.4\\n';
        const offsets = objects.map((object, i) => { const at = body.length; body += (i + 1) + ' 0 obj\\n' + object + '\\nendobj\\n'; return at; });
        const xref = body.length;
        body += 'xref\\n0 6\\n0000000000 65535 f \\n' + offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \\n').join('');
        body += 'trailer\\n<< /Size 6 /Root 1 0 R >>\\nstartxref\\n' + xref + '\\n%%EOF';
        const open = pdfjs.getDocument({
          data: new TextEncoder().encode(body),
          isEvalSupported: false,
          useWasm: false,
          wasmUrl: base + 'wasm/',
          cMapUrl: base + 'cmaps/',
          standardFontDataUrl: base + 'standard_fonts/',
        });
        const doc = await Promise.race([open.promise, failed]);
        const page = await doc.getPage(1);
        const text = (await page.getTextContent()).items.map((item) => item.str).join('');
        const viewport = page.getViewport({ scale: 1 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvas, viewport }).promise;
        const painted = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 0 && v < 128);
        await settle();
        const numPages = doc.numPages;
        await open.destroy();
        worker.terminate();
        return { numPages, text, painted, violations };
      })()`);
      assert.deepEqual(report.customResult.violations, []);
      assert.deepEqual(report.networkRequests, []);
      assert.equal(report.customResult.numPages, 1);
      assert.equal(report.customResult.text, 'PolyKit');
      assert.equal(report.customResult.painted, true);
    });
  });
});
