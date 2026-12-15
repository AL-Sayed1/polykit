'use strict';

const fs = require('node:fs');
const { EXPECTED_MCP_TOOL_COUNT, EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
const path = require('node:path');
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createMockPortalSuite } = require('./helpers/mockServers');
const { installFetchRewriter } = require('./helpers/fetchRewriter');
const {
  ROOT_DIR,
  createHermeticEnv,
  createMcpClient,
  runElectronSmoke, placeWidgetsOnToday,
  createElectronMockHarness,
} = require('./helpers/testEnv');
const {
  auditWorkingRepo,
  auditPackageJsonConfig,
} = require('./helpers/privacyAudit');
const {
  STUDENT,
  CLASS_SCHEDULE,
  assertNoForbiddenPersonalData,
} = require('./fixtures/syntheticData');
const {
  assertValidConfig,
  assertValidMoodleCourses,
  assertValidMoodleQuizzes,
  assertValidMoodleIcs,
  assertValidMcpDashboard,
  assertValidMcpConfig,
} = require('./fixtures/schemaValidators');

const { createConfigStore } = require('../../src/services/configStore');
const { MoodleClient } = require('../../src/services/moodleClient');
const { DeadlineNotifier } = require('../../src/services/notifier');

const isProgressive = process.env.POLYKIT_E2E_PROGRESSIVE === '1';

function hasM2() {
  return fs.existsSync(path.join(ROOT_DIR, 'src', 'main', 'topbar.js'));
}

function hasM3() {
  if (!hasM2()) return false;
  const htmlPath = path.join(ROOT_DIR, 'src', 'renderer', 'index.html');
  if (!fs.existsSync(htmlPath)) return false;
  const html = fs.readFileSync(htmlPath, 'utf8');
  return (
    /data-nav=["']settings["']|view-settings/i.test(html) &&
    /data-nav=["']moodle["']|view-moodle/i.test(html)
  );
}

function hasM4PkgConfig() {
  const pkgAudit = auditPackageJsonConfig(ROOT_DIR);
  return (
    pkgAudit.hasMcpUnpack &&
    fs.existsSync(path.join(ROOT_DIR, 'assets', 'icon.ico')) &&
    fs.existsSync(path.join(ROOT_DIR, '.github', 'workflows', 'build-macos.yml'))
  );
}

async function setupContext({ seedMoodle = false, seedSchedule = false, configExtra = {} } = {}) {
  const suite = await createMockPortalSuite();
  const restoreFetch = installFetchRewriter(suite.rewriteMap, { blockExternal: true });
  const env = createHermeticEnv();

  const seed = {
    moodle: {
      base_url: suite.urls.moodle,
      token: seedMoodle ? STUDENT.moodleToken : '',
      user_info: seedMoodle
        ? {
            userid: STUDENT.moodleUserId,
            username: STUDENT.id.toLowerCase(),
            fullname: STUDENT.fullName,
          }
        : null,
    },
    ...configExtra,
  };
  env.seedConfig(seed);
  if (seedSchedule) env.seedCampusData({ schedule: CLASS_SCHEDULE });

  const store = createConfigStore({ configPath: env.configPath, dataDir: env.dataDir });

  let closed = false;
  async function cleanup() {
    if (closed) return;
    closed = true;
    restoreFetch();
    try {
      env.assertNoNewRepoArtifacts();
    } finally {
      env.cleanup();
      await suite.close();
    }
  }

  return { suite, restoreFetch, env, store, cleanup };
}

describe('Tier 3: Cross-Feature Pairwise Interactions', () => {
  it('T3-PW-01: F1 ConfigStore x F8 MoodleClient — desktop login persists token and new MoodleClient auto-hydrates', async () => {
    const ctx = await setupContext({ seedMoodle: false });
    try {
      const client1 = new MoodleClient({ configStore: ctx.store });
      assert.equal(client1.isAuthenticated, false);

      const user = await client1.loginWithCredentials(STUDENT.id, STUDENT.password, ctx.suite.urls.moodle);
      assert.equal(user.userid, STUDENT.moodleUserId);

      const saved = ctx.env.readConfig();
      assertValidConfig(saved);
      assert.equal(saved.moodle.token, STUDENT.moodleToken);
      assert.equal(saved.moodle.base_url, ctx.suite.urls.moodle);

      const client2 = new MoodleClient({ configStore: ctx.store });
      assert.equal(client2.isAuthenticated, true);
      assert.equal(client2.token, STUDENT.moodleToken);

      const courses = await client2.getCourses();
      assertValidMoodleCourses(courses);
      assert.ok(courses.some((c) => c.id === 701 && c.is_active));
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-02: F1 ConfigStore x F9 MCP Server — desktop Moodle login unlocks stdio MCP tools immediately without restart', async () => {
    const ctx = await setupContext({ seedMoodle: false });
    const mcp = createMcpClient({
      env: ctx.env.getChildEnv(),
      rewriteMap: ctx.suite.rewriteMap,
    });
    try {
      const serverInfo = await mcp.initialize();
      assert.equal(serverInfo.name, 'PolyKit');

      const tools = await mcp.listTools();
      assert.equal(tools.length, EXPECTED_MCP_TOOL_COUNT);

      // Before desktop login, MCP returns structured auth error
      const before = await mcp.callTool('polykit_moodle_courses', { action: 'list' });
      assert.match(before.data.error || '', /Not logged in/i);

      // Desktop logs in and persists token to shared POLYKIT_DATA_DIR/config.json
      const desktopMoodle = new MoodleClient({ configStore: ctx.store });
      await desktopMoodle.loginWithCredentials(STUDENT.id, STUDENT.password, ctx.suite.urls.moodle);

      // Without restarting MCP process, tools immediately work
      const afterCourses = await mcp.callTool('polykit_moodle_courses', { action: 'list', include_past: false });
      assert.ok(Array.isArray(afterCourses.data));
      assertValidMoodleCourses(afterCourses.data);
      assert.equal(afterCourses.data.some((c) => c.id === 699), false);

      const afterDash = await mcp.callTool('polykit_moodle_courses', { action: 'dashboard' });
      assertValidMcpDashboard(afterDash.data);
    } finally {
      await mcp.close();
      await ctx.cleanup();
    }
  });

  it('T3-PW-10: F8 Moodle Quizzes x Calendar .ics export — quiz and assignment deadlines export to valid VCALENDAR', async () => {
    const ctx = await setupContext({ seedMoodle: true });
    try {
      const moodle = new MoodleClient({ configStore: ctx.store });
      const quizzes = await moodle.getQuizzes();
      assertValidMoodleQuizzes(quizzes);
      assert.ok(quizzes.length >= 2);

      const dash = await moodle.getDashboardSummary();
      assert.ok(dash.upcoming_events.some((e) => e.modulename === 'assign'));
      assert.ok(dash.upcoming_events.some((e) => e.modulename === 'quiz'));

      const cal = await moodle.getCalendarExportUrl();
      assert.match(cal.url, /export_execute\.php/);
      const icsRes = await globalThis.fetch(cal.url);
      assert.equal(icsRes.status, 200);
      const icsText = await icsRes.text();
      assertValidMoodleIcs(icsText);
      assert.match(icsText, /Sprint 2 Architecture Brief/);
      assert.match(icsText, /Quiz 1/);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-11: F8 Moodle draft upload x F9 MCP confirm=true submit — end-to-end draft-to-submitted state transition', async () => {
    const ctx = await setupContext({ seedMoodle: true });
    const mcp = createMcpClient({
      env: ctx.env.getChildEnv(),
      rewriteMap: ctx.suite.rewriteMap,
    });
    try {
      const solPath = ctx.env.writeWorkspaceFile('solution.py', 'print("synthetic draft")\n');
      const moodle = new MoodleClient({ configStore: ctx.store });

      const draftRes = await moodle.saveAssignmentDraft(501, {
        onlineText: 'Draft solution notes',
        filePaths: [solPath],
      });
      assert.equal(draftRes.success, true);
      assert.equal(draftRes.mode, 'draft');

      const statusDraft = await moodle.getSubmissionStatus(501, true);
      assert.equal(statusDraft.status, 'draft');
      assert.ok(statusDraft.submitted_files.some((f) => f.filename === 'solution.py'));

      await mcp.initialize();

      const gone = await mcp.callTool('polykit_submit_assignment', { assignment_id: 501, confirm: true }).catch((err) => ({ error: err.message }));
      assert.match(JSON.stringify(gone), /not found/i, 'no MCP tool submits work');
      assert.equal((await moodle.getSubmissionStatus(501, true)).status, 'draft');

      // Submitting stays a desktop action
      assert.equal((await moodle.submitAssignment(501, true)).mode, 'submitted');

      const statusAfter = await moodle.getSubmissionStatus(501, true);
      assert.equal(statusAfter.status, 'submitted');
    } finally {
      await mcp.close();
      await ctx.cleanup();
    }
  });

  it('T3-PW-12: F9 DeadlineNotifier x F8 submit — submitting assignment suppresses subsequent threshold alerts', async () => {
    const ctx = await setupContext({ seedMoodle: true });
    try {
      const moodle = new MoodleClient({ configStore: ctx.store });
      const fired = [];
      const notifier = new DeadlineNotifier(moodle, {
        statePath: ctx.env.notifiedPath,
        notifyFn: (title, body) => fired.push({ title, body }),
      });
      notifier.updateSettings({ enabled: true, thresholds_hours: [48, 24, 6, 2] });

      const first = await notifier.checkOnce(true);
      assert.ok(first.some((item) => item.key === '501:6'));
      assert.equal(fs.existsSync(ctx.env.notifiedPath), true);

      const draftPath = ctx.env.writeWorkspaceFile('brief.txt', 'final brief');
      await moodle.saveAssignmentDraft(501, { onlineText: 'final brief', filePaths: [draftPath] });
      assert.equal((await moodle.submitAssignment(501, true)).success, true);

      // Even if a closer threshold (5h) is configured, submitted assignment 501 is suppressed
      moodle.clearCache();
      notifier.updateSettings({ thresholds_hours: [48, 24, 6, 5, 2] });
      const second = await notifier.checkOnce(true);
      assert.equal(second.some((item) => item.assign_id === 501), false);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-13: F10 Topbar x F4/F8 Next Event — topbar title and menu template reflect next class and Moodle deadline', async (t) => {
    if (isProgressive && !hasM2()) {
      t.skip('awaiting M2: src/main/topbar.js');
      return;
    }

    const ctx = await setupContext({ seedSchedule: true, seedMoodle: true });
    const harness = createElectronMockHarness({ dataDir: ctx.env.dataDir, platform: 'darwin' });
    try {
      harness.loadMain();
      const moodle = new MoodleClient({ configStore: ctx.store });
      const [schedRes, dash] = await Promise.all([harness.invokeIpc('schedule:get'), moodle.getDashboardSummary()]);
      const sched = schedRes.data || schedRes.schedule || schedRes;

      const topbarMod = harness.loadModule('src/main/topbar.js');
      const summary = {
        nextClass: sched.courses[0]
          ? {
              course: `${sched.courses[0].subject} ${sched.courses[0].courseNumber}`,
              time: sched.courses[0].meetings[0]?.beginTime || '1000',
              location: sched.courses[0].meetings[0]?.locationLabel || 'Online / TBA',
            }
          : null,
        nextDeadline: dash.next_up
          ? { title: dash.next_up.name, hoursLeft: dash.next_up.hours_left }
          : null,
        show_next_event: true,
      };

      const title = topbarMod.formatTopbarTitle(summary);
      assert.equal(typeof title, 'string');
      assert.ok(title.length > 0 && !/undefined|null/i.test(title));
      assert.equal(topbarMod.formatTopbarTitle(null), 'PolyKit');

      const clicked = [];
      const tpl = topbarMod.buildTopbarMenuTemplate(summary, {
        onOpenApp: () => clicked.push('open'),
        onNavigate: (view) => clicked.push(`nav:${view}`),
        onRefresh: () => clicked.push('refresh'),
        onOpenPortal: () => clicked.push('portal'),
        onQuit: () => clicked.push('quit'),
      });
      const labels = tpl.map((item) => item.label || '').filter(Boolean).join(' | ');
      assert.match(labels, /Open PolyKit/i);
      assert.match(labels, /Settings/i);
      assert.match(labels, /Today \/ Schedule/i);
      assert.match(labels, /Quit/i);

      const appTpl = topbarMod.buildApplicationMenuTemplate({});
      assert.ok(Array.isArray(appTpl) && appTpl.length >= 3);

      const mgr = topbarMod.createTopbarManager({
        app: harness.electronMock.app,
        Tray: harness.electronMock.Tray,
        Menu: harness.electronMock.Menu,
        nativeImage: harness.electronMock.nativeImage,
        iconPath: path.join(ROOT_DIR, 'assets', 'trayTemplate.png'),
        onAction: () => {},
      });
      mgr.updateSummary(summary);
      assert.ok(harness.trayInstances.length >= 1);
    } finally {
      harness.restore();
      await ctx.cleanup();
    }
  });

  it('T3-PW-14: F11 IPC theme:set x F12 Electron reload persistence — theme survives win.reload() and updates CSS tokens', async (t) => {
    if (isProgressive && (!hasM2() || !hasM3())) {
      t.skip('awaiting M2/M3: theme:set IPC and renderer theme persistence');
      return;
    }

    const ctx = await setupContext({ configExtra: { theme: 'dark' } });
    try {
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        offscreen: true,
        testTheme: true,
        timeoutMs: 25000,
      });

      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.equal(smoke.report.ok, true, JSON.stringify(smoke.report));
      assert.equal(smoke.report.themePersistence.supported, true);
      assert.equal(smoke.report.themePersistence.storedLight, 'light');
      assert.equal(smoke.report.themePersistence.storedDark, 'dark');
      assert.notEqual(
        smoke.report.themePersistence.beforeBg,
        smoke.report.themePersistence.lightState.bg
      );
      assert.equal(ctx.env.readConfig().theme, 'dark');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-15: F11 IPC settings:clearCredentials(moodle) x F9 MCP — clearing Moodle invalidates MCP while the class timetable stays', async (t) => {
    if (isProgressive && !hasM2()) {
      t.skip('awaiting M2: settings:clearCredentials and schedule:* IPC handlers');
      return;
    }

    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    const mcp = createMcpClient({
      env: ctx.env.getChildEnv(),
      rewriteMap: ctx.suite.rewriteMap,
    });
    const harness = createElectronMockHarness({ dataDir: ctx.env.dataDir, platform: 'darwin' });
    try {
      await mcp.initialize();
      const before = await mcp.callTool('polykit_moodle_courses', { action: 'list' });
      assert.ok(Array.isArray(before.data));

      harness.loadMain();
      await harness.invokeIpc('settings:clearCredentials', 'moodle');

      const after = await mcp.callTool('polykit_moodle_courses', { action: 'list' });
      assert.match(after.data.error || '', /Not logged in/i);

      const sched = await harness.invokeIpc('schedule:get');
      assert.equal(sched.success, true);
      const courses = (sched.data || sched.schedule || {}).courses || [];
      assert.equal(courses.length, CLASS_SCHEDULE.courses.length);
    } finally {
      harness.restore();
      await mcp.close();
      await ctx.cleanup();
    }
  });

  it('T3-PW-16: F11 IPC moodle:mcpConfig x F15 package.json asarUnpack — unpacked mcp_script aligns with build.asarUnpack', async (t) => {
    if (isProgressive && !hasM4PkgConfig()) {
      t.skip('awaiting M4: package.json build.asarUnpack configuration');
      return;
    }

    const ctx = await setupContext();
    const harness = createElectronMockHarness({ dataDir: ctx.env.dataDir });
    try {
      harness.loadMain();
      const cfg = await harness.invokeIpc('moodle:mcpConfig');
      assertValidMcpConfig(cfg);
      assert.match(cfg.mcp_script.replace(/\\/g, '/'), /src\/mcp\/mcpServer\.js$/);

      const pkgAudit = auditPackageJsonConfig(ROOT_DIR);
      assert.equal(pkgAudit.ok, true, `package.json audit issues: ${pkgAudit.issues.join('; ')}`);
      assert.equal(pkgAudit.hasMcpUnpack, true);
    } finally {
      harness.restore();
      await ctx.cleanup();
    }
  });

  it('T3-PW-17: F12 Dark/Light themes x F13/F14 all rendered views — contrast, zero overflow, and zero JS errors across views', async (t) => {
    if (isProgressive && !hasM3()) {
      t.skip('awaiting M3: redesigned renderer views and dark/light themes');
      return;
    }

    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const script = `(async () => {
        const navIds = ['dashboard', 'tasks', 'calendar', 'moodle', 'study', 'ide', 'settings'];
        const results = [];
        for (const theme of ['dark', 'light']) {
          if (window.polykit?.theme?.set) {
            await window.polykit.theme.set(theme);
          }
          await new Promise((r) => setTimeout(r, 80));
          for (const view of navIds) {
            const btn = document.querySelector('[data-nav="' + view + '"]');
            if (btn) btn.click();
            await new Promise((r) => setTimeout(r, 80));
            const docEl = document.documentElement;
            const cs = getComputedStyle(document.body);
            results.push({
              theme,
              view,
              hasBtn: Boolean(btn),
              overflowX: docEl.scrollWidth > docEl.clientWidth + 2,
              bg: cs.backgroundColor,
              fg: cs.color,
              bodyHeight: document.body.getBoundingClientRect().height,
            });
          }
        }
        return results;
      })()`;

      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        offscreen: true,
        script,
        timeoutMs: 25000,
      });

      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.equal(smoke.report.ok, true, JSON.stringify(smoke.report));
      assert.ok(Array.isArray(smoke.report.customResult));
      for (const entry of smoke.report.customResult) {
        assert.equal(entry.hasBtn, true, `Missing nav button for view ${entry.view}`);
        assert.equal(entry.overflowX, false, `Horizontal overflow in ${entry.theme}/${entry.view}`);
        assert.ok(entry.bodyHeight > 0);
        assert.notEqual(entry.bg, entry.fg);
      }
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-18: F2 Privacy Scrub x F1 POLYKIT_DATA_DIR isolation — onboarding, downloads, and notifier write zero repo-root artifacts', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      ctx.env.assertNoRepoArtifacts();

      const moodle = new MoodleClient({ configStore: ctx.store });
      await moodle.loginWithCredentials(STUDENT.id, STUDENT.password, ctx.suite.urls.moodle);


      const dlTarget = path.join(ctx.store.getDefaultDownloadsDir(), 'starter_code.py');
      await moodle.downloadFile(
        `${ctx.suite.urls.moodle}/webservice/pluginfile.php/99/mod_assign/introattachment/501/starter_code.py`,
        dlTarget
      );
      assert.equal(fs.existsSync(dlTarget), true);

      const notifier = new DeadlineNotifier(moodle, { statePath: ctx.store.getNotifiedPath() });
      await notifier.checkOnce(false);

      assert.equal(fs.existsSync(ctx.env.configPath), true);
      assert.equal(fs.existsSync(ctx.env.notifiedPath), true);
      assertNoForbiddenPersonalData(ctx.env.readConfig(), 'hermetic config');

      ctx.env.assertNoNewRepoArtifacts();
      const repoAudit = auditWorkingRepo(ROOT_DIR, { includeStatic: true, checkConfigDotfilesInSrc: true });
      assert.equal(repoAudit.ok, true, `Repo audit failed: ${JSON.stringify(repoAudit)}`);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-20: F15 Legacy Python exclusion x F9/F11 Node/Electron runtime — MCP and Electron run cleanly without Python', async () => {
    const ctx = await setupContext({ seedMoodle: true });
    const mcp = createMcpClient({
      env: { ...ctx.env.getChildEnv(), PYTHONPATH: '', PYTHONHOME: '' },
      rewriteMap: ctx.suite.rewriteMap,
    });
    try {
      // Package build.files must never include legacy *.py / static/ / tests/
      const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
      const positiveFiles = (pkg.build?.files || []).filter((p) => !String(p).startsWith('!'));
      assert.equal(
        /\.py\b|static\/|tests\//.test(positiveFiles.join(' ')),
        false,
        `Legacy Python/static paths found in build.files: ${JSON.stringify(positiveFiles)}`
      );

      if (hasM4PkgConfig() || !isProgressive) {
        const pkgAudit = auditPackageJsonConfig(ROOT_DIR);
        assert.equal(pkgAudit.ok, true, `package.json audit issues: ${pkgAudit.issues.join('; ')}`);
      }

      // Node MCP server & Electron both run completely independent of Python
      await mcp.initialize();
      const courses = await mcp.callTool('polykit_moodle_courses', { action: 'list' });
      assertValidMoodleCourses(courses.data);

      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        offscreen: true,
        timeoutMs: 20000,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.equal(smoke.report.ok, true);
      assert.ok(smoke.report.pngBytes > 0);
    } finally {
      await mcp.close();
      await ctx.cleanup();
    }
  });

  it('T3-PW-21: Today widgets (Stage 15) unmount + re-mount in the real renderer without leaked timers; hiding Today pauses its ticks', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const script = `(async () => {
        await new Promise((r) => setTimeout(r, 900));
        const reg = window.PolyKitTodayWidgets.getRegistry('today');
        const T = window.PolyKitTimers;
        const ids = reg.ids();
        const perWidget = [];
        for (const id of ids) {
          const before = T.activeCount();
          const mountedBefore = reg.isMounted(id);
          reg.unmount(id);
          const afterUnmount = T.activeCount();
          reg.mount(id);
          perWidget.push({ id, mountedBefore, before, afterUnmount, afterRemount: T.activeCount(), mounted: reg.isMounted(id) });
        }
        const strip = document.getElementById('dash-instructors-strip');
        const stripHiddenBefore = strip.classList.contains('hidden');
        document.getElementById('btn-dash-instructors-toggle').click();
        const toggledOnce = strip.classList.contains('hidden') !== stripHiddenBefore;
        const visibleCount = T.activeCount();
        document.querySelector('.nav-btn[data-nav="tasks"]').click();
        await new Promise((r) => setTimeout(r, 50));
        const hiddenCount = T.activeCount();
        document.querySelector('.nav-btn[data-nav="dashboard"]').click();
        await new Promise((r) => setTimeout(r, 50));
        return { ids, perWidget, toggledOnce, visibleCount, hiddenCount, shownAgain: T.activeCount() };
      })()`;
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        offscreen: true,
        script,
        timeoutMs: 25000,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.equal(smoke.report.ok, true, JSON.stringify(smoke.report));
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      for (const id of ['greeting', 'connect-banners', 'stat-cards', 'spotlight-hero', 'pinned-strip', 'timetable',
        'quick-tasks', 'deadlines', 'announcements', 'moodle-updates', 'kip-companion', 'milestones']) {
        assert.ok(r.ids.includes(id), `widget ${id} registered`);
      }
      const shelfOnly = ['stat-cards']; // not on the default board: it waits on the shelf until someone adds it
      for (const w of r.perWidget) {
        assert.equal(w.mountedBefore, !shelfOnly.includes(w.id), `${w.id} mounted at startup only when it is on the board`);
        assert.equal(w.mounted, true, `${w.id} re-mounted`);
        assert.ok(w.afterUnmount <= w.before, `${w.id}: unmount does not add timers`);
        assert.equal(w.afterRemount, w.before, `${w.id}: re-mount returns to the baseline timer count`);
      }
      assert.equal(r.toggledOnce, true, 're-mounted widgets bind their listeners exactly once');
      assert.ok(r.hiddenCount <= r.visibleCount - 2, `hiding Today stops the hero + Kip ticks (${r.visibleCount} -> ${r.hiddenCount})`);
      assert.equal(r.shownAgain, r.visibleCount, 'showing Today restarts them');
    } finally {
      await ctx.cleanup();
    }
  });
  it('T3-PW-22: K3 Moodle quiz import x K4 local CodeRunner — imported coderunner cards + a Node card graded to 100% through the real IPC', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const script = `(async () => {
        const pk = window.polykit;
        const imp = await pk.study.importQuizAttempts({ selections: [{ attemptId: 11, quizName: 'Sample' }], createNew: true, courseCode: 'IT1000', title: 'CR import' });
        const impDeck = imp.success ? (await pk.study.getDeck(imp.deck.id)).deck : null;
        const crCards = (impDeck?.cards || []).filter((c) => c.type === 'coderunner').map((c) => ({ language: c.language, tests: (c.testCases || []).length, codeTemplate: c.codeTemplate }));
        const made = await pk.study.createDeck({ title: 'JS', courseCode: 'IT1000', cards: [{ type: 'coderunner', prompt: 'Write add(a, b).', language: 'nodejs', test_cases: [{ code: 'console.log(add(2, 3))', expected: '5', use_as_example: true }, { code: 'console.log(add(-1, 1))', expected: '0', hidden: true }] }] });
        const deck = (await pk.study.getDeck(made.deck.id)).deck;
        const card = deck.cards[0];
        const source = 'function add(a, b) { return a + b; }';
        const beforeAck = await pk.coderunner.run({ deckId: deck.id, cardId: card.id, source, scope: 'all' });
        await pk.coderunner.acknowledge();
        const run = await pk.coderunner.run({ deckId: deck.id, cardId: card.id, source, scope: 'all' });
        const wrong = await pk.coderunner.run({ deckId: deck.id, cardId: card.id, source: 'function add(a, b) { return a - b; }', scope: 'examples' });
        const host = document.createElement('div');
        document.body.appendChild(host);
        const ed = window.PolyKitCodeEditor.create(host, { value: 'x = 1', language: 'python3' });
        ed.setValue('x = 2');
        const highlighted = host.querySelectorAll('.pk-tok-num').length > 0;
        ed.destroy();
        host.remove();
        return {
          imported: imp.success, crCards, beforeAck: beforeAck.code,
          status: run.result?.status, passCount: run.result?.passCount, total: run.result?.total,
          hiddenLeak: run.result?.results?.some((r) => r.hidden && ('expected' in r || 'got' in r)),
          wrongPass: wrong.result?.passCount, wrongTotal: wrong.result?.total, highlighted,
          widget: typeof window.PolyKitCoderunnerUi?.renderToolchainHint === 'function',
        };
      })()`;
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        offscreen: true,
        script,
        timeoutMs: 40000,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.equal(smoke.report.ok, true, JSON.stringify(smoke.report));
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.equal(r.imported, true);
      assert.ok(r.crCards.length >= 3, JSON.stringify(r.crCards));
      assert.ok(r.crCards.every((c) => c.tests >= 1), 'imported coderunner cards carry their example tests');
      assert.ok(r.crCards.some((c) => c.language === 'python3' && c.codeTemplate === 'function'));
      assert.equal(r.beforeAck, 'needs_ack', 'first run asks for the local-execution acknowledgement');
      assert.equal(r.status, 'ok');
      assert.equal(r.passCount, 2);
      assert.equal(r.total, 2);
      assert.equal(r.hiddenLeak, false);
      assert.equal(r.wrongPass, 0);
      assert.equal(r.wrongTotal, 1, 'examples scope runs only example tests');
      assert.equal(r.highlighted, true);
      assert.equal(r.widget, true);
    } finally {
      await ctx.cleanup();
    }
  });
  it('T3-PW-23: K8 Spotlight preview x edit — "+task" and "+pomo" are corrected in their forms before anything is created, and "+note" reaches the journal', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const script = `(async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const $ = (id) => document.getElementById(id);
        const mac = window.polykit.platform === 'darwin';
        await wait(900);
        const preview = async (text) => {
          $('btn-spotlight').click();
          await wait(80);
          const input = $('spotlight-input');
          input.value = text;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          await wait(250);
          return input;
        };
        const tasks = async () => (await window.polykit.tasks.getState()).todos.filter((t) => /chapter/i.test(t.title));

        await preview('+task read chapter four');
        document.querySelector('[data-sp-edit]').click();
        await wait(120);
        const before = (await tasks()).length;
        const sheetOpen = !$('task-create-sheet').classList.contains('hidden');
        const prefill = $('task-title-input').value;
        $('task-title-input').value = 'read chapter five';
        $('task-priority-input').value = 'high';
        $('task-create-form').requestSubmit();
        await wait(500);
        const created = (await tasks()).map((t) => [t.title, t.priority]);

        const input = await preview('+pomo 25/5 revise');
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', ctrlKey: !mac, metaKey: mac, bubbles: true, cancelable: true }));
        await wait(150);
        const pomoOpen = !$('pomodoro-sheet').classList.contains('hidden');
        const idleBeforeStart = $('pomo-phase-pill').textContent;
        const focusPrefill = $('pomo-focus-min').value;
        $('pomo-focus-min').value = '40';
        $('btn-pomo-footer-start').click();
        await wait(400);
        const [mm] = $('pomo-display-time').textContent.split(':').map(Number);
        const running = $('pomo-phase-pill').textContent;

        await preview('+pomo 15/3');
        document.querySelector('[data-sp-edit]').click();
        await wait(150);
        const startOverRunning = !$('btn-pomo-footer-start').classList.contains('hidden');
        $('btn-pomo-cancel').click();
        const [stillMm] = $('pomo-display-time').textContent.split(':').map(Number);

        const enter = (el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
        const noteInput = await preview('+note IT6011 ask about the rubric #exam');
        const chips = $('spotlight-results').textContent;
        enter(noteInput);
        let journal = '';
        for (let i = 0; i < 40 && !/rubric/.test(journal); i += 1) {
          await wait(100);
          journal = JSON.stringify(await window.polykit.notebook.readJournal({}));
        }
        enter(await preview('+note'));
        let journalOpen = false;
        for (let i = 0; i < 60 && !journalOpen; i += 1) {
          await wait(100);
          journalOpen = Boolean($('nb-days')) && $('study-section-notes').offsetParent !== null;
        }
        return { chips, journal, journalOpen, before, sheetOpen, prefill, created, pomoOpen, idleBeforeStart, focusPrefill, mm, running, startOverRunning, stillMm };
      })()`;
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        offscreen: true,
        script,
        timeoutMs: 40000,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.equal(smoke.report.ok, true, JSON.stringify(smoke.report));
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.equal(r.before, 0, 'Edit creates nothing by itself');
      assert.equal(r.sheetOpen, true);
      assert.match(r.prefill, /chapter four/i);
      assert.deepEqual(r.created, [['read chapter five', 'high']]);
      assert.equal(r.pomoOpen, true);
      assert.equal(r.idleBeforeStart, 'Idle', 'Edit starts no timer by itself');
      assert.equal(r.focusPrefill, '25');
      assert.ok(r.mm >= 39, `the corrected 40 minutes are used, got ${r.mm}`);
      assert.equal(r.running, 'Focus');
      assert.equal(r.startOverRunning, true);
      assert.ok(r.stillMm >= 39, 'cancelling a draft leaves the running session alone');
      assert.match(r.chips, /IT6011[\s\S]*#exam/);
      assert.match(r.journal, /#IT6011 ask about the rubric #exam/);
      assert.equal(r.journalOpen, true, 'Enter on an empty "+note" opens the journal');
    } finally {
      await ctx.cleanup();
    }
  });
  it('T3-PW-25: B5 AI widget x B2 layout — pending until allowed, cannot escape its sandbox, and the layout survives a restart', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const { DashboardWidgetStore } = require('../../src/services/dashboardWidgetStore');
      const html = `<script>(async () => {
        const r = {};
        const attempt = async (name, fn) => { try { await fn(); r[name] = 'allowed'; } catch { r[name] = 'blocked'; } };
        await attempt('fetch', () => fetch('https://example.com/'));
        await attempt('parentDom', () => parent.document.title);
        await attempt('storage', () => localStorage.length);
        await attempt('topNavigation', () => { top.location.href = 'https://example.com/'; });
        await attempt('webrtc', () => new RTCPeerConnection());
        const f = document.createElement('ifr' + 'ame');
        await attempt('srcdocProperty', () => { f.srcdoc = 'x'; });
        await attempt('srcdocAttribute', () => { f.setAttribute('srcdoc', 'x'); });
        await attempt('frameMarkup', () => { document.body.innerHTML = '<ifr' + 'ame></ifr' + 'ame>'; });
        await attempt('unapprovedScope', () => pk.get('grades'));
        await attempt('unapprovedAction', () => pk.action('open-url', 'https://example.com/'));
        await attempt('topPolykit', () => top.polykit.settings);
        await attempt('opener', () => { if (window.opener === null) throw new Error('none'); });
        await attempt('popup', () => { if (window.open('https://example.com/') === null) throw new Error('none'); });
        // Rejects when the frame's CSP reports the request as blocked.
        const violation = (fire) => new Promise((resolve, reject) => {
          document.addEventListener('securitypolicyviolation', () => reject(new Error('csp')), { once: true });
          fire();
          setTimeout(resolve, 1500);
        });
        await attempt('image', () => violation(() => { new Image().src = 'https://example.com/a.png'; }));
        await attempt('beacon', () => violation(() => navigator.sendBeacon('https://example.com/b', 'x')));
        await attempt('forgedChannel', () => new Promise((resolve, reject) => {
          addEventListener('message', (e) => { if (e.data && e.data.id === 9999) resolve(); });
          parent.postMessage({ pk: 1, c: 'forged', type: 'get', id: 9999, scope: 'tasks' }, '*');
          setTimeout(reject, 600);
        }));
        await attempt('approvedScope', () => pk.get('tasks'));
        // Last: if either of these worked, this document would be gone and no report would arrive.
        const form = document.createElement('form');
        form.action = 'https://example.com/';
        document.body.appendChild(form);
        form.submit();
        location.href = 'https://example.com/';
        await new Promise((resolve) => setTimeout(resolve, 800));
        r.formAndNavigation = 'blocked';
        parent.postMessage({ e2eEscapeReport: r }, '*');
      })();</script>`;
      new DashboardWidgetStore({ dataDir: ctx.env.dataDir }).upsert({ title: 'Probe', html, scopes: ['tasks'] }, { id: 'probe' });
      placeWidgetsOnToday(ctx.env.dataDir, ['probe']);
      const run = async (script) => {
        const smoke = await runElectronSmoke({
          dataDir: ctx.env.dataDir,
          configPath: ctx.env.configPath,
          electronUserData: ctx.env.electronUserData,
          rewriteMap: ctx.suite.rewriteMap,
          offscreen: true,
          script,
          timeoutMs: 40000,
        });
        // report.ok is false here by design: Chromium logs every blocked escape as a console error.
        assert.ok(smoke.report, smoke.stderr);
        assert.deepEqual(smoke.report.pageErrors, []);
        assert.equal(smoke.report.error, null);
        return smoke.report.customResult;
      };
      const first = await run(`(async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        let report = null;
        window.addEventListener('message', (e) => { if (e.data && e.data.e2eEscapeReport) report = e.data.e2eEscapeReport; });
        await wait(1500);
        const pendingFrames = document.querySelectorAll('.pk-ai-widget iframe').length;
        document.querySelector('.pk-consent-allow').click();
        for (let i = 0; i < 100 && !report; i += 1) await wait(100);
        const sandbox = document.querySelector('.pk-ai-widget iframe')?.getAttribute('sandbox');
        document.getElementById('btn-bento-edit').click();
        await wait(200);
        document.querySelector('[data-catalog-add="starred"]').click();
        await wait(200);
        document.getElementById('btn-bento-edit').click();
        await wait(900);
        return { pendingFrames, sandbox, report, url: location.protocol };
      })()`);
      assert.equal(first.pendingFrames, 0, 'no widget code runs before approval');
      assert.equal(first.sandbox, 'allow-scripts');
      assert.equal(first.url, 'file:');
      const { approvedScope, ...escapes } = first.report;
      assert.equal(approvedScope, 'allowed');
      for (const [name, outcome] of Object.entries(escapes)) assert.equal(outcome, 'blocked', name);

      const second = await run(`(async () => {
        await new Promise((r) => setTimeout(r, 1500));
        return {
          starred: Boolean(document.querySelector('.pk-bento-cell[data-widget="starred"]')),
          approved: Boolean(document.querySelector('.pk-ai-widget iframe')),
        };
      })()`);
      assert.deepEqual(second, { starred: true, approved: true });
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-26: B5 watchdog x theme — a frozen or flooding widget is stopped, others keep running and follow the theme, and widgets cannot message each other', async () => {
    const ctx = await setupContext();
    try {
      const { DashboardWidgetStore } = require('../../src/services/dashboardWidgetStore');
      const store = new DashboardWidgetStore({ dataDir: ctx.env.dataDir });
      const widgets = {
        frozen: '<p>frozen</p><script>setTimeout(() => { for (;;) {} }, 1500);</script>',
        flood: '<p>flood</p><script>setTimeout(() => { for (let i = 0; i < 600; i += 1) parent.postMessage({ pk: 1, type: "heartbeat" }, "*"); }, 1500);</script>',
        chatty: '<p>chatty</p><script>setInterval(() => { for (let i = 0; i < top.length; i += 1) top[i].postMessage({ leak: "secret" }, "*"); }, 400);</script>',
        steady: `<p class="pk-stat-value">steady</p><script>
          addEventListener('message', (e) => { if (e.data && e.data.leak) parent.postMessage({ e2eLeaked: true }, '*'); });
          pk.onThemeChange((theme) => parent.postMessage({ e2eTheme: theme }, '*'));
          setInterval(() => parent.postMessage({ e2eAlive: true }, '*'), 500);
        </script>`,
      };
      for (const [id, html] of Object.entries(widgets)) {
        store.upsert({ title: id, html }, { id });
        store.approve(id);
      }
      placeWidgetsOnToday(ctx.env.dataDir, Object.keys(widgets));
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 45000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          let alive = 0; let leaked = false; const themes = [];
          window.addEventListener('message', (e) => {
            if (e.data?.e2eAlive) alive += 1;
            if (e.data?.e2eLeaked) leaked = true;
            if (e.data?.e2eTheme) themes.push(e.data.e2eTheme);
          });
          const body = (id) => document.querySelector('.pk-bento-cell[data-widget="custom:' + id + '"] .pk-ai-body');
          let slowest = 0; let last = Date.now();
          const tick = setInterval(() => { slowest = Math.max(slowest, Date.now() - last); last = Date.now(); }, 100);
          for (let i = 0; i < 160 && !/stopped responding/.test(body('frozen')?.textContent || ''); i += 1) await wait(100);
          const aliveAtStop = alive;
          await window.polykit.theme.set('light');
          await wait(1500);
          await window.polykit.theme.set('dark');
          await wait(800);
          clearInterval(tick);
          return {
            slowest, leaked, themes, stillBeating: alive > aliveAtStop,
            frozen: body('frozen').textContent, frozenFrames: body('frozen').querySelectorAll('iframe').length,
            flood: body('flood').textContent, steadyFrames: body('steady').querySelectorAll('iframe').length,
          };
        })()`,
      });
      assert.ok(smoke.report, smoke.stderr);
      assert.equal(smoke.report.error, null);
      const r = smoke.report.customResult;
      assert.match(r.frozen, /stopped responding/);
      assert.equal(r.frozenFrames, 0);
      assert.match(r.flood, /too many messages/);
      assert.equal(r.steadyFrames, 1, 'an innocent widget is not stopped with the frozen one');
      assert.equal(r.stillBeating, true);
      assert.equal(r.leaked, false, 'widgets cannot pass messages to each other');
      assert.deepEqual(r.themes.slice(-2), ['light', 'dark']);
      assert.ok(r.slowest < 2000, `the app stayed responsive (${r.slowest} ms)`);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-27: B2/B3 add, remove and re-add widgets without leaked timers or frames', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const { DashboardWidgetStore } = require('../../src/services/dashboardWidgetStore');
      const store = new DashboardWidgetStore({ dataDir: ctx.env.dataDir });
      store.upsert({ title: 'Frame', html: '<p>hi</p>' }, { id: 'frame' });
      store.approve('frame');
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          await wait(2000);
          const T = window.PolyKitTimers;
          const reg = window.PolyKitTodayWidgets.getRegistry('today');
          const cell = (key) => document.querySelector('.pk-bento-cell[data-widget="' + key + '"]');
          const add = async (key) => {
            document.querySelector('[data-catalog-add="' + key + '"]').click();
            await wait(300);
          };
          const remove = async (key) => { cell(key).querySelector('.pk-bento-remove').click(); await wait(300); };
          document.getElementById('btn-bento-edit').click();
          const results = [];
          for (const key of ['sticky-note', 'starred', 'calendar-full', 'custom:frame']) {
            if (cell(key)) await remove(key);
            const base = { timers: T.activeCount(), mounted: reg.mountedKeys().length };
            await add(key);
            const added = { timers: T.activeCount(), mounted: reg.mountedKeys().length };
            await remove(key);
            const removed = { timers: T.activeCount(), mounted: reg.mountedKeys().length, frames: document.querySelectorAll('.pk-ai-widget iframe').length };
            await add(key);
            const again = { timers: T.activeCount(), mounted: reg.mountedKeys().length };
            await remove(key);
            results.push({ key, base, added, removed, again });
          }
          return results;
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      assert.equal(smoke.report.customResult.length, 4);
      for (const { key, base, added, removed, again } of smoke.report.customResult) {
        assert.equal(added.mounted, base.mounted + 1, `${key} mounts once`);
        assert.deepEqual({ timers: removed.timers, mounted: removed.mounted }, base, `${key} leaves nothing behind`);
        if (key === 'custom:frame') assert.equal(removed.frames, 0, 'no widget frame survives removal');
        assert.deepEqual(again, added, `${key} re-adds the same way`);
      }
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-28: B4 embedded web page cannot reach PolyKit or navigate the app', async () => {
    const ctx = await setupContext({ configExtra: { dashboard: { iframe_origins: ['https://embed.example'] } } });
    try {
      const { DashboardLayoutStore } = require('../../src/services/dashboardLayoutStore');
      const bento = require('../../src/shared/bentoGrid');
      const layout = bento.addItem(bento.defaultLayout(), {
        i: 'web-page', widget: 'web-page', x: 0, y: 0, w: 6, h: 6, config: { url: 'https://embed.example/', title: 'Embed' },
      });
      layout.breakpoints.lg = bento.compact(layout.breakpoints.lg, 12, 'web-page');
      new DashboardLayoutStore({ dataDir: ctx.env.dataDir }).save(layout, { expectedRevision: null });
      const page = `<script>
        const r = {};
        const attempt = (name, fn) => { try { r[name] = String(fn()); } catch (e) { r[name] = 'blocked'; } };
        attempt('polykit', () => typeof window.polykit);
        attempt('require', () => typeof window.require);
        attempt('parentPolykit', () => typeof parent.polykit);
        attempt('parentDocument', () => parent.document.title);
        attempt('topNavigation', () => { top.location.href = 'https://embed.example/'; });
        setTimeout(() => parent.postMessage({ e2eEmbed: r }, '*'), 400);
      </script>`;
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        extraEnv: { POLYKIT_E2E_WEB_PAGES: JSON.stringify({ 'https://embed.example/': page }) },
        timeoutMs: 30000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          let report = null;
          window.addEventListener('message', (e) => { if (e.data?.e2eEmbed) report = e.data.e2eEmbed; });
          await wait(1000);
          document.querySelector('.pk-web-frame')?.setAttribute('src', 'https://embed.example/');
          for (let i = 0; i < 80 && !report; i += 1) await wait(100);
          await wait(500);
          return { report, sandbox: document.querySelector('.pk-web-frame')?.getAttribute('sandbox'), url: location.protocol };
        })()`,
      });
      assert.ok(smoke.report, smoke.stderr);
      const r = smoke.report.customResult;
      assert.ok(r.report, 'the approved page loaded');
      assert.equal(r.report.polykit, 'undefined');
      assert.equal(r.report.require, 'undefined');
      assert.equal(r.report.parentPolykit, 'blocked');
      assert.equal(r.report.parentDocument, 'blocked');
      assert.equal(r.url, 'file:', 'the app window did not navigate');
      assert.equal(/allow-top-navigation/.test(r.sandbox), false);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-29: B2 dock x drag — a landing highlight shows without reflowing, dock cards drop where shown, and cards stop at their minimum size', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          await wait(1800);
          const grid = document.getElementById('pk-bento-grid');
          const cell = (key) => grid.querySelector('.pk-bento-cell[data-widget="' + key + '"]');
          const at = (el) => el.style.gridColumn + ' | ' + el.style.gridRow;
          const positions = () => [...grid.querySelectorAll('.pk-bento-cell')].map((c) => c.dataset.widget + ' ' + at(c)).sort().join('; ');
          const landing = () => grid.querySelector('.pk-bento-landing');
          const point = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, button: 0, clientX: x, clientY: y }));
          const middle = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + 20]; };
          document.getElementById('btn-bento-edit').click();
          await wait(400);
          const dock = document.getElementById('pk-dock');
          const dockBox = dock.getBoundingClientRect();
          const out = {
            dockVisible: dockBox.height > 0 && dockBox.bottom <= window.innerHeight + 1 && dockBox.top > 0,
            previews: dock.querySelectorAll('.pk-dock-card svg').length,
            cards: dock.querySelectorAll('.pk-dock-card').length,
          };

          // Move: nothing else shifts until release.
          const mover = cell('quick-tasks');
          const overlay = mover.querySelector('.pk-bento-edit');
          const before = positions();
          const [sx, sy] = middle(mover);
          const [tx, ty] = middle(cell('timetable'));
          point(overlay, 'pointerdown', sx, sy);
          point(overlay, 'pointermove', tx - 200, ty);
          await wait(100);
          out.duringDrag = { unchanged: positions() === before, highlight: Boolean(landing()), target: landing() && at(landing()), follows: mover.style.transform !== '' };
          point(overlay, 'pointerup', tx - 200, ty);
          await wait(200);
          out.afterDrop = { landed: at(cell('quick-tasks')), highlightGone: !landing(), transform: cell('quick-tasks').style.transform };

          // Escape abandons a drag.
          const settled = positions();
          const second = cell('quick-tasks').querySelector('.pk-bento-edit');
          const [ex, ey] = middle(cell('quick-tasks'));
          point(second, 'pointerdown', ex, ey);
          point(second, 'pointermove', ex + 400, ey + 60);
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await wait(200);
          out.escaped = positions() === settled && !landing();

          // Resizing stops at the minimum, by pointer and by keyboard.
          const handle = cell('quick-tasks').querySelector('.pk-bento-resize');
          const box = cell('quick-tasks').getBoundingClientRect();
          const owner = cell('quick-tasks').querySelector('.pk-bento-edit');
          point(handle, 'pointerdown', box.right - 5, box.bottom - 5);
          point(owner, 'pointermove', box.left + 2, box.top + 2);
          await wait(100);
          out.resizeTarget = at(landing());
          point(owner, 'pointerup', box.left + 2, box.top + 2);
          await wait(200);
          const kip = () => cell('kip-companion').querySelector('.pk-bento-edit');
          for (let i = 0; i < 10; i += 1) {
            kip().focus();
            kip().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true }));
            kip().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true }));
          }
          await wait(200);
          out.minimums = { quickTasks: at(cell('quick-tasks')), kip: at(cell('kip-companion')) };

          // Drag a card out of the dock onto the top of the page.
          document.getElementById('workspace-scroll').scrollTop = 0;
          await wait(200);
          const card = dock.querySelector('.pk-dock-card[data-key="sticky-note"]');
          const [cx, cy] = middle(card);
          const top = grid.getBoundingClientRect();
          point(card, 'pointerdown', cx, cy);
          point(card, 'pointermove', top.left + 60, top.top + 20);
          await wait(100);
          out.dockDrag = { highlight: landing() && at(landing()), added: Boolean(cell('sticky-note')) };
          point(card, 'pointerup', top.left + 60, top.top + 20);
          await wait(300);
          out.dropped = cell('sticky-note') && at(cell('sticky-note'));

          // Keyboard add: the button is focusable and focus moves to the new card.
          const add = dock.querySelector('[data-catalog-add="course-links"]');
          out.addFocusable = (add.focus(), document.activeElement === add) && add.tagName === 'BUTTON';
          dock.querySelector('[data-catalog-add="sticky-note"]').click();
          await wait(300);
          out.keyboardFocus = document.activeElement?.closest('.pk-bento-cell')?.dataset.widget;
          document.getElementById('btn-bento-edit').click();
          await wait(600);
          out.dockAfterDone = dock.getBoundingClientRect().height;
          out.saved = (await window.polykit.dashboard.getLayout()).layout.breakpoints.lg.filter((it) => it.widget === 'sticky-note').length;
          return out;
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.equal(r.dockVisible, true, 'the dock floats inside the window');
      assert.ok(r.cards > 0);
      assert.equal(r.previews, r.cards, 'every dock card has a preview');
      assert.equal(r.duringDrag.unchanged, true, 'no reflow while dragging');
      assert.equal(r.duringDrag.highlight, true);
      assert.equal(r.duringDrag.follows, true);
      assert.equal(r.afterDrop.landed, r.duringDrag.target, 'the card lands where the highlight was');
      assert.equal(r.afterDrop.highlightGone, true);
      assert.equal(r.afterDrop.transform, '');
      assert.equal(r.escaped, true);
      assert.match(r.resizeTarget, /span 3 \| .*span 3$/);
      assert.match(r.minimums.quickTasks, /span 3 \| .*span 3$/);
      assert.match(r.minimums.kip, /span 4 \| .*span 4$/);
      assert.equal(r.dockDrag.added, false, 'nothing is added until release');
      assert.equal(r.dropped, r.dockDrag.highlight);
      assert.match(r.dropped, /^1 \/ span 3 \| 1 \/ /);
      assert.equal(r.addFocusable, true);
      assert.equal(r.keyboardFocus, 'sticky-note');
      assert.equal(r.dockAfterDone, 0);
      assert.equal(r.saved, 2);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-30: pk.fetch x approval — an approved widget fetches and refreshes by itself; everything else is refused', async () => {
    const ctx = await setupContext();
    try {
      const { DashboardWidgetStore } = require('../../src/services/dashboardWidgetStore');
      const store = new DashboardWidgetStore({ dataDir: ctx.env.dataDir });
      const html = `<div class="pk-card"><b id="v"></b></div><script>
        const refusal = (p) => p.then(() => 'allowed', (e) => e.message);
        let loads = 0;
        const load = async () => {
          const res = await pk.fetch('https://api.heatmap-e2e.com/data');
          const data = await res.json();
          loads += 1;
          document.getElementById('v').textContent = data.value;
          parent.postMessage({ e2eLoad: { loads, value: data.value, cached: res.cached, trigger: loads } }, '*');
        };
        pk.onRefresh(load);
        load();
        (async () => {
          parent.postMessage({ e2eRefused: {
            otherDomain: await refusal(pk.fetch('https://other.heatmap-e2e.com/data')),
            post: await refusal(pk.fetch('https://api.heatmap-e2e.com/data', { method: 'POST' })),
            body: await refusal(pk.fetch('https://api.heatmap-e2e.com/data', { body: 'x' })),
            headers: await refusal(pk.fetch('https://api.heatmap-e2e.com/data', { headers: { a: 'b' } })),
            http: await refusal(pk.fetch('http://api.heatmap-e2e.com/data')),
            localhost: await refusal(pk.fetch('https://localhost/')),
            privateIp: await refusal(pk.fetch('https://192.168.0.1/')),
            privateDns: await refusal(pk.fetch('https://intra.heatmap-e2e.com/')),
            direct: await refusal(fetch('https://api.heatmap-e2e.com/data')),
          } }, '*');
        })();
      </script>`;
      store.upsert({
        title: 'Heatmap', html, allowedDomains: ['api.heatmap-e2e.com', 'intra.heatmap-e2e.com'], refreshSeconds: 10,
      }, { id: 'heatmap' });
      store.upsert({
        title: 'Grades out', html: '<p>g</p>', description: 'Sends grades', scopes: ['grades'],
        allowedDomains: ['api.heatmap-e2e.com'], shareDataWithDomains: true,
      }, { id: 'leaky' });
      placeWidgetsOnToday(ctx.env.dataDir, ['heatmap', 'leaky']);
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        extraEnv: {
          POLYKIT_E2E_WIDGET_API: JSON.stringify({
            routes: { 'https://api.heatmap-e2e.com/data': '{"value":"day {{n}}"}' },
            privateHosts: ['intra.heatmap-e2e.com'],
          }),
        },
        timeoutMs: 50000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const loads = []; let refused = null;
          window.addEventListener('message', (e) => {
            if (e.data?.e2eLoad) loads.push(e.data.e2eLoad);
            if (e.data?.e2eRefused) refused = e.data.e2eRefused;
          });
          const cell = (id) => document.querySelector('.pk-bento-cell[data-widget="custom:' + id + '"]');
          for (let i = 0; i < 60 && !cell('heatmap')?.querySelector('.pk-consent'); i += 1) await wait(100);
          const card = cell('heatmap');
          const out = {
            pendingFrames: card.querySelectorAll('iframe').length,
            pendingPills: [...card.querySelectorAll('.pk-consent-pill')].map((p) => p.textContent),
            beforeApproval: await window.polykit.dashboard.widgetFetch({ id: 'heatmap', url: 'https://api.heatmap-e2e.com/data' }),
          };
          const details = card.querySelector('.pk-consent-code');
          details.open = true;
          await wait(400);
          out.code = details.querySelector('pre').textContent.includes('pk.onRefresh');

          // Grades plus a domain: Approve stays off until the box is ticked, and the host refuses without it.
          const leaky = cell('leaky');
          const approve = leaky.querySelector('.pk-consent-allow');
          const revision = (await window.polykit.dashboard.getWidgetSource('leaky')).revision;
          out.share = {
            disabled: approve.disabled,
            warning: leaky.querySelector('.pk-consent-share').textContent,
            direct: (await window.polykit.dashboard.approveWidget({ id: 'leaky', expectedRevision: revision })).success,
            fetch: (await window.polykit.dashboard.widgetFetch({ id: 'leaky', url: 'https://api.heatmap-e2e.com/data' })).success,
          };
          leaky.querySelector('.pk-consent-share input').click();
          out.share.enabledAfterTick = !approve.disabled;

          card.querySelector('.pk-consent-allow').click();
          for (let i = 0; i < 200 && (loads.length < 2 || !refused); i += 1) await wait(100);
          const live = cell('heatmap');
          const root = live.querySelector('.pk-ai-widget');
          const frame = live.querySelector('iframe').getBoundingClientRect();
          const box = live.getBoundingClientRect();
          out.chrome = {
            card: root.classList.contains('card'),
            headings: root.querySelectorAll('.section-heading').length,
            padding: getComputedStyle(root).padding,
            fills: Math.abs(frame.width - box.width) <= 1 && Math.abs(frame.height - box.height) <= 1,
          };
          // Leaving Today and coming back refreshes too.
          const before = loads.length;
          document.querySelector('[data-view="tasks"]').click();
          await wait(500);
          document.querySelector('[data-view="dashboard"]').click();
          for (let i = 0; i < 40 && loads.length === before; i += 1) await wait(100);
          out.refreshedOnReturn = loads.length > before;
          return { ...out, loads, refused };
        })()`,
      });
      assert.ok(smoke.report, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      assert.equal(smoke.report.error, null);
      const r = smoke.report.customResult;
      assert.equal(r.pendingFrames, 0);
      assert.deepEqual(r.pendingPills, ['api.heatmap-e2e.com', 'intra.heatmap-e2e.com']);
      assert.equal(r.beforeApproval.success, false);
      assert.equal(r.code, true, 'the code can be read before approving');
      assert.equal(r.share.disabled, true);
      assert.match(r.share.warning, /send your grades to api\.heatmap-e2e\.com/);
      assert.deepEqual([r.share.direct, r.share.fetch, r.share.enabledAfterTick], [false, false, true]);

      assert.ok(r.loads.length >= 2, 'it fetched at start and again on its timer, with no user action');
      assert.equal(r.loads[0].value, 'day 1');
      assert.equal(r.loads[1].cached, true, 'a refresh inside a minute is answered from the cache');
      assert.match(r.refused.otherDomain, /approved domains/);
      for (const name of ['post', 'body', 'headers']) assert.match(r.refused[name], /only sends GET/, name);
      assert.match(r.refused.http, /https/);
      assert.match(r.refused.localhost, /Local, private/);
      assert.match(r.refused.privateIp, /Local, private/);
      assert.match(r.refused.privateDns, /local or private address/);
      assert.notEqual(r.refused.direct, 'allowed', 'the frame itself still has no network');
      assert.deepEqual(r.chrome, { card: false, headings: 0, padding: '0px', fills: true });
      assert.equal(r.refreshedOnReturn, true);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-31: B2 minimum sizes — cards saved at 1x1 open at their minimum, with nothing cut off at the narrowest wide layout', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const { DashboardLayoutStore } = require('../../src/services/dashboardLayoutStore');
      const bento = require('../../src/shared/bentoGrid');
      const widgets = ['spotlight-hero', 'stat-cards', 'timetable', 'moodle-updates', 'kip-companion',
        'quick-tasks', 'deadlines', 'announcements', 'calendar-full', 'sticky-note', 'starred', 'course-links'];
      const items = widgets.map((widget, y) => ({ i: widget, widget, x: 0, y, w: 1, h: 1 }));
      new DashboardLayoutStore({ dataDir: ctx.env.dataDir })
        .save({ ...bento.defaultLayout(), breakpoints: { lg: items } }, { expectedRevision: null });
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const grid = document.getElementById('pk-bento-grid');
          grid.style.maxWidth = '905px';
          await wait(2500);
          const registry = window.PolyKitTodayWidgets.getRegistry('today');
          return {
            bp: grid.dataset.bp,
            cards: [...grid.querySelectorAll('.pk-bento-cell:not(.hidden)')].map((cell) => {
              const elements = [cell, ...cell.querySelectorAll('*')];
              const sideways = elements.filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 2);
              const cutLabels = elements.filter((el) => el.matches('.btn, .pill') && el.scrollWidth > el.clientWidth + 2);
              return {
                widget: cell.dataset.widget,
                span: Number(cell.style.gridColumn.split('span ')[1]),
                min: registry.get(cell.dataset.widget).minSize.w,
                overflow: cell.scrollWidth > cell.clientWidth + 2,
                sideways: sideways.map((el) => String(el.className)),
                cutLabels: cutLabels.map((el) => el.textContent.trim()),
              };
            }),
          };
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const { bp, cards } = smoke.report.customResult;
      assert.equal(bp, 'lg');
      assert.equal(cards.length, widgets.length);
      for (const card of cards) {
        assert.deepEqual(
          { span: card.span, overflow: card.overflow, sideways: card.sideways, cutLabels: card.cutLabels },
          { span: card.min, overflow: false, sideways: [], cutLabels: [] },
          card.widget,
        );
      }
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-56: B2 Up Next x card size — a narrow or short card keeps its countdown and buttons inside it', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const card = document.getElementById('dash-spotlight');
          for (let i = 0; i < 100 && !document.getElementById('spotlight-countdown-digits'); i++) await wait(100);
          const cell = card.closest('.pk-bento-cell');
          const out = [];
          for (const [width, rows] of [[905, 3], [620, 3], [440, 3], [287, 3], [620, 2], [905, 2], [440, 4]]) {
            cell.style.width = width + 'px';
            cell.style.setProperty('--pk-h', rows);
            await wait(150);
            const box = card.getBoundingClientRect();
            const inside = (el) => {
              const r = el.getBoundingClientRect();
              return r.height > 0 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1
                && r.left >= box.left - 1 && r.right <= box.right + 1;
            };
            out.push({
              size: width + 'x' + rows,
              hidden: card.scrollHeight - card.clientHeight,
              countdown: inside(document.getElementById('spotlight-countdown-digits')),
              // The timer is named above its digits at every size, and never sits below the due line.
              above: card.querySelector('.spotlight-countdown-label').getBoundingClientRect().bottom <= document.getElementById('spotlight-countdown-digits').getBoundingClientRect().top + 2,
              label: card.querySelector('.spotlight-countdown-label').offsetParent ? card.querySelector('.spotlight-countdown-label').textContent : '',
              below: [...card.querySelectorAll('.spotlight-due')].some((el) => el.offsetParent && document.getElementById('spotlight-countdown-digits').getBoundingClientRect().top > el.getBoundingClientRect().top + 4),
              // The button that opens the due assignment is shown whole, or its line is not shown at all.
              open: [...card.querySelectorAll('.spotlight-open')].map((el) => {
                if (!el.offsetParent) return 'hidden';
                const r = el.getBoundingClientRect();
                for (let p = el.parentElement; p && p !== card.parentElement; p = p.parentElement) {
                  const b = p.getBoundingClientRect();
                  if (getComputedStyle(p).overflow !== 'visible' && (r.top < b.top - 1 || r.bottom > b.bottom + 1 || r.left < b.left - 1 || r.right > b.right + 1)) return 'cut';
                }
                return inside(el) ? 'whole' : 'outside';
              }).join(),
              outside: [...card.querySelectorAll('.btn')].filter((el) => !inside(el)).map((el) => el.textContent.trim()),
              cut: [...card.querySelectorAll('.btn, .pill')].filter((el) => el.scrollWidth > el.clientWidth + 2).map((el) => el.textContent.trim()),
            });
          }
          return out;
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      assert.equal(smoke.report.customResult.length, 7);
      for (const r of smoke.report.customResult) {
        assert.ok(r.hidden <= 2, `${r.size}: ${r.hidden}px below the edge`);
        assert.deepEqual({ countdown: r.countdown, outside: r.outside, cut: r.cut }, { countdown: true, outside: [], cut: [] }, r.size);
        // Only the narrow two-row card has no room for the due line.
        assert.deepEqual({ label: r.label, above: r.above, below: r.below }, { label: 'Class starts in', above: true, below: false }, r.size);
        assert.equal(r.open, r.size === '620x2' ? 'hidden' : 'whole', `${r.size}: the button that opens the due assignment`);
      }
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-57: Study Hub x narrow window — every ribbon strip scrolls, its popovers stay on screen and the window buttons stay reachable', async () => {
    const ctx = await setupContext();
    try {
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          document.querySelector('[data-view="study"]').click();
          for (let i = 0; i < 100 && !document.querySelector('#study-ribbon [data-group="create"]'); i++) await wait(100);
          const ribbon = document.getElementById('study-ribbon');
          ribbon.style.width = '276px';
          const tabs = [];
          for (const name of ['overview', 'notes', 'practice']) {
            document.getElementById('study-tab-' + name).click();
            const row = ribbon.querySelector('[data-ribbon="' + name + '"]');
            window.dispatchEvent(new Event('resize'));
            for (let i = 0; i < 50 && !row.classList.contains('is-scrolling'); i++) await wait(100);
            const edge = ribbon.getBoundingClientRect().right;
            const toggle = [...row.querySelectorAll('.pk-group.is-collapsed > .pk-group-toggle')].pop();
            let popover = null;
            if (toggle) {
              row.scrollLeft = row.scrollWidth;
              await wait(200);
              toggle.click();
              await wait(200);
              const r = toggle.parentElement.querySelector('.pk-group-body').getBoundingClientRect();
              popover = r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= toggle.getBoundingClientRect().bottom ? true : [r.left, r.right, r.top, r.width, toggle.getBoundingClientRect().bottom, innerWidth, toggle.parentElement.className];
              toggle.click();
            }
            tabs.push({
              name,
              scrolls: row.classList.contains('is-scrolling') && row.scrollWidth > row.clientWidth,
              popover,
              cutTabs: [...ribbon.querySelectorAll('.pk-study-tabs button')].filter((b) => b.getBoundingClientRect().right > edge + 1).map((b) => b.textContent),
            });
          }
          const toolbar = document.querySelector('.toolbar');
          const cutButtons = [];
          // macOS draws its own window buttons, so PolyKit's are hidden there.
          const buttons = [...toolbar.querySelectorAll('.win-ctrl-btn')]
            .filter((b) => getComputedStyle(b.closest('.win-controls')).display !== 'none');
          for (const width of [440, 320, 276, 200, 150]) {
            toolbar.style.width = width + 'px';
            await wait(100);
            const right = toolbar.getBoundingClientRect().right;
            for (const button of buttons) {
              const r = button.getBoundingClientRect();
              if (!(r.width > 0 && r.right <= right + 1)) cutButtons.push(width + ':' + button.id);
            }
          }
          return { tabs, windowButtons: buttons.length, cutButtons };
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      assert.deepEqual(smoke.report.customResult, {
        tabs: [
          { name: 'overview', scrolls: true, popover: null, cutTabs: [] },
          { name: 'notes', scrolls: true, popover: true, cutTabs: [] },
          { name: 'practice', scrolls: true, popover: true, cutTabs: [] },
        ],
        windowButtons: process.platform === 'darwin' ? 0 : 3,
        cutButtons: [],
      });
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-32: MCP widgets x dock — a new widget waits in its own dock category, is placed only by the user and is labelled only while it awaits approval', async () => {
    const ctx = await setupContext();
    try {
      const { DashboardWidgetStore } = require('../../src/services/dashboardWidgetStore');
      new DashboardWidgetStore({ dataDir: ctx.env.dataDir })
        .upsert({ title: 'Quiet hours', html: '<div class="pk-card">shh</div>' }, { id: 'quiet' });
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 35000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          await wait(1800);
          const grid = document.getElementById('pk-bento-grid');
          const cell = () => grid.querySelector('.pk-bento-cell[data-widget="custom:quiet"]');
          const labelled = () => /AI widget/i.test(grid.textContent);
          const out = { placedByItself: Boolean(cell()) };
          document.getElementById('btn-bento-edit').click();
          await wait(300);
          const dock = document.getElementById('pk-dock');
          const sections = () => [...dock.querySelectorAll('.pk-dock-section')];
          out.tabs = [...dock.querySelectorAll('.pk-dock-tabs button')].map((b) => b.textContent);
          out.inAi = [...dock.querySelectorAll('.pk-dock-section[data-category="ai"] .pk-dock-card')].map((c) => c.dataset.key);
          dock.querySelector('.pk-dock-tabs [data-category="ai"]').click();
          out.shown = sections().filter((s) => s.getBoundingClientRect().width > 0).map((s) => s.dataset.category);
          dock.querySelector('[data-catalog-add="custom:quiet"]').click();
          await wait(500);
          out.added = Boolean(cell());
          out.exitedEdit = !document.getElementById('view-dashboard').classList.contains('is-editing');
          out.labelledPending = labelled();
          cell().querySelector('.pk-consent-allow').click();
          for (let i = 0; i < 50 && !cell().querySelector('iframe'); i += 1) await wait(100);
          out.running = Boolean(cell().querySelector('iframe'));
          out.frameTitle = cell().querySelector('iframe')?.title;
          out.labelledLive = labelled();
          return out;
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.equal(r.placedByItself, false, 'nothing is added to Today without the user');
      assert.equal(r.tabs[0], 'All');
      assert.ok(r.tabs.includes('Tools') && r.tabs.includes('Made by AI'), r.tabs.join());
      assert.deepEqual(r.inAi, ['custom:quiet']);
      assert.deepEqual(r.shown, ['ai']);
      assert.equal(r.added, true);
      assert.equal(r.exitedEdit, true, 'adding an unapproved AI widget exits Edit mode for 1-click approval');
      assert.equal(r.running, true);
      assert.equal(r.frameTitle, 'Quiet hours');
      assert.deepEqual([r.labelledPending, r.labelledLive], [true, false], 'labelled on the approval card only');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-33: new widgets x fixed rows — Pomodoro, Study Hub and Quick chat work from Today, and a tall card never stretches its neighbours', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const { DashboardLayoutStore } = require('../../src/services/dashboardLayoutStore');
      const bento = require('../../src/shared/bentoGrid');
      const items = [
        { i: 'pomodoro-timer-a1', widget: 'pomodoro-timer', x: 0, y: 0, w: 4, h: 5 },
        { i: 'study-hub-a1', widget: 'study-hub', x: 4, y: 0, w: 4, h: 6 },
        { i: 'quick-chat-a1', widget: 'quick-chat', x: 8, y: 0, w: 4, h: 7 },
        { i: 'deadlines', widget: 'deadlines', x: 0, y: 7, w: 6, h: 3 },
        { i: 'kip-companion', widget: 'kip-companion', x: 6, y: 7, w: 6, h: 4 },
      ];
      new DashboardLayoutStore({ dataDir: ctx.env.dataDir })
        .save({ ...bento.defaultLayout(), breakpoints: { lg: items } }, { expectedRevision: null });
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const cell = (id) => document.querySelector('.pk-bento-cell[data-widget="' + id + '"]');
          await wait(2500);
          const pomo = cell('pomodoro-timer');
          const presets = pomo.querySelector('.pk-pomo-presets');
          pomo.querySelector('[data-preset^="50:"]').click();
          const deep = pomo.querySelector('.pk-pomo-time').textContent;
          pomo.querySelector('[data-preset^="25:"]').click();
          const before = pomo.querySelector('.pk-pomo-time').textContent;
          const pips = pomo.querySelectorAll('.pk-pomo-cycle i').length;
          pomo.querySelector('[data-pomo="main"]').click();
          await wait(1300);
          const presetsWhileRunning = !presets.hidden;
          const running = pomo.querySelector('[data-pomo="main"]').textContent;
          const after = pomo.querySelector('.pk-pomo-time').textContent;
          pomo.querySelector('[data-pomo="reset"]').click();
          const chat = cell('quick-chat');
          for (let i = 0; i < 20 && !chat.querySelector('[data-chat-conv]'); i += 1) await wait(150);
          const conversations = chat.querySelectorAll('[data-chat-conv]').length;
          chat.querySelector('[data-chat-conv]')?.click();
          for (let i = 0; i < 20 && !chat.querySelector('.pk-chat-compose'); i += 1) await wait(150);
          const rowHeight = (id) => Math.round(cell(id).getBoundingClientRect().height);
          const deadlines = cell('deadlines');
          // The Kip card fits at any span: extras give way, his scene does not shrink below its floor.
          const kipCard = document.getElementById('dash-companion-card');
          const kipCell = kipCard.closest('.pk-bento-cell');
          const kipSizes = [];
          for (const [w, h] of [[4, 4], [4, 10], [6, 10], [12, 6]]) {
            kipCell.style.gridColumn = '1 / span ' + w;
            kipCell.style.setProperty('--pk-h', String(h));
            await wait(300);
            kipSizes.push({
              size: w + 'x' + h,
              over: kipCard.scrollHeight > kipCard.clientHeight + 1,
              small: document.getElementById('dash-companion-svg-wrap').getBoundingClientRect().height < 150,
            });
          }
          // His bubble wraps a long line at any size and zoom: nothing sticks out and nothing overlaps.
          const bubble = document.getElementById('dash-companion-speech');
          const text = document.getElementById('dash-companion-speech-text');
          const bubbleFaults = [];
          let bubblesSeen = 0;
          for (const [w, h, zoom] of [[4, 4, 1], [4, 10, 1], [6, 10, 1], [12, 6, 1], [4, 10, 0.7], [4, 10, 1.5], [12, 6, 1.5]]) {
            document.documentElement.style.zoom = zoom;
            kipCell.style.gridColumn = '1 / span ' + w;
            kipCell.style.setProperty('--pk-h', String(h));
            text.textContent = 'You know more COURSE than the panic is letting you believe about ' + 'Extraordinarily'.repeat(4) + ' Assessments.';
            await wait(300);
            if (!bubble.offsetParent) continue;
            bubblesSeen += 1;
            const b = bubble.getBoundingClientRect();
            const t = text.getBoundingClientRect();
            const c = kipCard.getBoundingClientRect();
            const head = bubble.querySelector('.companion-speech-head').getBoundingClientRect();
            const overlap = head.width > 0 && head.right > t.left + 1 && head.left < t.right - 1 && head.bottom > t.top + 1 && head.top < t.bottom - 1;
            if (bubble.scrollWidth > bubble.clientWidth + 1 || t.bottom > b.bottom + 1 || b.left < c.left - 1 || b.right > c.right + 1 || overlap) {
              bubbleFaults.push(w + 'x' + h + '@' + zoom);
            }
          }
          document.documentElement.style.zoom = '';
          kipCell.style.gridColumn = '7 / span 6';
          kipCell.style.setProperty('--pk-h', '4');
          await wait(300);
          return {
            kipSizes,
            bubbleFaults,
            bubblesSeen,
            before, after, running, conversations, deep, pips, presetsWhileRunning,
            thread: Boolean(chat.querySelector('.pk-chat-compose input')),
            study: cell('study-hub').querySelector('.pk-study-body').textContent.trim().length > 0,
            heights: { deadlines: rowHeight('deadlines'), kip: rowHeight('kip-companion'), chat: rowHeight('quick-chat') },
            deadlinesScrolls: deadlines.firstElementChild.scrollHeight > deadlines.firstElementChild.clientHeight,
          };
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.equal(r.before, '25:00');
      assert.equal(r.running, 'Pause');
      assert.equal(r.deep, '50:00', 'a preset sets the focus length');
      assert.equal(r.pips, 4);
      assert.equal(r.presetsWhileRunning, false, 'presets are offered only while idle');
      assert.notEqual(r.after, r.before, 'the widget counts down');
      assert.ok(r.conversations > 0, 'Moodle conversations are listed');
      assert.equal(r.thread, true, 'a conversation opens with a reply box');
      assert.equal(r.study, true);
      // Rows are 40 px with 16 px gaps: a card is exactly as tall as its span, even when its content is taller.
      assert.deepEqual(r.heights, { deadlines: 3 * 40 + 2 * 16, kip: 4 * 40 + 3 * 16, chat: 7 * 40 + 6 * 16 });
      assert.equal(r.deadlinesScrolls, true, 'content taller than the card scrolls inside it');
      assert.deepEqual(r.kipSizes.filter((k) => k.over || k.small), [], 'the Kip card neither clips nor shrinks him');
      assert.ok(r.bubblesSeen > 0, 'the speech bubble was measured');
      assert.deepEqual(r.bubbleFaults, [], 'the speech bubble stays inside the card at every size and zoom');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-34: desktop Kip x main window — pops out, stays on screen, mirrors the card, docks back, and the main window cannot act as Kip', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        extraEnv: { POLYKIT_KIP_PET: '1' },
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const pet = window.polykit.kipPet;
          await wait(2500);
          const card = document.getElementById('dash-companion-card');
          const noPopOrMenu = !document.getElementById('btn-kip-menu') && !document.getElementById('btn-kip-pop-pill');
          const before = await pet.getState();
          const out = await pet.popOut();
          await wait(1200);
          const open = await pet.getState();
          const published = await pet.publish({ face: 'wink', speech: { id: 'e2e', text: 'Hello there' } });
          const rejected = await pet.publish('not an object');
          const impostor = await pet.action('quickTask', { text: 'impostor' });
          const movedFromMain = await pet.moveBy(5, 5);
          const menuButton = document.getElementById('btn-kip-out-menu');
          menuButton.click();
          const menu = document.getElementById('kip-card-menu');
          const menuText = menu.textContent;
          menuButton.click();
          const cardOut = card.classList.contains('is-kip-out');
          const docked = await pet.dockBack();
          await wait(600);
          const after = await pet.getState();
          return {
            before: before.popped, out: out.success, open: { popped: open.popped, body: open.body, focusable: open.focusable },
            published: published.success, rejected: rejected.success, impostor, movedFromMain: movedFromMain.success,
            menuText, hasMenuButton: noPopOrMenu && Boolean(menuButton), cardOut, cardBack: !card.classList.contains('is-kip-out'),
            docked: docked.success, after: after.popped, screen: { w: screen.availWidth, h: screen.availHeight, x: screen.availLeft || 0, y: screen.availTop || 0 },
          };
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.equal(r.before, false);
      assert.equal(r.out, true);
      assert.equal(r.open.popped, true, 'Kip has his own window');
      // Windows keeps him focusable for life (kipPet.js); he appears with showInactive, which takes no focus.
      assert.equal(r.open.focusable, process.platform === 'win32');
      assert.ok(r.open.body.width > 0 && r.open.body.x >= r.screen.x - 1 && r.open.body.y >= r.screen.y - 1, JSON.stringify(r.open.body));
      assert.equal(r.published, true);
      assert.equal(r.rejected, false, 'malformed snapshots are refused');
      assert.equal(r.impostor.success, false, 'the main window cannot send Kip’s actions');
      assert.equal(r.movedFromMain, false);
      assert.equal(r.hasMenuButton, true);
      assert.match(r.menuText, /Pop Kip out|Dock Kip back/);
      assert.match(r.menuText, /Ctrl\+Shift\+K|⇧⌘K/);
      assert.ok(!/Ctrl\s*\/\s*Cmd/.test(r.menuText));
      assert.equal(r.docked, true);
      assert.equal(r.after, false, 'docking back closes his window');
      assert.equal(r.cardBack, true);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-35: Kip CRT screen x Pomodoro — the countdown shows on his screen, ticks without rebuilding him, and leaves when it ends', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          await wait(2500);
          const wrap = () => document.getElementById('dash-companion-svg-wrap');
          const svgOn = wrap().querySelector('svg.crt-scene-svg');
          const faceBefore = !wrap().querySelector('.pomo-screen');
          document.getElementById('btn-pomodoro').click();
          await wait(300);
          document.getElementById('btn-pomo-footer-start').click();
          await wait(1200);
          const t1 = wrap().querySelector('[data-pomo-time]')?.textContent;
          const phase = wrap().querySelector('[data-pomo-phase]')?.textContent;
          await wait(2200);
          const t2 = wrap().querySelector('[data-pomo-time]')?.textContent;
          const sameSvg = wrap().querySelector('svg.crt-scene-svg') === svgOn;
          const fillWidth = Number(wrap().querySelector('[data-pomo-fill]').getAttribute('width'));
          const noToggle = !document.getElementById('pomo-crt-mode') && !document.getElementById('btn-kip-crt-mode') && !document.getElementById('btn-kip-open-actions');
          const glasses = document.createElement('div');
          glasses.className = 'crt-acc-glasses';
          wrap().appendChild(glasses);
          const glassesHidden = getComputedStyle(glasses).display === 'none';
          glasses.remove();
          const screenText = wrap().querySelector('.pomo-screen').textContent;
          document.getElementById('btn-pomo-reset').click();
          await wait(200);
          document.querySelector('.pk-sheet .pk-btn-danger')?.click();
          await wait(600);
          const faceAfter = !wrap().querySelector('.pomo-screen');
          return { faceBefore, t1, t2, phase, sameSvg, fillWidth, noToggle, glassesHidden, screenText, faceAfter };
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.equal(r.faceBefore, true, 'Kip starts with a face on the CRT');
      assert.equal(r.phase, 'FOCUS');
      assert.notEqual(r.t1, r.t2, 'the countdown moves on his screen');
      assert.equal(r.sameSvg, true, 'ticks edit the screen in place');
      assert.ok(r.fillWidth > 0, 'the progress bar fills');
      assert.equal(r.noToggle, true, 'there is no screen toggle any more');
      assert.equal(r.glassesHidden, true, 'glasses never sit over the countdown');
      assert.ok(!/[\u2013\u2014]/.test(r.screenText));
      assert.equal(r.faceAfter, true, 'his face returns when the timer ends');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-36: desktop Kip utilities x main window: yank, settle, petals, dropped link to a task and saved size', async () => {
    const ctx = await setupContext({ seedMoodle: true, seedSchedule: true });
    try {
      const wait = 'const wait = (ms) => new Promise((r) => setTimeout(r, ms));';
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 60000,
        extraEnv: {
          POLYKIT_KIP_PET: '1',
          POLYKIT_SMOKE_PET_SCRIPT: `(async () => {
            ${wait}
            await wait(600);
            const clear = [document.documentElement, document.body].map((el) => getComputedStyle(el).backgroundColor);
            const hit = document.getElementById('pet-hit');
            const petals = () => [...document.querySelectorAll('.petal')];
            const press = () => hit.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            press();
            await wait(500);
            const opened = petals().map((b) => b.dataset.action);
            document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            await wait(500);
            const closed = document.getElementById('pet-menu').hidden;
            const drop = (type, value) => {
              const dataTransfer = new DataTransfer();
              dataTransfer.setData(type, value);
              document.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
            };
            drop('text/plain', 'C:/Users/someone/secret.txt');
            await wait(300);
            drop('text/plain', 'https://example.com/kip-note');
            await wait(300);
            return { clear, opened, closed };
          })()`,
          POLYKIT_SMOKE_PANEL_SCRIPT: `(async () => {
            ${wait}
            const task = () => document.getElementById('panel-to-task');
            for (let i = 0; i < 50 && !task()?.offsetParent; i += 1) await wait(100);
            const shown = document.getElementById('panel-card').innerText;
            setTimeout(() => task().click(), 50);
            return { shown };
          })()`,
          POLYKIT_SMOKE_AFTER_SCRIPT: `(async () => {
            ${wait}
            const pet = window.polykit.kipPet;
            const tasks = (await window.polykit.tasks.getState()).todos.map((t) => t.title);
            const notes = document.querySelectorAll('.pk-note-view').length;
            await pet.setSize('large');
            await wait(300);
            const sized = await pet.getState();
            await pet.dockBack();
            await pet.popOut();
            await wait(800);
            const again = await pet.getState();
            await pet.dockBack();
            return { tasks, notes, sized: sized.size, again: again.size };
          })()`,
        },
        script: `(async () => {
          ${wait}
          const pet = window.polykit.kipPet;
          await wait(2500);
          const yanked = await pet.yank();
          await wait(300);
          const carried = await pet.getState();
          await pet.dragEnd();
          for (let i = 0; i < 80 && (await pet.getState()).motion !== 'idle'; i += 1) await wait(100);
          await wait(500);
          const rest = await pet.getState();
          return { yanked: yanked.success, carried: carried.motion, rest: { motion: rest.motion, edge: rest.edge, popped: rest.popped } };
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.equal(smoke.report.error, null);
      assert.deepEqual(smoke.report.pageErrors, []);
      assert.deepEqual(smoke.report.consoleErrors, []);
      const r = smoke.report.customResult;
      assert.equal(r.yanked, true);
      assert.equal(r.carried, 'carry', 'he follows the cursor once pulled loose');
      assert.equal(r.rest.motion, 'idle', 'and comes to rest after being let go');
      assert.equal(r.rest.popped, true);
      assert.equal(smoke.report.petCornerAlpha, 0, 'nothing is painted behind him');
      const p = smoke.report.petResult;
      assert.deepEqual(p.clear, ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
      assert.equal(p.opened.length, 8);
      assert.ok(!p.opened.includes('stickyNote'));
      assert.equal(p.closed, true, 'Escape folds the petals away');
      assert.equal(smoke.report.panelClosed, true, 'the panel closes once the task is saved');
      const shown = smoke.report.panelResult.shown;
      assert.ok(shown.includes('https://example.com/kip-note'), shown);
      assert.ok(!shown.includes('secret.txt'), 'a file path is not offered');
      const a = smoke.report.afterResult;
      assert.ok(a.tasks.some((t) => t.includes('https://example.com/kip-note')), JSON.stringify(a.tasks));
      assert.equal(a.notes, 0, 'nothing from Kip lands on Today as a sticky note');
      assert.equal(a.sized, 'large');
      assert.equal(a.again, 'large', 'the size is remembered');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-37: notes IPC x card sync x polykit-asset: an attachment loads in the page, traversal does not', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const id = `${'a'.repeat(40)}.png`;
      const assets = path.join(ctx.env.dataDir, 'notes', 'assets');
      fs.mkdirSync(assets, { recursive: true });
      fs.writeFileSync(path.join(assets, id), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 45000,
        script: `(async () => {
          const load = (src) => new Promise((done) => {
            const img = new Image();
            img.onload = () => done(true);
            img.onerror = () => done(false);
            img.src = src;
          });
          const notes = window.polykit.notebook;
          const url = (await notes.assetUrl({ attachmentId: '${id}' })).url;
          const served = await load(url);
          const traversal = await load('polykit-asset://notes/%2e%2e/index.json');
          const { node } = await notes.createNode({ kind: 'notebook', title: 'Networks' });
          await notes.createNode({ parentId: node.id, title: 'Week 1', markdown: 'Layer 4 :: Transport' });
          const decks = (await window.polykit.study.listDecks()).decks.map((d) => [d.title, d.cardCount]);
          return { url, served, traversal, decks };
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.equal(smoke.report.error, null);
      const r = smoke.report.customResult;
      assert.equal(r.url, `polykit-asset://notes/${id}`);
      assert.equal(r.served, true, 'the attachment is served');
      assert.equal(r.traversal, false);
      assert.deepEqual(r.decks, [['Networks', 1]]);
    } finally {
      await ctx.cleanup();
    }
  });

  const NOTES_HELPERS = `
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const el = (id) => document.getElementById(id);
    const shown = () => ['overview', 'notes', 'practice'].filter((n) => !el('study-section-' + n).classList.contains('hidden'));
    const key = (target, k, extra) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }));
    const openStudy = async () => { await wait(1500); document.querySelector('[data-nav="study"]').click(); await wait(900); };
    const pm = () => document.querySelector('#nb-editor .ProseMirror');
    const md = () => window.PolyKitEditorKit.createMarkdownCodec(pm().editor.schema).serialize(pm().editor.state.doc);
  `;
  const runNotes = async (ctx, script, extra = {}) => {
    const smoke = await runElectronSmoke({
      dataDir: ctx.env.dataDir,
      configPath: ctx.env.configPath,
      electronUserData: ctx.env.electronUserData,
      rewriteMap: ctx.suite.rewriteMap,
      timeoutMs: 60000,
      script: `(async () => { ${NOTES_HELPERS} ${script} })()`,
      ...extra,
    });
    assert.equal(smoke.exitCode, 0, smoke.stderr);
    assert.equal(smoke.report.error, null);
    return smoke.report;
  };

  it('T3-PW-38: Study sections x keyboard x Practice: tabs move with the arrows and hidden cards ignore keys', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `
        const notes = window.polykit.notebook;
        const { node } = await notes.createNode({ kind: 'notebook', title: 'IT6011 Networks' });
        await notes.createNode({ parentId: node.id, title: 'Week 1', markdown: 'Layer 4 :: Transport' });
        await openStudy();
        const first = shown();
        el('study-tab-overview').focus();
        key(document.activeElement, 'ArrowRight');
        await wait(600);
        const second = [shown(), document.activeElement.id];
        key(document.activeElement, 'End');
        await wait(600);
        const third = shown();
        key(el('study-tab-practice'), 'Home');
        await wait(600);
        const home = shown();
        // Practice keys must do nothing while the Practice section is hidden.
        const before = JSON.stringify((await window.polykit.study.hubStats()).stats.todayCounts);
        key(document.body, ' ', { code: 'Space' });
        key(document.body, '3', { code: 'Digit3' });
        await wait(500);
        const after = JSON.stringify((await window.polykit.study.hubStats()).stats.todayCounts);
        el('ribbon-daily-review').click();
        await wait(900);
        return { first, second, third, home, same: before === after, review: shown(),
          navs: document.querySelectorAll('[data-nav*="note" i]').length };
      `);
      assert.deepEqual(r.first, ['overview']);
      assert.deepEqual(r.second, [['notes'], 'study-tab-notes']);
      assert.deepEqual(r.third, ['practice']);
      assert.deepEqual(r.home, ['overview']);
      assert.equal(r.same, true);
      assert.deepEqual(r.review, ['practice'], 'starting a review opens Practice');
      assert.equal(r.navs, 0, 'no PolyNotebooks entry in the sidebar');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-39: notes UI x autosave x restart: a typed note survives, syncs a card and files from the journal', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: first } = await runNotes(ctx, `
        await openStudy();
        el('study-tab-notes').click();
        await wait(900);
        const journalOpen = el('nb-crumbs').textContent;
        el('nb-new-notebook').click();
        await wait(300);
        document.querySelector('.pk-sheet input').value = 'IT6011 Networks';
        document.querySelector('.pk-sheet .btn-primary').click();
        await wait(900);
        const folder = el('nb-folder').textContent;
        el('nb-folder').querySelector('[data-new-page]').click();
        await wait(900);
        el('nb-title').value = 'Week 1';
        el('nb-title').dispatchEvent(new Event('change'));
        await wait(700);
        pm().editor.commands.focus();
        pm().editor.view.pasteText('Layer 4 :: Transport\\nsee [[Week 2]] #IT6011');
        pm().editor.commands.splitBlock();
        await wait(2200);
        const saved = el('nb-save-state').textContent;
        const text = md();
        // A capture while the page is open lands in the journal, not here.
        window.dispatchEvent(new Event('blur'));
        await window.polykit.notebook.capture({ text: 'ask about subnetting' });
        el('nb-tree').querySelector('[data-id="journal"]').click();
        await wait(900);
        const journal = md();
        await window.polykit.notebook.capture({ text: 'second thought' });
        await wait(900);
        const live = md();
        const decks = (await window.polykit.study.listDecks()).decks.map((d) => [d.title, d.cardCount]);
        // Someone else rewrites the day while it is being edited: both versions stay until the user picks.
        pm().editor.chain().focus().insertContentAt(0, { type: 'paragraph', content: [{ type: 'text', text: 'my heading' }] }).run();
        const other = (await window.polykit.notebook.readJournal({})).journal;
        await window.polykit.notebook.writeJournal({ date: other.date, markdown: '- rewritten elsewhere', expectedRevision: other.revision });
        await wait(800);
        const banner = !el('nb-conflict').classList.contains('hidden');
        const mine = md();
        el('nb-conflict-keep').click();
        await wait(1200);
        const kept = (await window.polykit.notebook.readJournal({})).journal.markdown;
        el('nb-entries').querySelector('[data-file]:not([data-file=""])').click();
        await wait(900);
        document.querySelector('.pk-sheet .btn-primary').click();
        await wait(1200);
        const filed = (await window.polykit.notebook.getTree({})).nodes.filter((n) => n.kind === 'page').length;
        return { journalOpen, folder, saved, text, journal, live, decks, banner, mine, kept, filed, chips: el('nb-chips').textContent };
      `);
      assert.equal(first.journalOpen, "Today's Journal");
      assert.match(first.folder, /IT6011 Networks[\s\S]*IT6011/);
      assert.equal(first.saved, 'Saved');
      assert.match(first.text, /^Layer 4 :: Transport \^b-[0-9a-z]{6}\n+see \[\[Week 2\]\] #IT6011\n*$/);
      assert.match(first.journal, /ask about subnetting/);
      assert.match(first.live, /ask about subnetting[\s\S]*second thought/, 'the open journal follows captures');
      assert.deepEqual(first.decks, [['IT6011 Networks', 1]]);
      assert.equal(first.banner, true, 'a real conflict is shown, not overwritten');
      assert.match(first.mine, /^my heading/);
      assert.match(first.kept, /my heading[\s\S]*second thought/);
      assert.equal(first.filed, 2, 'one quick note became a page');

      const { customResult: second } = await runNotes(ctx, `
        await openStudy();
        const section = shown();
        const row = [...el('nb-tree').querySelectorAll('[role="treeitem"]')].find((r) => r.textContent.includes('Week 1'));
        row.click();
        await wait(900);
        return { section, title: el('nb-title').value, text: md(), chips: el('nb-chips').textContent };
      `);
      assert.deepEqual(second.section, ['notes'], 'the last section is remembered');
      assert.equal(second.title, 'Week 1');
      assert.equal(second.text.replace(/\n+$/, ''), first.text.replace(/\n+$/, ''));
      assert.match(second.chips, /\[\[Week 2\]\][\s\S]*#IT6011/);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-41: block editor x slash menu x math x callout x caret line: the Markdown stays the source', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `
        const violations = [];
        document.addEventListener('securitypolicyviolation', (e) => violations.push(e.violatedDirective));
        const { node } = await window.polykit.notebook.createNode({ title: 'Blocks', markdown: '$x^2$ and\\n\\n> [!warning] Careful\\n> body' });
        await openStudy();
        el('study-tab-notes').click();
        await wait(900);
        el('nb-tree').querySelector('[data-id="' + node.id + '"]').click();
        await wait(1500);
        const katex = document.querySelectorAll('#nb-editor .katex').length;
        const callout = document.querySelectorAll('#nb-editor .pk-callout-warning').length;
        const ed = pm().editor;
        ed.commands.focus('end');
        ed.commands.insertContentAt(ed.state.doc.content.size, { type: 'paragraph' });
        ed.commands.focus('end');
        ed.commands.insertContent('/table');
        await wait(300);
        const menu = [...document.querySelectorAll('#nb-suggest .pk-suggest-item')].map((i) => i.textContent);
        key(pm(), 'Enter');
        await wait(400);
        const table = document.querySelectorAll('#nb-editor table').length;
        // A card on the line still being typed, inside a list, gets no anchor yet.
        ed.commands.insertContentAt(ed.state.doc.content.size, { type: 'bulletList', content: ['one :: 1', 'two :: 2'].map((t) => (
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })) });
        ed.commands.focus('end');
        await wait(2200);
        const typing = (await window.polykit.notebook.readPage({ id: node.id })).page.markdown;
        const editorText = md();
        ed.commands.focus('start');
        document.querySelector('#nb-toolbar [data-tool="rtl"]').click();
        await wait(1800);
        const rtl = (await window.polykit.notebook.readPage({ id: node.id })).page.markdown;
        return { katex, callout, menu, table, typing, editorText, rtl, violations };
      `);
      assert.equal(r.katex, 1);
      assert.equal(r.callout, 1);
      assert.deepEqual(r.menu, ['Table']);
      assert.equal(r.table, 1);
      assert.match(r.typing, /^\$x\^2\$ and\n/);
      assert.match(r.typing, /> \[!warning\] Careful\n> body/);
      assert.match(r.typing, /\| --- \| --- \| --- \|/);
      assert.match(r.typing, /- one :: 1 \^b-[0-9a-z]{6}\n- two :: 2(\n|$)/);
      assert.equal(r.editorText.trim(), r.typing.trim(), 'the editor and the file agree');
      assert.match(r.rtl, /^<!-- pk:dir rtl -->\n\$x\^2\$ and\n/);
      assert.deepEqual(r.violations, []);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-42: ribbon x Practice deck menu x notes sidebar x Focus Mode x restart', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `
        const deck = (await window.polykit.study.createDeck({ title: 'Ribbon deck', courseCode: 'IT6011' })).deck;
        await window.polykit.study.editDeck(deck.id, { action: 'add_cards', cards: [{ type: 'flashcard', prompt: 'q', answerText: 'a' }] });
        await openStudy();
        const groups = () => [...el('study-ribbon').querySelectorAll('[data-ribbon]:not(.hidden)')].map((g) => g.dataset.ribbon);
        const overview = groups();
        el('study-tab-practice').click();
        await wait(900);
        const practice = groups();
        const inRibbon = ['btn-study-add-card', 'btn-study-import', 'btn-study-edit-deck', 'btn-study-delete-deck']
          .every((id) => el(id) && el('study-ribbon').contains(el(id)));
        const inSidebar = ['btn-study-new-deck', 'btn-study-from-quizzes'].every((id) => el(id)?.closest('.study-sidebar-card > .pk-side-create'));
        document.querySelector('#study-deck-list [data-deck-id]')?.click();
        await wait(900);
        const inMenu = ['btn-study-remind-task', 'btn-study-delete-deck'].every((id) => el('study-deck-menu').contains(el(id)));
        const deckSection = !el('study-deck-menu-one').classList.contains('hidden');
        let copied = '';
        navigator.clipboard.writeText = async (text) => { copied = text; };
        el('btn-study-copy-id').click();
        await wait(200);
        const copy = { id: copied === deck.id, aiUnderArrow: el('btn-study-ai-prompt').closest('.pk-split .pk-ribbon-pop') !== null };
        el('btn-study-ai-more').click();
        el('btn-study-ai-prompt').click();
        await wait(300);
        copy.prompt = copied.includes(deck.id) && copied.includes('add_cards');
        const strip = () => el('study-ribbon').querySelector('.pk-ribbon-strip:not(.hidden)');
        const shape = () => ({
          height: strip().offsetHeight,
          overflow: strip().scrollWidth - strip().clientWidth,
          folded: [...strip().querySelectorAll('.pk-group.is-collapsed')].map((g) => g.dataset.group),
        });
        const mode = () => [el('study-mode-select').value, el('btn-study-bank-toggle').getAttribute('aria-pressed')];
        const modes = [mode()];
        el('btn-study-bank-toggle').click();
        await wait(500);
        modes.push(mode());
        el('btn-study-bank-toggle').click();
        await wait(500);
        el('study-mode-select').value = 'exam';
        el('study-mode-select').dispatchEvent(new Event('change', { bubbles: true }));
        await wait(500);
        modes.push(mode());
        el('study-mode-select').value = 'practice';
        el('study-mode-select').dispatchEvent(new Event('change', { bubbles: true }));
        await wait(500);
        const wide = shape();
        el('study-ribbon').style.width = '460px';
        await wait(600);
        const narrow = shape();
        const folded = strip().querySelector('[data-group="deck"]');
        folded.querySelector(':scope > .pk-group-toggle').click();
        await wait(200);
        const popover = getComputedStyle(folded.querySelector(':scope > .pk-group-body')).display;
        key(el('btn-study-edit-deck'), 'Escape');
        const closed = getComputedStyle(folded.querySelector(':scope > .pk-group-body')).display;
        el('study-ribbon').style.width = '';
        await wait(600);
        el('study-tab-notes').click();
        await wait(1200);
        const appWidth = localStorage.getItem('polykit_sidebar_width');
        const appCollapsed = localStorage.getItem('polykit_sidebar_collapsed');
        pm().editor.commands.focus();
        for (let i = 0; i < 8; i += 1) { pm().editor.commands.insertContent('word '); await wait(220); }
        const hidden = () => [getComputedStyle(el('sidebar')).display, getComputedStyle(el('nb-side')).display];
        const focused = hidden();
        key(document.body, 'Escape');
        await wait(300);
        const restored = hidden();
        const samePrefs = appWidth === localStorage.getItem('polykit_sidebar_width') && appCollapsed === localStorage.getItem('polykit_sidebar_collapsed');
        el('nb-sidebar-toggle').click();
        await wait(300);
        const collapsed = getComputedStyle(el('nb-side')).display;
        const overflow = document.documentElement.scrollWidth - innerWidth;
        return { copy, overview, practice, inRibbon, inSidebar, inMenu, deckSection, modes, wide, narrow, popover, closed, focused, restored, samePrefs, collapsed, overflow };
      `);
      assert.deepEqual(r.overview, ['overview']);
      assert.deepEqual(r.practice, ['practice']);
      assert.equal(r.inRibbon, true);
      assert.equal(r.inSidebar, true);
      assert.equal(r.inMenu, true);
      assert.equal(r.deckSection, true);
      assert.deepEqual(r.copy, { id: true, aiUnderArrow: true, prompt: true }, 'Copy ID is primary; the AI prompt sits under the arrow');
      assert.deepEqual(r.modes, [['practice', 'false'], ['bank', 'true'], ['exam', 'false']], 'Question Bank is not a study mode');
      assert.equal(r.narrow.height, r.wide.height, 'the ribbon never grows a second row');
      assert.ok(r.wide.overflow <= 0 && r.narrow.overflow <= 0, JSON.stringify([r.wide, r.narrow]));
      assert.ok(r.narrow.folded.includes('deck'), JSON.stringify(r.narrow));
      assert.notEqual(r.popover, 'none');
      assert.equal(r.closed, 'none');
      assert.deepEqual(r.focused, ['none', 'none'], 'Focus Mode hides both sidebars');
      assert.ok(r.restored.every((d) => d !== 'none'), 'Escape restores them');
      assert.equal(r.samePrefs, true);
      assert.equal(r.collapsed, 'none');
      assert.ok(r.overflow <= 0);

      const { customResult: again } = await runNotes(ctx, `
        await openStudy();
        await wait(600);
        return { section: shown(), side: getComputedStyle(el('nb-side')).display };
      `);
      assert.deepEqual(again.section, ['notes']);
      assert.equal(again.side, 'none', 'the collapsed sidebar is remembered');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-43: note line x card badge x deck x FSRS history x ??? question x solver', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `
        const notes = window.polykit.notebook;
        const { node: book } = await notes.createNode({ kind: 'notebook', title: 'Recall book' });
        const { node } = await notes.createNode({ parentId: book.id, title: 'Page' });
        await openStudy();
        el('study-tab-notes').click();
        await wait(900);
        // A new notebook starts closed in the sidebar.
        el('nb-tree').querySelector('[data-id="' + book.id + '"] .pk-nb-twist, [data-id="' + book.id + '"]').click();
        await wait(600);
        el('nb-tree').querySelector('[data-id="' + node.id + '"]').click();
        await wait(1500);
        const ed = pm().editor;
        const badges = () => [...pm().querySelectorAll('.pk-recall')].map((b) => b.textContent);
        ed.commands.focus('end');
        ed.commands.insertContent('A :: B');
        await wait(200);
        const typing = badges();
        el('study-tab-overview').click();
        await wait(900);
        el('study-tab-notes').click();
        await wait(900);
        const synced = badges();
        const deck = (await window.polykit.study.listDecks()).decks.find((d) => d.title === 'Recall book');
        const card = (await window.polykit.study.getDeck(deck.id)).deck.cards[0];
        await window.polykit.study.reviewCard(deck.id, card.id, 3);
        let at = 0;
        ed.state.doc.descendants((n, p) => { const i = n.isText ? n.text.indexOf(':: B') : -1; if (i >= 0) at = p + i + 4; });
        ed.chain().focus().insertContentAt(at, 'etter').run();
        await wait(2200);
        const after = (await window.polykit.study.getDeck(deck.id)).deck.cards[0];

        ed.commands.insertContentAt(ed.state.doc.content.size, { type: 'paragraph' });
        ed.commands.focus('end');
        ed.commands.insertContent('???');
        key(pm(), 'Enter');
        await wait(900);
        const sheet = !el('study-card-sheet').classList.contains('hidden');
        const type = el('scard-type').value;
        el('scard-prompt').value = 'Which layer routes?';
        const options = document.querySelectorAll('#scard-mcq-rows .scard-mcq-builder-row');
        options[0].querySelector('.scard-mcq-opt').value = 'Network';
        options[0].querySelector('.scard-mcq-check').checked = true;
        options[1].querySelector('.scard-mcq-opt').value = 'Session';
        el('btn-scard-save').click();
        await wait(2000);
        const embed = pm().querySelector('.pk-embed');
        const embedText = embed ? embed.textContent : '';
        embed.querySelector('.pk-embed-answer').click();
        await wait(600);
        const solver = document.querySelector('.pk-solver');
        solver.querySelector('.study-mcq-opt[data-opt-idx="0"]').click();
        await wait(600);
        const graded = !solver.querySelector('.pk-solver-rate').classList.contains('hidden')
          && Boolean(solver.querySelector('.study-mcq-opt.is-correct'));
        solver.querySelector('[data-rating="3"]').click();
        await wait(600);
        const cards = (await window.polykit.study.getDeck(deck.id)).deck.cards;
        const mcq = cards.find((c) => c.type === 'mcq');
        const file = (await notes.readPage({ id: node.id })).page.markdown;
        return { typing, synced, same: card.id === after.id, back: after.answerText, reps: after.fsrs && after.fsrs.reps,
          sheet, type, embedText, graded, mcqReps: mcq && mcq.fsrs && mcq.fsrs.reps, count: cards.length, file,
          closed: !document.querySelector('.pk-solver') };
      `);
      assert.deepEqual(r.typing, ['New']);
      assert.deepEqual(r.synced, ['In deck']);
      assert.equal(r.same, true);
      assert.equal(r.back, 'Better');
      assert.equal(r.reps, 1, 'an edit keeps the FSRS history');
      assert.deepEqual([r.sheet, r.type], [true, 'mcq']);
      assert.match(r.embedText, /Which layer routes\?/);
      assert.ok(!/Network|Session/.test(r.embedText), 'the note shows the prompt only');
      assert.equal(r.graded, true);
      assert.equal(r.mcqReps, 1);
      assert.equal(r.count, 2);
      assert.match(r.file, /^A :: Better \^b-[0-9a-z]{6}\n[\s\S]*<!-- pk:q id=b-[0-9a-z]{6} -->/);
      assert.equal(r.closed, true);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-44: live both ways: a Study Hub edit reaches the open note, and Open in note returns to it', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `
        const notes = window.polykit.notebook;
        const { node } = await notes.createNode({ title: 'Live', markdown: 'Port 80 :: HTTP' });
        await openStudy();
        el('study-tab-notes').click();
        await wait(900);
        el('nb-tree').querySelector('[data-id="' + node.id + '"]').click();
        await wait(1500);
        const deck = (await window.polykit.study.listDecks()).decks[0];
        const card = (await window.polykit.study.getDeck(deck.id)).deck.cards[0];
        await window.polykit.study.reviewCard(deck.id, card.id, 3);
        await window.polykit.study.editDeck(deck.id, { action: 'update_card', cardId: card.id, card: { type: 'flashcard', prompt: 'Port 80', answerText: 'Web traffic' } });
        await wait(1500);
        const note = md();
        const reps = (await window.polykit.study.getDeck(deck.id)).deck.cards[0].fsrs.reps;

        el('study-tab-practice').click();
        await wait(900);
        document.querySelector('#study-deck-list [data-deck-id]').click();
        await wait(900);
        el('btn-study-queue-all').click();
        await wait(900);
        el('btn-arena-edit-card').click();
        await wait(400);
        const offered = !el('btn-scard-open-note').classList.contains('hidden');
        el('btn-scard-open-note').click();
        await wait(1500);
        return { note, reps, offered, back: shown(), title: el('nb-title').value };
      `);
      assert.match(r.note, /^Port 80 :: Web traffic \^b-/);
      assert.equal(r.reps, 1);
      assert.equal(r.offered, true);
      assert.deepEqual(r.back, ['notes']);
      assert.equal(r.title, 'Live');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-45: New notebook on Enter x Trash delete and empty x hint only on a blank page', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `
        const notes = window.polykit.notebook;
        const a = (await notes.createNode({ title: 'Old A', markdown: 'q :: a' })).node;
        const b = (await notes.createNode({ title: 'Old B' })).node;
        await notes.createNode({ title: 'Blank' });
        await notes.trashNode({ id: a.id });
        await notes.trashNode({ id: b.id });
        await openStudy();
        el('study-tab-notes').click();
        await wait(1200);
        el('nb-new-notebook').click();
        await wait(300);
        const input = document.querySelector('.pk-sheet input');
        input.value = 'Once';
        const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
        input.dispatchEvent(enter);
        await wait(900);
        const created = [document.querySelectorAll('#nb-tree .is-notebook').length, document.querySelectorAll('.pk-sheet').length];

        document.querySelector('.pk-nb-trash-toggle').click();
        await wait(300);
        const confirmSheet = async () => { await wait(400); document.querySelector('.pk-sheet .pk-btn-danger').click(); await wait(900); };
        const listed = () => [...document.querySelectorAll('.pk-nb-trashed .pk-nb-name')].map((n) => n.textContent).sort();
        const before = listed();
        document.querySelector('[data-destroy="' + a.id + '"]').click();
        await confirmSheet();
        const afterOne = listed();
        document.querySelector('[data-empty-trash]').click();
        await confirmSheet();
        const left = (await notes.getTree({ includeTrashed: true })).nodes.filter((n) => n.deletedAt).length;

        const hint = () => [...pm().querySelectorAll('[data-placeholder]')].map((n) => n.dataset.placeholder).filter(Boolean).length;
        [...document.querySelectorAll('#nb-tree [role="treeitem"]')].find((n) => n.textContent.includes('Blank')).click();
        await wait(1500);
        const ed = pm().editor;
        ed.commands.focus('end');
        const blank = hint();
        ed.commands.insertContent('words');
        ed.commands.splitBlock();
        await wait(200);
        return { enter: enter.defaultPrevented, created, before, afterOne, left, trashHead: Boolean(document.querySelector('[data-empty-trash]')), blank, writing: hint() };
      `);
      assert.equal(r.enter, true);
      assert.deepEqual(r.created, [1, 0], 'one notebook and no second prompt');
      assert.deepEqual(r.before, ['Old A', 'Old B']);
      assert.deepEqual(r.afterOne, ['Old B']);
      assert.equal(r.left, 0);
      assert.equal(r.trashHead, false);
      assert.equal(r.blank, 1);
      assert.equal(r.writing, 0, 'no hint on a new line of a written page');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-46: hidden anchors x caret x line breaks x cloze chips x picture width: the file stays right', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `
        const notes = window.polykit.notebook;
        const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
        const pic = await notes.attachData({ name: 'dot.png', mime: 'image/png', bytes: png });
        const { node } = await notes.createNode({ title: 'Marks', markdown: 'A :: 1\\n\\nThe {{cell}} divides\\n\\nlast\\n\\n![dot](' + pic.ref + ')' });
        await openStudy();
        el('study-tab-notes').click();
        await wait(900);
        el('nb-tree').querySelector('[data-id="' + node.id + '"]').click();
        await wait(1500);
        const ed = pm().editor;
        const para = (i) => pm().children[i];
        const size = (sel) => [...pm().querySelectorAll(sel)].map((n) => getComputedStyle(n).fontSize);
        const hidden = { anchors: size('.pk-anchor'), braces: size('.pk-cloze-mark'), chips: [...pm().querySelectorAll('.pk-cloze')].map((n) => n.textContent), seps: pm().querySelectorAll('.pk-sep-flashcard').length };

        // The end of a card line is before its anchor, however the caret gets there.
        const first = () => ed.state.doc.child(0);
        ed.commands.focus();
        ed.commands.setTextSelection(first().nodeSize - 1);
        const caret = ed.state.selection.head;
        const expected = 1 + first().textContent.indexOf(' ^b-');
        ed.commands.insertContent('0');
        ed.commands.insertContent({ type: 'text', text: ' ' });
        ed.commands.insertContent('z');
        // Enter there starts a new line and leaves the anchor on the card.
        ed.commands.setTextSelection(first().nodeSize - 1);
        key(pm(), 'Enter');
        ed.commands.insertContent('next');
        await wait(100);
        const split = md().split('\\n').slice(0, 3);
        // Joining the line back keeps the anchor at the end.
        let start = 0;
        ed.state.doc.forEach((n, offset) => { if (n.textContent === 'next') start = offset + 1; });
        ed.commands.setTextSelection(start);
        key(pm(), 'Backspace');
        await wait(100);
        const joined = md().split('\\n')[0];

        let image = 0;
        ed.state.doc.descendants((n, p) => { if (n.type.name === 'image') image = p; });
        ed.commands.setNodeSelection(image);
        await wait(200);
        const presets = [...pm().querySelectorAll('.pk-img-sizes button')].map((x) => x.textContent);
        // The page sits beside the sidebar, not under it.
        const beside = el('nb-main').getBoundingClientRect().left >= el('nb-side').getBoundingClientRect().right - 1;
        pm().querySelector('.pk-img-sizes [data-width="50"]').click();
        await wait(1800);
        const file = (await notes.readPage({ id: node.id })).page.markdown;
        return { beside: beside || getComputedStyle(el('nb-side')).display === 'none', hidden, caret, expected, split, joined, presets, file, shownWidth: pm().querySelector('.pk-img').style.width, ref: pic.ref };
      `);
      assert.deepEqual(r.hidden.anchors, ['0px', '0px']);
      assert.ok(r.hidden.braces.length === 2 && r.hidden.braces.every((v) => v === '0px'));
      assert.deepEqual(r.hidden.chips, ['cell']);
      assert.equal(r.hidden.seps, 1);
      assert.equal(r.beside, true);
      assert.equal(r.caret, r.expected);
      assert.match(r.split[0], /^A :: 10 z \^b-[0-9a-z]{6}$/, 'a space typed at the end stays before the next word');
      assert.equal(r.split[2], 'next');
      assert.match(r.joined, /^A :: 10 znext \^b-[0-9a-z]{6}$/);
      assert.deepEqual(r.presets, ['35%', '50%', '75%', '100%']);
      assert.equal(r.shownWidth, '50%');
      assert.ok(r.file.includes(`![dot|50%](${r.ref})`), r.file);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-47: Overview: hero x mastery x exam radar x journal preview x ribbon sheets x Study button', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `
        const deck = (await window.polykit.study.createDeck({ title: 'Net deck', courseCode: 'IT6011' })).deck;
        await window.polykit.study.editDeck(deck.id, { action: 'add_cards', cards: [{ type: 'flashcard', prompt: 'q', answerText: 'a' }] });
        await window.polykit.notebook.createNode({ kind: 'notebook', title: 'IT6011 Networks', courseCode: 'IT6011' });
        const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
        await openStudy();
        el('study-tab-overview').click();
        await wait(1200);
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const none = { text: el('ov-radar').textContent.replace(/\\s+/g, ' ').trim(),
          level: Math.round(box('.pk-ov-radar-card').bottom - box('.pk-ov-side').bottom) };
        el('ov-radar').querySelector('[data-add-exam]').click();
        await wait(300);
        none.sheet = [!el('task-create-sheet').classList.contains('hidden'), el('task-is-exam-input').checked];
        el('btn-cancel-task-create').click();
        el('ov-radar').querySelector('[data-moodle]').click();
        await wait(600);
        none.moodle = !el('view-moodle').classList.contains('hidden');
        await window.polykit.tasks.create({ title: 'IT6011 midterm', dueDate: day(3), isExam: true, linkedDeckIds: [deck.id] });
        for (let n = 10; n < 17; n += 1) await window.polykit.tasks.create({ title: 'IT8101 sitting ' + n, courseCode: 'IT8101', dueDate: day(n), isExam: true });
        await openStudy();
        el('study-tab-overview').click();
        await wait(1500);
        const text = (id) => el(id).textContent.replace(/\\s+/g, ' ').trim();
        const height = (s) => document.querySelector(s).getBoundingClientRect().height;
        const out = { none, mastery: text('ov-mastery'), radar: text('ov-radar'), start: text('ov-start'),
          bars: el('ov-spark').children.length, journalHeight: height('#ov-journal'),
          stretched: height('.pk-ov-side') >= height('.pk-ov-radar-card'),
          gone: [el('ov-start-review'), el('ov-open-journal')].filter(Boolean).length,
          wide: document.documentElement.scrollWidth - innerWidth };
        el('ov-radar').querySelector('[data-show-all]').click();
        out.all = el('ov-radar').querySelectorAll('.pk-ov-event').length;

        el('ov-radar').querySelector('[data-make]').click();
        await wait(300);
        out.sheet = [el('sdeck-title').value, el('sdeck-course-custom').value];
        el('btn-sdeck-save').click();
        await wait(1500);
        out.made = [shown(), text('ov-mastery').includes('IT8101 sitting 10')];

        el('ribbon-new-deck').click();
        await wait(300);
        out.newDeck = !el('study-deck-sheet').classList.contains('hidden');
        el('btn-cancel-sdeck').click();
        el('ribbon-pull-quizzes').click();
        await wait(300);
        out.quizzes = !el('quiz-bank-picker-sheet').classList.contains('hidden');
        el('quiz-bank-picker-sheet').classList.add('hidden');
        out.stayed = shown();

        el('ov-radar').querySelector('[data-study]').click();
        await wait(900);
        out.after = shown();
        el('study-tab-overview').click();
        await wait(900);
        el('ov-mastery').querySelector('[data-course="IT6011"]').click();
        await wait(900);
        out.course = el('study-deck-course-pill').textContent;
        el('study-tab-overview').click();
        await wait(900);
        el('ov-start').click();
        await wait(900);
        return { ...out, daily: [shown(), el('study-deck-title').textContent] };
      `);
      assert.match(r.none.text, /^No upcoming exams or quizzes ?Exam tasks and saved Moodle deadlines appear here\. ?\+ Add Exam Task ?Open Moodle$/);
      assert.ok(Math.abs(r.none.level) <= 2, `the empty radar ends ${r.none.level}px from the column beside it`);
      assert.deepEqual(r.none.sheet, [true, true]);
      assert.equal(r.none.moodle, true);
      assert.match(r.mastery, /^0% IT6011 ?0 due · 1 new ?Study Net deck 0%/);
      assert.match(r.radar, /This week.*IT6011 midterm Exam · IT6011 · Net deck Study Notes.*Later.*Show all 8/);
      assert.equal(r.start, 'Start Daily Review (1 card)');
      assert.equal(r.bars, 7);
      assert.ok(r.journalHeight <= 140, `the empty journal is ${r.journalHeight}px tall`);
      assert.equal(r.stretched, false, 'the right column keeps its own height beside a long radar');
      assert.equal(r.gone, 0);
      assert.ok(r.wide <= 0);
      assert.equal(r.all, 8);
      assert.deepEqual(r.sheet, ['IT8101 sitting 10', 'IT8101']);
      assert.deepEqual(r.made, [['overview'], true]);
      assert.deepEqual([r.newDeck, r.quizzes], [true, true]);
      assert.deepEqual(r.stayed, ['overview']);
      assert.deepEqual(r.after, ['practice']);
      assert.match(r.course, /IT6011/);
      assert.deepEqual(r.daily, [['practice'], 'Daily Review — All Subjects']);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-53: row menus x right-click x Escape and outside click x rename and guarded delete', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `
        const notes = window.polykit.notebook;
        const { node: folder } = await notes.createNode({ kind: 'notebook', title: 'IT6011 Networks' });
        const { node: page } = await notes.createNode({ parentId: folder.id, title: 'Week 1', markdown: 'x' });
        const deck = (await window.polykit.study.createDeck({ title: 'Menu deck', courseCode: 'IT6011' })).deck;
        let copied = '';
        navigator.clipboard.writeText = async (text) => { copied = text; };
        await openStudy();
        el('study-tab-notes').click();
        await wait(900);
        const menu = () => document.querySelector('.pk-menu');
        const labels = () => [...menu().querySelectorAll('[role="menuitem"]')].map((b) => b.textContent);
        const pick = async (label) => { [...menu().querySelectorAll('[role="menuitem"]')].find((b) => b.textContent === label).click(); await wait(500); };
        const row = (id) => el('nb-tree').querySelector('[data-id="' + id + '"]');
        row(folder.id).click();
        await wait(600);

        const more = row(folder.id).querySelector('[data-more]');
        more.click();
        const under = menu().getBoundingClientRect().top - more.getBoundingClientRect().bottom;
        const notebookMenu = labels();
        const sheets = document.querySelectorAll('.pk-sheet').length;
        key(document.activeElement, 'Escape');
        const escaped = [!menu(), document.activeElement === row(folder.id)];
        more.click();
        more.click();
        const toggled = !menu();

        row(page.id).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 420, clientY: 300 }));
        const at = [Math.round(menu().getBoundingClientRect().left), Math.round(menu().getBoundingClientRect().top)];
        const pageMenu = labels();
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        const outside = !menu();
        row(page.id).querySelector('[data-more]').click();
        await pick('Copy AI Prompt');
        const prompt = copied.includes('page_id: ' + page.id) && copied.includes('Notebook: IT6011 Networks');

        el('study-tab-practice').click();
        await wait(900);
        const deckRow = () => document.querySelector('#study-deck-list [data-row-deck="' + deck.id + '"]');
        deckRow().querySelector('[data-deck-more]').click();
        const deckActions = labels();
        await pick('Copy ID');
        const copiedDeck = copied === deck.id;
        deckRow().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 400 }));
        await pick('Rename');
        const input = deckRow().querySelector('input');
        input.value = 'Renamed deck';
        key(input, 'Enter');
        await wait(900);
        const renamed = deckRow().querySelector('.study-deck-item-title').textContent;
        deckRow().querySelector('[data-deck-more]').click();
        await pick('Move to Trash');
        await wait(600);
        const trashedCount = (await window.polykit.study.listTrash()).decks.length;
        const afterTrash = (await window.polykit.study.listDecks()).decks.length;
        document.querySelector('[data-study-trash-toggle]')?.click();
        await wait(150);
        document.querySelector('[data-study-restore="' + deck.id + '"]')?.click();
        await wait(600);
        const kept = (await window.polykit.study.listDecks()).decks.length;
        return { under, notebookMenu, sheets, escaped, toggled, at, pageMenu, outside, prompt, deckActions, copiedDeck, renamed, trashedCount, afterTrash, kept };
      `);
      assert.ok(r.under >= 0 && r.under <= 8, `the menu opens just under its button (${r.under}px)`);
      assert.deepEqual(r.notebookMenu, ['+ New Page', '+ New Sub-notebook', 'Set Course…', 'Copy ID', 'Rename', 'Select', 'Export', '.polynote bundle…', 'Move to Trash']);
      assert.equal(r.sheets, 0, 'no centred dialog');
      assert.deepEqual(r.escaped, [true, true]);
      assert.equal(r.toggled, true);
      assert.deepEqual(r.at, [420, 304]);
      assert.deepEqual(r.pageMenu, ['Copy ID', 'Copy AI Prompt', 'Rename', 'Move to Notebook…', 'Select', 'Export', 'PDF document…', '.polynote bundle…', 'Move to Trash']);
      assert.equal(r.outside, true);
      assert.equal(r.prompt, true);
      assert.deepEqual(r.deckActions, ['Copy ID', 'Copy AI Prompt', 'Link Exam…', 'Rename', 'Select', 'Export', 'Deck file…', 'PDF document…', 'Move to Trash']);
      assert.equal(r.copiedDeck, true);
      assert.equal(r.renamed, 'Renamed deck');
      assert.deepEqual([r.trashedCount, r.afterTrash], [1, 0]);
      assert.equal(r.kept, 1);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-48: headings: sizes down to H6 x collapse x file unchanged x remembered', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `
        const notes = window.polykit.notebook;
        const source = '# One\\n\\nunder one\\n\\n<!-- pk:q id=b-abc123 -->\\n\\n### Sub\\n\\nunder sub\\n\\n# Two\\n\\n###### Six\\n\\nbody';
        const { node } = await notes.createNode({ title: 'Folds', markdown: source });
        const { node: other } = await notes.createNode({ title: 'Other', markdown: 'x' });
        await openStudy();
        el('study-tab-notes').click();
        await wait(900);
        const openNote = async (id) => { el('nb-tree').querySelector('[data-id="' + id + '"]').click(); await wait(1500); };
        await openNote(node.id);
        const px = (e) => parseFloat(getComputedStyle(e).fontSize);
        const sizes = { title: px(el('nb-title')), h1: px(pm().querySelector('h1')), h3: px(pm().querySelector('h3')), h6: px(pm().querySelector('h6')), text: px(pm().querySelector('p')) };
        const visible = () => [...pm().children].filter((c) => c.offsetParent !== null).map((c) => c.textContent.replace(/[▸▾]/g, ''));
        const card = () => pm().querySelector('.pk-embed').offsetParent !== null;
        const cardBefore = card();
        pm().querySelector('h1 .pk-fold').click();
        await wait(300);
        const folded = visible();
        const cardFolded = card();
        // Arrowing down from a folded heading lands past it, not inside.
        const ed = pm().editor;
        const inside = ed.state.doc.child(0).nodeSize + 1;
        ed.commands.focus();
        ed.commands.setTextSelection(1);
        ed.commands.setTextSelection(inside);
        const caretIn = ed.state.selection.$head.parent.textContent;
        const text = md();
        await openNote(other.id);
        await openNote(node.id);
        const again = visible();
        pm().querySelector('h1 .pk-fold').click();
        await wait(300);
        return { sizes, folded, caretIn, same: text === source, again, open: visible().length, cards: [cardBefore, cardFolded, card()] };
      `);
      assert.ok(r.sizes.title > r.sizes.h1 && r.sizes.h1 > r.sizes.h3 && r.sizes.h3 > r.sizes.h6, JSON.stringify(r.sizes));
      assert.equal(r.sizes.h6, r.sizes.text);
      assert.deepEqual(r.folded, ['One', 'Two', 'Six', 'body']);
      assert.equal(r.caretIn, 'Two');
      assert.equal(r.same, true, 'folding never changes the note');
      assert.deepEqual(r.again, r.folded);
      assert.equal(r.open, 8);
      assert.deepEqual(r.cards, [true, false, true], 'a question card folds and comes back with its section');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-49: linked material x preview x page actions x one ribbon layout across sections', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { NotebookStore } = require('../../src/services/notebookStore');
      const seed = new NotebookStore({ dataDir: ctx.env.dataDir });
      const page = seed.createNode({ title: 'Reading', markdown: 'Notes' });
      const saved = seed.attach({ buffer: Buffer.from('%PDF-1.4\n%%EOF'), filename: 'Week 1.pdf' });
      seed.addMaterials({ pageId: page.id }, [{ kind: 'attachment', ref: saved.ref, name: 'Week 1.pdf' }]);

      const { customResult: r } = await runNotes(ctx, `
        let copied = '';
        navigator.clipboard.writeText = async (text) => { copied = text; };
        await openStudy();
        const tabs = () => { const b = el('study-section-tabs').getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width)]; };
        const positions = [tabs()];
        el('study-tab-notes').click();
        await wait(900);
        el('nb-tree').querySelector('[data-id="${page.id}"]').click();
        await wait(1500);
        positions.push(tabs());
        const chips = [...el('nb-materials').querySelectorAll('.pk-nb-material-name')].map((n) => n.textContent);
        el('nb-materials').querySelector('[data-act="open"]').click();
        await wait(900);
        const frame = el('doc-preview-body').querySelector('iframe')?.getAttribute('src') || '';
        el('btn-close-doc-preview').click();
        el('nb-copy-id').click();
        await wait(200);
        const id = copied;
        el('nb-copy-more').click();
        el('nb-copy-prompt').click();
        await wait(500);
        const prompt = copied;
        copied = id;
        el('nb-focus').click();
        const focused = el('nb-focus').getAttribute('aria-pressed');
        el('nb-focus').click();
        const groups = (name) => [...el('study-ribbon').querySelectorAll('[data-ribbon="' + name + '"] > .pk-group:not(.hidden)')].map((g) => g.dataset.group);
        const notesGroups = groups('notes');
        el('study-tab-practice').click();
        await wait(900);
        positions.push(tabs());
        const side = el('study-side').getBoundingClientRect();
        const workspace = el('view-study').getBoundingClientRect();
        const label = el('study-tab-practice').textContent;
        el('study-sidebar-toggle').click();
        await wait(300);
        const collapsed = el('study-side').classList.contains('is-collapsed');
        el('study-sidebar-toggle').click();
        el('nb-materials').querySelector('[data-act="remove"]').click();
        await wait(500);
        const left = (await window.polykit.notebook.materials({ target: { pageId: '${page.id}' } })).materials.length;
        return { prompt, positions, chips, frame, copied, focused, notesGroups, decksGroups: groups('practice'), label, collapsed,
          bottomGap: Math.round(workspace.bottom - side.bottom), sideLeft: Math.round(side.left - workspace.left), left };
      `);
      assert.deepEqual(r.positions[1], r.positions[0], 'the tab strip does not move');
      assert.deepEqual(r.positions[2], r.positions[0], 'the tab strip does not move');
      assert.deepEqual(r.chips, ['Week 1.pdf']);
      assert.match(r.frame, /^polykit-asset:\/\/preview\//);
      assert.equal(r.copied, page.id);
      assert.equal(r.focused, 'true');
      assert.deepEqual(r.notesGroups, ['view', 'page', 'text', 'lists', 'insert', 'recall', 'transfer', 'study']);
      assert.deepEqual(r.decksGroups, ['view', 'deck', 'study', 'transfer', 'session']);
      assert.ok(r.prompt.includes(page.id) && r.prompt.includes('Week 1.pdf') && r.prompt.includes('polykit_notes_write'), r.prompt);
      assert.equal(r.label, 'Decks');
      assert.equal(r.collapsed, true);
      assert.ok(Math.abs(r.bottomGap) <= 2 && Math.abs(r.sideLeft) <= 2, `Decks sidebar is not flush: ${r.sideLeft}, ${r.bottomGap}`);
      assert.equal(r.left, 0);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-40: desktop Kip quick note x main window x journal', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const report = await runNotes(ctx, 'await wait(2500); await window.polykit.kipPet.popOut(); await wait(3000); return true;', {
        extraEnv: {
          POLYKIT_KIP_PET: '1',
          POLYKIT_SMOKE_PET_SCRIPT: `(async () => {
            const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            await wait(600);
            document.getElementById('pet-hit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            await wait(500);
            document.querySelector('[data-action="quickNote"]').click();
            return true;
          })()`,
          POLYKIT_SMOKE_PANEL_SCRIPT: `(async () => {
            const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            const card = document.getElementById('spotlight-results');
            const input = document.getElementById('spotlight-input');
            for (let i = 0; i < 50 && !input.value.startsWith('+note'); i += 1) await wait(100);
            input.value = '+note Kip quick note';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            for (let i = 0; i < 50 && !card.innerText.includes('Kip quick note'); i += 1) await wait(100);
            const preview = card.innerText;
            setTimeout(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })), 50);
            return { preview };
          })()`,
          POLYKIT_SMOKE_AFTER_SCRIPT: `(async () => {
            const journal = (await window.polykit.notebook.readJournal({})).journal.markdown;
            const tasks = (await window.polykit.tasks.getState()).todos.map((t) => t.title);
            return { journal, tasks };
          })()`,
        },
      });
      assert.ok(report.panelResult.preview.includes('Kip quick note'), report.panelResult.preview);
      assert.equal(report.panelClosed, true);
      assert.match(report.afterResult.journal, /\d{2}:\d{2} Kip quick note/);
      assert.ok(!report.afterResult.tasks.includes('Kip quick note'), 'a note is not a task');
    } finally {
      await ctx.cleanup();
    }
  });
  it('T3-PW-50: export choices follow the note on screen (page, journal day, notebook)', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { NotebookStore } = require('../../src/services/notebookStore');
      const seed = new NotebookStore({ dataDir: ctx.env.dataDir });
      const book = seed.createNode({ kind: 'notebook', title: 'Course' });
      const page = seed.createNode({ parentId: book.id, title: 'Reading', markdown: 'Notes' });

      const { customResult: r } = await runNotes(ctx, `
        await openStudy();
        el('study-tab-notes').click();
        await wait(1200);
        const state = () => ['nb-import', 'nb-export', 'nb-export-pdf', 'nb-export-bundle', 'nb-export-notebook'].map((id) => !el(id).disabled);
        const journal = state();
        el('nb-tree').querySelector('[data-id="${book.id}"]').click();
        await wait(900);
        const folder = state();
        el('nb-tree').querySelector('[data-id="${page.id}"]').click();
        await wait(1500);
        return { journal, folder, page: state() };
      `);
      assert.deepEqual(r.journal, [true, true, true, false, false]);
      assert.deepEqual(r.folder, [true, true, false, false, true]);
      assert.deepEqual(r.page, [true, true, true, true, true]);
    } finally {
      await ctx.cleanup();
    }
  });
  it('T3-PW-51: text selection x floating toolbar x Bold x Cloze x flip x code and pictures', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { NotebookStore } = require('../../src/services/notebookStore');
      const seed = new NotebookStore({ dataDir: ctx.env.dataDir });
      const page = seed.createNode({ title: 'Toolbar', markdown: `Ports name services\n\n\`\`\`\ncode words\n\`\`\`\n\n${'filler line\n\n'.repeat(20)}middle words here\n\n![diagram](assets/none.png)\n\n${'filler line\n\n'.repeat(40)}end` });

      const { customResult: r } = await runNotes(ctx, `
        await openStudy();
        el('study-tab-notes').click();
        await wait(1200);
        el('nb-tree').querySelector('[data-id="${page.id}"]').click();
        await wait(1500);
        const ed = pm().editor;
        const bar = () => document.querySelector('.pk-bubble');
        const open = () => !bar().classList.contains('hidden');
        const button = (id) => bar().querySelector('[data-bubble="' + id + '"]');
        const find = (word) => {
          let at = null;
          ed.state.doc.descendants((n, p) => { if (at === null && n.isText && n.text.includes(word)) at = p + n.text.indexOf(word); });
          return { from: at, to: at + word.length };
        };
        const select = async (word) => { ed.chain().focus().setTextSelection(find(word)).run(); await wait(200); };

        await select('Ports');
        const shownAbove = open() && bar().getBoundingClientRect().bottom <= ed.view.coordsAtPos(find('Ports').from).top;
        button('bold').click();
        await wait(200);
        const bold = [md().split('\\n')[0], button('bold').getAttribute('aria-pressed'), open()];
        await select('services');
        button('cloze').click();
        await wait(200);
        const cloze = [md().split('\\n')[0], open()];
        await select('name');
        button('h2').click();
        await wait(200);
        const heading = [md().split('\\n')[0].slice(0, 3), button('h2').getAttribute('aria-pressed'), button('cloze').disabled];
        ed.commands.setTextSelection(find('name').from);
        await wait(200);
        const collapsed = open();
        await select('code words');
        const inCode = open();
        let picture = null;
        ed.state.doc.descendants((n, p) => { if (n.type.name === 'image') picture = p; });
        ed.chain().focus().setNodeSelection(picture).run();
        await wait(200);
        const onPicture = open();

        // Scrolled so the selected line sits at the top edge: the toolbar goes under it.
        await select('middle words');
        let box = ed.view.dom.parentElement;
        while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
        box.scrollTop += ed.view.coordsAtPos(find('middle words').from).top - box.getBoundingClientRect().top - 4;
        await wait(300);
        const flipped = [open(), bar().dataset.side];

        button('link').click();
        await wait(600);
        const sheet = [Boolean(document.querySelector('input[aria-label="Link address"]')), open()];
        return { shownAbove, bold, cloze, heading, collapsed, inCode, onPicture, flipped, sheet };
      `);
      assert.equal(r.shownAbove, true);
      assert.deepEqual(r.bold, ['**Ports** name services', 'true', true]);
      assert.deepEqual(r.cloze, ['**Ports** name {{services}}', false]);
      assert.deepEqual(r.heading, ['## ', 'true', true]);
      assert.deepEqual([r.collapsed, r.inCode, r.onPicture], [false, false, false]);
      assert.deepEqual(r.flipped, [true, 'below']);
      assert.deepEqual(r.sheet, [true, false]);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-52: ??? card x no raw comment x select x Backspace and remove button x deck', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `
        const notes = window.polykit.notebook;
        const { node: book } = await notes.createNode({ kind: 'notebook', title: 'Cards' });
        const { node } = await notes.createNode({ parentId: book.id, title: 'Page', markdown: 'Intro' });
        await openStudy();
        el('study-tab-notes').click();
        await wait(900);
        el('nb-tree').querySelector('[data-id="' + book.id + '"] .pk-nb-twist, [data-id="' + book.id + '"]').click();
        await wait(600);
        el('nb-tree').querySelector('[data-id="' + node.id + '"]').click();
        await wait(1500);
        const ed = pm().editor;
        ed.commands.insertContentAt(ed.state.doc.content.size, { type: 'paragraph' });
        ed.commands.focus('end');
        ed.commands.insertContent('???');
        key(pm(), 'Enter');
        await wait(900);
        el('scard-prompt').value = 'Which layer routes?';
        const options = document.querySelectorAll('#scard-mcq-rows .scard-mcq-builder-row');
        options[0].querySelector('.scard-mcq-opt').value = 'Network';
        options[0].querySelector('.scard-mcq-check').checked = true;
        options[1].querySelector('.scard-mcq-opt').value = 'Session';
        el('btn-scard-save').click();
        await wait(2000);

        const cards = () => pm().querySelectorAll('.pk-embed').length;
        const file = async () => (await notes.readPage({ id: node.id })).page.markdown;
        const inDeck = async () => {
          const deck = (await window.polykit.study.listDecks()).decks.find((d) => d.title === 'Cards');
          return (await window.polykit.study.getDeck(deck.id)).deck.cards.length;
        };
        const made = { cards: cards(), raw: pm().textContent.includes('pk:q') || pm().textContent.includes('<!--'), file: await file(), deck: await inDeck() };

        const at = () => { let p = null; ed.state.doc.descendants((n, pos) => { if (n.type.name === 'pkQuestion') p = pos; }); return p; };
        const rect = pm().querySelector('.pk-embed-prompt').getBoundingClientRect();
        const point = { bubbles: true, cancelable: true, button: 0, clientX: rect.left + 5, clientY: rect.top + 5 };
        pm().querySelector('.pk-embed-prompt').dispatchEvent(new MouseEvent('mousedown', point));
        pm().querySelector('.pk-embed-prompt').dispatchEvent(new MouseEvent('mouseup', point));
        await wait(300);
        const clicked = [ed.state.selection.node?.type.name || null, pm().querySelector('.pk-embed').classList.contains('ProseMirror-selectednode')];
        ed.commands.setNodeSelection(at());
        ed.commands.focus();
        const typingKept = ed.view.someProp('handleTextInput', (f) => f(ed.view, ed.state.selection.from, ed.state.selection.to, 'x')) === true;
        key(pm(), 'Backspace');
        await wait(2200);
        const gone = { cards: cards(), file: await file(), deck: await inDeck() };
        ed.commands.undo();
        await wait(2200);
        const back = { cards: cards(), file: await file(), deck: await inDeck() };
        pm().querySelector('.pk-embed-remove').click();
        await wait(2200);
        return { made, clicked, typingKept, gone, back, removed: { cards: cards(), file: await file(), deck: await inDeck() } };
      `);
      assert.deepEqual([r.made.cards, r.made.raw, r.made.deck], [1, false, 1]);
      assert.match(r.made.file, /^Intro\n\n<!-- pk:q id=b-[0-9a-z]{6} -->/);
      assert.deepEqual(r.clicked, ['pkQuestion', true]);
      assert.equal(r.typingKept, true);
      for (const after of [r.gone, r.removed]) {
        assert.deepEqual([after.cards, after.deck], [0, 0]);
        assert.ok(!after.file.includes('pk:q'), after.file);
        assert.match(after.file, /^Intro/);
      }
      assert.deepEqual([r.back.cards, r.back.deck], [1, 1]);
      assert.match(r.back.file, /<!-- pk:q id=b-[0-9a-z]{6} -->/);
    } finally {
      await ctx.cleanup();
    }
  });

  const UNTIL = `
    const until = async (name, fn) => {
      for (let i = 0; i < 80; i += 1) { const v = await fn(); if (v) return v; await wait(100); }
      throw new Error('timed out: ' + name);
    };
    const row = (id) => el('nb-tree').querySelector('[data-id="' + id + '"]');
    const menuItem = (label) => [...document.querySelectorAll('.pk-menu [role="menuitem"]')].find((b) => b.textContent === label);
  `;

  it('T3-PW-54: journal sections x promote x Send to Page x ![[embed]] x @Notebook, with Focus Mode and both themes', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `${UNTIL}
        const notes = window.polykit.notebook;
        const { node: book } = await notes.createNode({ kind: 'notebook', title: 'Computing' });
        const { node: page } = await notes.createNode({ parentId: book.id, title: 'Algorithms', markdown: 'Intro' });
        await notes.createNode({ parentId: book.id, title: 'Graphs', markdown: '![[Algorithms]]' });
        const day = (await notes.readJournal({})).journal.date;
        await notes.writeJournal({ date: day, markdown: '- [[Algorithms]]\\n- Dijkstra @Computing\\n- BFS :: breadth first\\n\\n---\\n\\nloose thought', expectedRevision: null });
        const file = async () => (await notes.readPage({ id: page.id })).page.markdown;
        const journal = async () => (await notes.readJournal({})).journal.markdown;
        await openStudy();
        el('study-tab-notes').click();

        await until('tree', () => row(book.id));
        row(book.id).click();
        const captures = (await until('captures', () => el('nb-folder').querySelector('.pk-nb-captures'))).textContent;

        (await until('page row', () => row(page.id))).click();
        const section = (await until('section', () => el('nb-refs').querySelector('.pk-nb-section-body .ProseMirror'))).textContent;
        el('nb-refs').querySelector('[data-promote]').click();
        await until('promoted', () => pm().textContent.includes('Dijkstra'));
        const promoted = [await file(), await journal()];

        row('journal').click();
        const loose = await until('journal', () => [...pm().querySelectorAll(':scope > p')].find((p) => p.textContent === 'loose thought'));
        const box = loose.getBoundingClientRect();
        loose.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: box.left + 5, clientY: box.top + box.height / 2 }));
        (await until('block button', () => document.querySelector('.pk-block-more:not(.hidden)'))).click();
        menuItem('Send to Page…').click();
        const search = await until('picker', () => el('nb-pick-search'));
        search.value = 'Algo';
        search.dispatchEvent(new Event('input'));
        document.querySelector('.pk-sheet .btn-primary').click();
        await until('sent', async () => (await file()).includes('loose thought'));
        await until('breadcrumb', () => pm().textContent.includes('→ [[Algorithms]]'));
        const sent = await journal();

        const end = () => pm().editor.state.doc.content.size;
        const paragraph = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
        pm().editor.chain().focus().insertContentAt(end(), paragraph('![[Algorithms]]')).run();
        const card = await until('embed', () => pm().querySelector('.pk-transclude .ProseMirror')?.textContent.includes('Dijkstra') && pm().querySelector('.pk-transclude'));
        const inner = card.querySelector('.ProseMirror');
        const readOnly = inner.getAttribute('contenteditable');
        [...card.querySelectorAll('button')].find((b) => b.textContent === 'Edit').click();
        inner.editor.commands.insertContentAt(inner.editor.state.doc.content.size, paragraph('typed in the embed'));
        await until('embed saved', async () => (await file()).includes('typed in the embed'));
        const sourceKept = md().includes('![[Algorithms]]') && !md().includes('typed in the embed');

        el('nb-focus').click();
        await until('focus', () => el('nb-tree').closest('.is-focus') || document.querySelector('.pk-notebook.is-focus'));
          if (document.body.classList.contains('platform-darwin')) await until('room for the window buttons', () => parseFloat(getComputedStyle(document.querySelector('.toolbar')).paddingLeft) >= 100);
        await wait(300);
        const pills = [getComputedStyle(el('nb-chips')).opacity, el('nb-chips').textContent.includes('[[Algorithms]]')];
        el('nb-focus').click();

        const themes = {};
        for (const theme of ['dark', 'light']) {
          await window.polykit.theme.set(theme);
          themes[theme] = await until(theme, () => {
            const shown = pm().querySelector('.pk-transclude');
            const style = shown && getComputedStyle(shown);
            return document.documentElement.getAttribute('data-theme') === theme && shown.offsetHeight > 40
              && style.backgroundColor !== themes.dark && style.backgroundColor;
          });
        }

        row(page.id).click();
        await until('page open', () => el('nb-title').value === 'Algorithms');
        pm().editor.chain().focus().insertContentAt(end(), [paragraph('![[Algorithms]]'), paragraph('![[Graphs]]')]).run();
        const loops = await until('loop notices', () => {
          const found = [...pm().querySelectorAll('.pk-transclude-notice')].map((p) => p.textContent);
          return found.length === 2 && found;
        });
        return { captures, section, promoted, sent, readOnly, sourceKept, pills, themes, loops };
      `);
      assert.match(r.captures, /Recent journal captures[\s\S]*Dijkstra @Computing/);
      assert.match(r.section, /Dijkstra[\s\S]*BFS/);
      assert.ok(!r.section.includes('loose thought'), 'the divider ends the section');
      assert.match(r.promoted[0], /Intro\n\n- Dijkstra @Computing\n- BFS :: breadth first \^b-/);
      assert.match(r.promoted[1], /^- → \[\[Algorithms\]\]\n\n---/);
      assert.match(r.sent, /→ \[\[Algorithms\]\]\s*$/);
      assert.equal(r.readOnly, 'false');
      assert.equal(r.sourceKept, true);
      assert.deepEqual(r.pills, ['1', true]);
      assert.notEqual(r.themes.dark, r.themes.light);
      assert.deepEqual([...r.loops].sort(), ['Circular embed: Algorithms → Algorithms', 'Circular embed: Algorithms → Graphs → Algorithms']);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-55: select several notes x move and trash x expandable Export x tag: across notes and decks', async () => {
    const ctx = await setupContext({ seedMoodle: false, seedSchedule: false });
    try {
      const { customResult: r } = await runNotes(ctx, `${UNTIL}
        const notes = window.polykit.notebook;
        const { node: book } = await notes.createNode({ kind: 'notebook', title: 'Archive' });
        const pages = [];
        for (const title of ['One', 'Two', 'Three']) pages.push((await notes.createNode({ title, markdown: title === 'One' ? 'revise #Exam' : '' })).node);
        await window.polykit.study.createDeck({ title: 'Ports', tags: ['exam'], cards: [] });
        const nodes = async () => (await notes.getTree({ includeTrashed: true })).nodes;
        await openStudy();
        el('study-tab-notes').click();
        await until('tree', () => row(pages[2].id));

        const press = (id, extra) => row(id).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...extra }));
        press(pages[0].id, { ctrlKey: true, metaKey: true });
        press(pages[2].id, { shiftKey: true });
        const count = document.querySelector('.pk-nb-marks [data-count]').textContent;
        row(pages[1].id).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 260 }));
        const menu = [...document.querySelectorAll('.pk-menu [role="menuitem"]')].map((b) => b.textContent);
        const exportItem = menuItem('Export');
        const folded = menuItem('PDF documents…').offsetParent === null;
        exportItem.click();
        const unfolded = menuItem('PDF documents…').offsetParent !== null;
        menuItem('Move to Notebook…').click();
        const select = await until('move sheet', () => document.querySelector('.pk-sheet select'));
        select.value = book.id;
        document.querySelector('.pk-sheet .btn-primary').click();
        await until('moved', async () => (await nodes()).filter((n) => n.parentId === book.id).length === 3);
        await until('cleared', () => document.querySelector('.pk-nb-marks').classList.contains('hidden'));

        await until('expanded', () => row(pages[0].id));
        press(pages[0].id, { ctrlKey: true, metaKey: true });
        press(pages[1].id, { ctrlKey: true, metaKey: true });
        document.querySelector('.pk-nb-marks [data-act="trash"]').click();
        await until('trashed', async () => (await nodes()).filter((n) => n.deletedAt).length === 2);

        await window.polykit.notebook.restoreNode({ id: pages[0].id });
        el('btn-spotlight').click();
        const input = el('spotlight-input');
        input.value = 'tag:exam';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        const found = await until('tag results', () => {
          const text = el('spotlight-results').textContent;
          return text.includes('Ports') && text.includes('One') && text;
        });
        return { count, menu, folded, unfolded, found };
      `);
      assert.equal(r.count, '3 selected');
      assert.deepEqual(r.menu, ['Move to Notebook…', 'Export', 'PDF documents…', '.polynote bundles…', 'Clear selection', 'Move to Trash']);
      assert.deepEqual([r.folded, r.unfolded], [true, true]);
      assert.match(r.found, /#Exam/);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-50: shortcut settings x help — a recorded combination replaces the old one everywhere and reset restores it', async () => {
    const ctx = await setupContext();
    try {
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const until = async (test) => { for (let i = 0; i < 60 && !test(); i += 1) await wait(100); return Boolean(test()); };
          const mac = window.polykit.platform === 'darwin';
          const press = (key, code, extra = {}) => {
            const init = { key, code, bubbles: true, ctrlKey: !mac, metaKey: mac, ...extra };
            document.activeElement.dispatchEvent(new KeyboardEvent('keydown', init));
            document.activeElement.dispatchEvent(new KeyboardEvent('keyup', init));
          };
          const byId = (id) => document.getElementById(id);
          await until(() => byId('shortcuts-sheet') && byId('btn-shortcuts-open'));
          const sheet = byId('shortcuts-sheet');
          const shut = () => sheet.classList.contains('hidden');
          const row = () => sheet.querySelector('[data-action="study.pomodoro"]');
          press(',', 'Comma');
          const inline = byId('settings-shortcuts-card').querySelector('[data-action]') !== null;
          // Escape closes the popup and hands focus back; leaving Settings mid-recording closes it too.
          window.PolyKitSettingsLayout.reveal('settings-shortcuts-card');
          byId('btn-shortcuts-open').focus();
          byId('btn-shortcuts-open').click();
          press('Escape', 'Escape', { ctrlKey: false, metaKey: false });
          const escaped = shut() && document.activeElement === byId('btn-shortcuts-open');
          byId('btn-shortcuts-open').click();
          row().querySelector('[data-sc-record]').click();
          await until(() => row().querySelector('.is-recording'));
          document.querySelector('[data-view="help"]').click();
          const left = await until(() => shut() && !sheet.querySelector('.is-recording'));
          press(',', 'Comma');
          byId('btn-shortcuts-open').click();
          row().querySelector('[data-sc-record]').click();
          await until(() => row().querySelector('.is-recording'));
          press('k', 'KeyK');
          const asked = await until(() => sheet.querySelector('[data-sc-replace]'));
          const conflict = row().textContent;
          sheet.querySelector('[data-sc-replace]').click();
          await until(() => !sheet.querySelector('.is-editing'));
          sheet.querySelector('.pk-sc-foot [data-sc-close]').click();
          const helpKey = document.querySelector('#help-key-pomodoro kbd').textContent;
          const title = document.getElementById('btn-pomodoro').title;
          const spotlightHidden = document.getElementById('toolbar-cmd-k').classList.contains('hidden');
          document.activeElement.blur();
          press('k', 'KeyK');
          const opened = await until(() => !document.getElementById('pomodoro-sheet').classList.contains('hidden'));
          const noSpotlight = document.getElementById('spotlight-sheet').classList.contains('hidden');
          press('k', 'KeyK');
          byId('btn-shortcuts-open').click();
          byId('btn-shortcuts-reset-all').click();
          await until(() => document.querySelector('.pk-sheet .pk-btn-danger'));
          document.querySelector('.pk-sheet .pk-btn-danger').click();
          await until(() => !document.getElementById('toolbar-cmd-k').classList.contains('hidden'));
          // Test merged global toggle on default Mod+K: enables same key without self-conflict, shows clash advisory & 1-click suggestion.
          const spotRow = () => sheet.querySelector('[data-action="nav.spotlight"]');
          spotRow().querySelector('[data-sc-global-toggle]').click();
          const sameKeyAfterReset = await until(() => spotRow().textContent.includes('Same key') && spotRow().querySelector('[data-sc-suggest]'));
          spotRow().querySelector('[data-sc-suggest]').click();
          const customGlobalApplied = await until(() => spotRow().querySelector('[data-sc-global-same]'));
          const afterCustom = await window.polykit.shortcuts.get();
          // Reset All again so final state is clean defaults.
          byId('btn-shortcuts-reset-all').click();
          await until(() => document.querySelector('.pk-sheet .pk-btn-danger'));
          document.querySelector('.pk-sheet .pk-btn-danger').click();
          await until(() => !spotRow().querySelector('[data-sc-global-toggle]')?.checked);
          return { inline, escaped, left, stillOpen: !shut(), asked, conflict, helpKey, title, spotlightHidden, opened, noSpotlight,
            sameKeyAfterReset, customGlobalApplied,
            customGlobal: afterCustom.globals['nav.spotlight'],
            reset: (await window.polykit.shortcuts.get()).overrides, after: document.querySelector('#help-key-pomodoro kbd').textContent };
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      const mac = process.platform === 'darwin';
      assert.equal(r.inline, false, 'the list is not on the page');
      assert.deepEqual([r.escaped, r.left, r.stillOpen], [true, true, true], 'Escape, leaving and Reset All behave');
      assert.equal(r.asked, true);
      assert.match(r.conflict, /Already used by Spotlight search/);
      assert.equal(r.helpKey, mac ? '⌘K' : 'Ctrl+K');
      assert.equal(r.title, `Pomodoro Timer (${mac ? '⌘K' : 'Ctrl+K'})`);
      assert.equal(r.spotlightHidden, true, 'the action that lost its keys shows no hint');
      assert.deepEqual([r.opened, r.noSpotlight], [true, true], 'the new keys run the new action only');
      assert.equal(r.sameKeyAfterReset, true, 'enabling global defaults to same key and shows common-app clash suggestion');
      assert.equal(r.customGlobalApplied, true, '1-click suggestion sets a custom global shortcut');
      assert.equal(r.customGlobal.enabled, true);
      assert.equal(r.customGlobal.custom, true);
      assert.deepEqual(r.reset, {});
      assert.equal(r.after, mac ? '⇧⌘P' : 'Ctrl+Shift+P');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-56: an uploaded addon installs on the next launch, and its default sign-in method is picked first', async () => {
    const ctx = await setupContext({});
    const src = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pk-addon-src-'));
    try {
      const { buildPackage } = require('../../src/services/addonPackage');
      fs.writeFileSync(path.join(src, 'addon.json'), JSON.stringify({
        id: 'campus-demo', name: 'Campus Demo', version: '1.0.0', polykit: '>=3.0.0',
        renderer: { scripts: ['renderer/main.js'] },
      }));
      fs.mkdirSync(path.join(src, 'renderer'));
      fs.writeFileSync(path.join(src, 'renderer', 'main.js'), `window.PolyKitAddons.register('campus-demo', (api) => {
        api.login.registerProvider({ id: 'campus', label: 'Campus Demo', moodleUrl: 'https://moodle.example.edu/moodle', lockUrl: true, default: true });
      });`);
      const staged = path.join(ctx.env.dataDir, 'addons', '.staged');
      fs.mkdirSync(staged, { recursive: true });
      fs.writeFileSync(path.join(staged, 'campus-demo.pkaddon'), buildPackage(src));
      const script = `(async () => {
        await new Promise((r) => setTimeout(r, 1200));
        const listed = (await window.polykit.addons.list()).addons.map((a) => a.id + ':' + a.status);
        document.getElementById('btn-dash-moodle-connect').click();
        const first = document.getElementById('login-provider').value;
        const urlHidden = document.getElementById('login-url-wrap').classList.contains('hidden');
        document.getElementById('login-provider').value = '';
        document.getElementById('login-provider').dispatchEvent(new Event('change'));
        document.getElementById('login-sheet').classList.add('hidden');
        document.getElementById('btn-dash-moodle-connect').click();
        return { listed, first, urlHidden, kept: document.getElementById('login-provider').value };
      })()`;
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        script,
        timeoutMs: 30000,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      const out = smoke.report.customResult;
      assert.deepEqual(out.listed, ['campus-demo:active']);
      assert.equal(out.first, 'campus', 'the addon marked default is picked the first time the sheet opens');
      assert.equal(out.urlHidden, true);
      assert.equal(out.kept, '', 'a later pick is kept when the sheet opens again');
      assert.ok(fs.existsSync(path.join(ctx.env.dataDir, 'addons', 'campus-demo', 'addon.json')));
    } finally {
      fs.rmSync(src, { recursive: true, force: true });
      await ctx.cleanup();
    }
  });

  it('T3-PW-58: Web page widget — a site that refuses framing is explained, share links become players, and seamless mode fills the card', async () => {
    const ctx = await setupContext({ configExtra: { dashboard: { iframe_origins: ['https://refuse.example', 'https://ok.example'] } } });
    try {
      const { DashboardLayoutStore } = require('../../src/services/dashboardLayoutStore');
      const bento = require('../../src/shared/bentoGrid');
      let layout = bento.defaultLayout();
      const add = (i, config) => {
        layout = bento.addItem(layout, { i, widget: 'web-page', x: 0, y: 0, w: 6, h: 6, config });
        layout.breakpoints.lg = bento.compact(layout.breakpoints.lg, 12, i);
      };
      add('web-refuse', { url: 'https://refuse.example/', title: 'Refuses' });
      add('web-seamless', { url: 'https://ok.example/', title: 'Seamless', seamless: true });
      add('web-share', { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Old share link' });
      new DashboardLayoutStore({ dataDir: ctx.env.dataDir }).save(layout, { expectedRevision: null });
      const pages = {
        'https://refuse.example/': { html: '<p>secret</p>', headers: { 'x-frame-options': 'SAMEORIGIN' } },
        'https://ok.example/': '<p>fine</p>',
        'https://csp.example/': { html: '<p>no</p>', headers: { 'content-security-policy': "frame-ancestors 'self'" } },
        'https://www.youtube.com/': { html: '<p>home</p>', headers: { 'x-frame-options': 'SAMEORIGIN' } },
      };
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        extraEnv: { POLYKIT_E2E_WEB_PAGES: JSON.stringify(pages) },
        timeoutMs: 30000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const cell = (i) => document.querySelector('.pk-bento-cell[data-i="' + i + '"] .pk-web');
          for (let n = 0; n < 80 && !cell('web-refuse')?.classList.contains('is-refused'); n += 1) await wait(100);
          const refuse = cell('web-refuse');
          const seamless = cell('web-seamless');
          const share = cell('web-share');
          refuse?.scrollIntoView({ block: 'center' });
          await wait(300);
          const style = (el) => el && getComputedStyle(el);
          return {
            refused: refuse?.classList.contains('is-refused'),
            refusedText: refuse?.querySelector('.pk-web-message')?.textContent || '',
            refusedButton: refuse?.querySelector('.pk-web-message button')?.textContent || '',
            seamlessClass: seamless?.classList.contains('is-seamless'),
            seamlessPadding: style(seamless)?.paddingTop,
            seamlessHeading: style(seamless?.querySelector('.section-heading'))?.display,
            seamlessFloat: style(seamless?.querySelector('.pk-web-float'))?.display,
            seamlessFrame: Boolean(seamless?.querySelector('.pk-web-frame')),
            normalFloat: style(share?.querySelector('.pk-web-float'))?.display,
            shareSrc: share?.querySelector('.pk-web-frame')?.getAttribute('src') || share?.textContent,
            checkRefuse: await window.polykit.dashboard.checkEmbed('https://refuse.example/'),
            checkCsp: await window.polykit.dashboard.checkEmbed('https://csp.example/'),
            checkOk: await window.polykit.dashboard.checkEmbed('https://ok.example/'),
            form: await (async () => {
              // A student types the bare home page: the form says why it would stay blank before saving.
              const spec = window.PolyKitTodayWidgets.getRegistry('today').get('web-page');
              spec.configure({}, { polykit: window.polykit });
              await wait(200);
              const sheet = document.querySelector('.pk-web-form');
              const input = sheet.querySelector('input');
              const hint = () => sheet.querySelector('.pk-field-hint').textContent;
              input.value = 'youtu.be/dQw4w9WgXcQ';
              input.dispatchEvent(new Event('input'));
              const shareHint = hint();
              input.value = 'www.youtube.com';
              input.dispatchEvent(new Event('input'));
              const buttons = [...sheet.parentElement.querySelectorAll('button')];
              buttons.find((b) => b.textContent === 'Save').click();
              for (let n = 0; n < 50 && !/does not allow/.test(sheet.querySelector('.pk-form-error').textContent); n += 1) await wait(100);
              const error = sheet.querySelector('.pk-form-error').textContent;
              const seamlessBox = Boolean(sheet.querySelector('.pk-web-seamless'));
              buttons.find((b) => b.textContent === 'Cancel').click();
              return { shareHint, error, seamlessBox };
            })(),
          };
        })()`,
      });
      assert.ok(smoke.report, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.equal(r.refused, true, 'the refused frame is noticed');
      assert.match(r.refusedText, /refuse\.example does not allow other apps to show it/);
      assert.equal(r.refusedButton, 'Open in browser');
      assert.equal(r.seamlessClass, true);
      assert.equal(r.seamlessPadding, '0px');
      assert.equal(r.seamlessHeading, 'none');
      assert.equal(r.seamlessFloat, 'grid', 'seamless keeps a way to open the site');
      assert.equal(r.seamlessFrame, true);
      assert.equal(r.normalFloat, 'none');
      assert.equal(r.shareSrc, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0', 'an old share link plays without another approval');
      assert.equal(r.checkRefuse.embeddable, false);
      assert.equal(r.checkRefuse.reason, 'x-frame-options');
      assert.equal(r.checkCsp.embeddable, false);
      assert.equal(r.checkOk.embeddable, true);
      assert.equal(r.form.shareHint, 'Turned the YouTube link into its player.');
      assert.match(r.form.error, /^youtube\.com does not allow other apps to show it.*press Save again/);
      assert.equal(r.form.seamlessBox, true);
    } finally {
      await ctx.cleanup();
    }
  });
  it('T3-PW-59: Sharing widgets — Customize offers Share, and a dropped .pkwidget file arrives for review', async () => {
    const ctx = await setupContext({ configExtra: { dashboard: { iframe_origins: ['https://ok.example'] } } });
    try {
      const { DashboardLayoutStore } = require('../../src/services/dashboardLayoutStore');
      const bento = require('../../src/shared/bentoGrid');
      const share = require('../../src/shared/widgetShare');
      let layout = bento.defaultLayout();
      layout = bento.addItem(layout, { i: 'web-mine', widget: 'web-page', x: 0, y: 0, w: 6, h: 6, config: { url: 'https://ok.example/', title: 'Timetable' } });
      layout.breakpoints.lg = bento.compact(layout.breakpoints.lg, 12, 'web-mine');
      new DashboardLayoutStore({ dataDir: ctx.env.dataDir }).save(layout, { expectedRevision: null });
      const aiFile = share.buildShareFile('ai', { title: 'Exam countdown', html: '<div id="n">soon</div>', scopes: ['tasks'] });
      const webFile = share.buildShareFile('web-page', { url: 'https://ok.example/', title: 'Lofi radio', seamless: true });
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        extraEnv: { POLYKIT_E2E_WEB_PAGES: JSON.stringify({ 'https://ok.example/': '<p>fine</p>' }) },
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const view = document.getElementById('view-dashboard');
          const drop = (name, text) => {
            const dt = new DataTransfer();
            dt.items.add(new File([text], name, { type: 'application/json' }));
            view.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
          };
          await wait(1000);
          document.getElementById('btn-bento-edit').click();
          await wait(300);
          const shareButtons = [...document.querySelectorAll('.pk-bento-cell .pk-bento-share')].map((b) => b.closest('.pk-bento-cell').dataset.i);
          const importButton = Boolean(document.getElementById('btn-bento-import'));
          document.getElementById('btn-bento-edit').click();
          await wait(300);

          drop(${JSON.stringify('Exam countdown.pkwidget')}, ${JSON.stringify(aiFile)});
          for (let n = 0; n < 60 && !document.querySelector('.pk-consent-title'); n += 1) await wait(100);
          const consent = document.querySelector('.pk-consent-title')?.closest('.pk-bento-cell');
          const aiTitle = document.querySelector('.pk-consent-title')?.textContent;
          const badge = consent?.querySelector('.pk-ai-badge')?.textContent;
          const codeRan = document.querySelectorAll('.pk-ai-widget iframe').length;
          const widgets = await window.polykit.dashboard.listWidgets();

          drop(${JSON.stringify('Lofi radio.pkwidget')}, ${JSON.stringify(webFile)});
          for (let n = 0; n < 40 && !document.querySelector('.pk-web-form'); n += 1) await wait(100);
          const form = document.querySelector('.pk-web-form');
          const prefill = { url: form?.querySelector('input')?.value, seamless: form?.querySelector('.pk-web-seamless input, input.pk-web-seamless')?.checked };
          [...(form?.parentElement.querySelectorAll('button') || [])].find((b) => b.textContent === 'Cancel')?.click();
          await wait(200);

          const toastsBefore = document.querySelectorAll('.toast, .pk-toast').length;
          drop('notes.txt', 'hello');
          await wait(300);
          const toast = [...document.querySelectorAll('.toast, .pk-toast, [role="status"]')].map((t) => t.textContent).join(' | ');
          return { shareButtons, importButton, aiTitle, badge, codeRan, widgets, prefill, toast, toastsBefore };
        })()`,
      });
      assert.ok(smoke.report, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.ok(r.shareButtons.includes('web-mine'), 'a Web page widget can be shared from Customize');
      assert.equal(r.importButton, true, 'Customize offers to open a shared widget');
      assert.equal(r.aiTitle, 'Exam countdown');
      assert.equal(r.badge, 'Shared widget');
      assert.equal(r.codeRan, 0, 'a shared widget runs nothing before it is approved');
      const shared = (r.widgets.widgets || r.widgets).find((w) => w.title === 'Exam countdown');
      assert.equal(shared?.source, 'shared');
      assert.equal(r.prefill.url, 'https://ok.example/');
      assert.equal(r.prefill.seamless, true);
      assert.match(r.toast, /Drop a \.pkwidget file here/);
    } finally {
      await ctx.cleanup();
    }
  });
  it('T3-PW-60: First day of the week — picking Monday in Settings reorders Calendar and the Today month card', async () => {
    const ctx = await setupContext({});
    try {
      const { DashboardLayoutStore } = require('../../src/services/dashboardLayoutStore');
      const bento = require('../../src/shared/bentoGrid');
      let layout = bento.defaultLayout();
      if (!layout.breakpoints.lg.some((it) => it.widget === 'calendar-full')) {
        layout = bento.addItem(layout, { i: 'cal-month', widget: 'calendar-full', x: 0, y: 0, w: 12, h: 10 });
        layout.breakpoints.lg = bento.compact(layout.breakpoints.lg, 12, 'cal-month');
      }
      new DashboardLayoutStore({ dataDir: ctx.env.dataDir }).save(layout, { expectedRevision: null });
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const CS = window.PolyKitClassSchedule;
          CS.setWeekStart('SUN');
          document.querySelector('[data-view="settings"]').click();
          await wait(400);
          const sel = document.getElementById('set-week-start');
          const options = [...sel.options].map((o) => o.value + '=' + o.textContent);
          sel.value = 'MON';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          await wait(300);
          const toast = document.getElementById('toast')?.textContent || '';
          document.querySelector('[data-view="calendar"]').click();
          await wait(400);
          document.querySelector('[data-cal-mode="month"]')?.click();
          await wait(300);
          const monthHead = [...document.querySelectorAll('.cal-month-weekday')].map((d) => d.textContent);
          document.querySelector('[data-cal-mode="week"]')?.click();
          await wait(300);
          const weekFirst = document.querySelector('.cal-week-col')?.dataset.calDay;
          document.querySelector('[data-view="dashboard"]').click();
          await wait(600);
          const card = [...document.querySelectorAll('.pk-cal-weekdays span')].map((d) => d.textContent);
          const stored = CS.getWeekStartChoice();
          sel.value = '';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          return { options, toast, monthHead, weekFirst, weekFirstDay: weekFirst ? new Date(weekFirst + 'T12:00').getDay() : null, card, stored, afterAuto: CS.getWeekStartChoice() };
        })()`,
      });
      assert.ok(smoke.report, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.match(r.options[0], /^=Automatic \((Sunday|Monday|Saturday)\)$/);
      assert.deepEqual(r.options.slice(1), ['SUN=Sunday', 'MON=Monday', 'SAT=Saturday']);
      assert.equal(r.toast, 'Weeks now start on Monday');
      assert.equal(r.stored, 'MON');
      assert.deepEqual(r.monthHead, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
      assert.equal(r.weekFirstDay, 1, 'the week view starts on a Monday');
      assert.deepEqual(r.card, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
      assert.equal(r.afterAuto, '');
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-61: settings x tasks — sections switch and reflow, changes save themselves, and batch deletes ask first', async () => {
    const ctx = await setupContext({});
    // Newest first, as the app keeps them.
    fs.writeFileSync(path.join(ctx.env.dataDir, 'todos.json'), JSON.stringify({
      todos: ['keep me', 'batch one', 'batch two', 'batch three', 'batch four']
        .map((title, i) => ({ id: `todo_${i}`, title, completed: false, priority: 'normal', linkedDeckIds: [] })),
    }));
    try {
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        script: `(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const until = async (test) => { for (let i = 0; i < 60; i += 1) { if (await test()) return true; await wait(100); } return false; };
          const byId = (id) => document.getElementById(id);
          const seen = (el) => Boolean(el && el.offsetParent);
          const sections = () => [...document.querySelectorAll('.pk-set-section')].filter(seen).map((el) => el.dataset.title);
          const fits = () => { const box = byId('workspace-scroll'); return box.scrollWidth <= box.clientWidth + 2; };

          document.querySelector('[data-view="settings"]').click();
          await until(() => sections().length === 1);
          const first = sections();
          const wideList = seen(document.querySelector('.pk-set-nav')) && !seen(byId('settings-section-picker'));
          const overflowing = [];
          const names = [...document.querySelectorAll('.pk-set-tab')];
          for (const zoom of [1, 1.5]) {
            await window.polykit.window.setZoom(zoom);
            await wait(150);
            for (const tab of names) {
              window.PolyKitSettingsLayout.reveal(document.querySelectorAll('.pk-set-section')[names.indexOf(tab)]);
              if (!fits()) overflowing.push(tab.textContent + '@' + zoom);
            }
          }
          const narrowPicker = seen(byId('settings-section-picker')) && !seen(document.querySelector('.pk-set-nav'));
          await window.polykit.window.setZoom(1);

          window.PolyKitSettingsLayout.reveal('set-study-new-limit');
          const revealed = sections();
          byId('set-study-new-limit').value = '7';
          byId('set-study-new-limit').dispatchEvent(new Event('change', { bubbles: true }));
          const saved = await until(async () => (await window.polykit.settings.get()).study.daily_new_limit === 7);
          byId('set-study-new-limit').closest('.pk-set-section').querySelector('[data-reset="study"]').click();
          await until(() => document.querySelector('.pk-sheet .pk-btn-danger'));
          document.querySelector('.pk-sheet .pk-btn-danger').click();
          const restored = await until(async () => (await window.polykit.settings.get()).study.daily_new_limit === 20);

          document.querySelector('[data-view="tasks"]').click();
          const search = byId('tasks-search-input');
          search.value = 'batch';
          search.dispatchEvent(new Event('input'));
          const rows = () => [...document.querySelectorAll('#tasks-main-list [data-task-id]')];
          await until(() => rows().length === 4);
          const titles = async () => (await window.polykit.tasks.getState()).todos.map((t) => t.title + (t.completed ? '*' : ''));
          const before = await titles();
          const mac = window.polykit.platform === 'darwin';
          const click = (el, extra) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...extra }));
          const key = (name) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
          click(rows()[0].querySelector('.task-title'), mac ? { metaKey: true } : { ctrlKey: true });
          click(rows()[2].querySelector('.task-title'), { shiftKey: true });
          const barText = () => document.querySelector('.pk-task-count').textContent;
          const range = barText();
          key('Delete');
          await until(() => document.querySelector('.pk-sheet'));
          const asked = document.querySelector('.pk-sheet-title').textContent;
          const safeDefault = document.activeElement.textContent;
          key('Escape');
          await until(() => !document.querySelector('.pk-sheet'));
          const unchanged = JSON.stringify(await titles()) === JSON.stringify(before);
          key('Delete');
          await until(() => document.querySelector('.pk-sheet .pk-btn-danger'));
          document.querySelector('.pk-sheet .pk-btn-danger').click();
          await until(() => rows().length === 1);
          const afterDelete = await titles();
          document.querySelector('#toast .toast-action-btn').click();
          await until(() => rows().length === 4);
          const undone = JSON.stringify(await titles()) === JSON.stringify(before);

          rows()[0].querySelector('[data-t-del]').click();
          const singleAsked = await until(() => document.querySelector('.pk-sheet .pk-btn-danger'));
          key('Escape');
          await until(() => !document.querySelector('.pk-sheet'));

          byId('btn-tasks-select').click();
          [...document.querySelectorAll('.pk-task-bar button')].find((b) => b.textContent === 'Select All').click();
          [...document.querySelectorAll('.pk-task-bar button')].find((b) => b.textContent === 'Complete').click();
          await until(() => document.querySelector('.pk-sheet'));
          const completeAsked = document.querySelector('.pk-sheet-title').textContent;
          [...document.querySelectorAll('.pk-sheet button')].find((b) => b.textContent === 'Mark Done').click();
          await until(() => rows().length === 0);
          const afterComplete = await titles();
          return { first, wideList, narrowPicker, overflowing, revealed, saved, restored, range, asked, safeDefault, unchanged,
            afterDelete, undone, singleAsked, completeAsked, afterComplete };
        })()`,
      });
      assert.ok(smoke.report.customResult, smoke.report.error || smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.deepEqual(r.first, ['Accounts']);
      assert.deepEqual([r.wideList, r.narrowPicker], [true, true], 'the side list becomes a dropdown when narrow');
      assert.deepEqual(r.overflowing, [], 'no section scrolls sideways');
      assert.deepEqual(r.revealed, ['Study']);
      assert.deepEqual([r.saved, r.restored], [true, true]);
      assert.equal(r.range, '3 selected');
      assert.equal(r.asked, 'Delete 3 tasks?');
      assert.equal(r.safeDefault, 'Cancel');
      assert.equal(r.unchanged, true, 'cancelling deletes nothing');
      assert.deepEqual(r.afterDelete, ['keep me', 'batch four']);
      assert.equal(r.undone, true);
      assert.equal(r.singleAsked, true);
      assert.equal(r.completeAsked, 'Mark 4 tasks as done?');
      assert.deepEqual(r.afterComplete, ['keep me', 'batch one*', 'batch two*', 'batch three*', 'batch four*']);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-62: export x import — an encrypted backup made in the app restores a deleted task on the next launch', async () => {
    const ctx = await setupContext({});
    const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pk-backup-'));
    const file = path.join(out, 'mine.pkbackup');
    const launch = (script) => runElectronSmoke({
      dataDir: ctx.env.dataDir,
      configPath: ctx.env.configPath,
      electronUserData: ctx.env.electronUserData,
      rewriteMap: ctx.suite.rewriteMap,
      extraEnv: { POLYKIT_E2E_DIALOG_PATH: file },
      script,
    });
    try {
      const first = await launch(`(async () => {
        await window.polykit.tasks.create({ title: 'carried over' });
        const exported = await window.polykit.backup.export({ password: 'synthetic password' });
        const state = await window.polykit.tasks.getState();
        await window.polykit.tasks.delete(state.todos[0].id);
        const picked = await window.polykit.backup.pick();
        const wrong = await window.polykit.backup.inspect({ password: 'not the password' });
        const info = await window.polykit.backup.inspect({ password: 'synthetic password' });
        return { exported, picked, wrong, info, left: (await window.polykit.tasks.getState()).todos.length };
      })()`);
      const r = first.report.customResult;
      assert.equal(r.exported.success, true, JSON.stringify(r.exported));
      assert.equal(r.picked.encrypted, true);
      assert.equal(r.wrong.success, false);
      assert.deepEqual([r.info.success, r.info.logins, r.info.tasks], [true, true, 1]);
      assert.equal(r.left, 0, 'inspecting replaces nothing');
      // What "Replace and Restart" does, without the relaunch.
      require('../../src/services/backupService').confirmImport({ dataDir: ctx.env.dataDir });
      const second = await launch(`(async () => (await window.polykit.tasks.getState()).todos.map((t) => t.title))()`);
      assert.deepEqual(second.report.customResult, ['carried over']);
      assert.ok(fs.readdirSync(ctx.env.dataDir).some((n) => n.startsWith('backup-before-import-')));
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
      await ctx.cleanup();
    }
  });

  it('T3-PW-63: help x narrow window — the page list is a menu under a bar saying where you are', async () => {
    const ctx = await setupContext({});
    try {
      const run = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        script: `(async () => {
          const wait = () => new Promise((r) => setTimeout(r, 200));
          await window.polykit.window.setZoom(1.8);
          document.querySelector('[data-view="help"]').click(); await wait();
          const shown = (sel) => !!document.querySelector(sel)?.offsetParent;
          const $ = (id) => document.getElementById(id);
          const closed = { bar: shown('#btn-help-menu'), list: shown('.pk-docs-navlink'), article: $('help-doc-article').getBoundingClientRect().top };
          $('btn-help-menu').click(); await wait();
          const open = { pages: [...document.querySelectorAll('.pk-docs-navlink')].filter((a) => a.offsetParent).length, all: document.querySelectorAll('.pk-docs-navlink').length };
          [...document.querySelectorAll('.pk-docs-navgroup-toggle')][1].click(); await wait();
          const link = [...document.querySelectorAll('.pk-docs-navlink')].find((a) => a.offsetParent);
          link.click(); await wait();
          const picked = { page: $('help-doc-article').dataset.page === link.dataset.doc, list: shown('.pk-docs-navlink'), label: $('help-menu-label').textContent };
          $('btn-help-search').click();
          $('help-search-input').value = 'kip'; $('help-search-input').dispatchEvent(new Event('input')); await wait();
          const search = shown('.pk-docs-result');
          $('help-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          $('help-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait();
          return { closed, open, picked, search, afterEscape: shown('#help-search-input') };
        })()`,
      });
      const r = run.report.customResult;
      assert.deepEqual([r.closed.bar, r.closed.list], [true, false]);
      assert.ok(r.closed.article < 400, `the article starts near the top, not at ${r.closed.article}`);
      assert.ok(r.open.pages > 0 && r.open.pages < r.open.all, 'only one section is open');
      assert.deepEqual([r.picked.page, r.picked.list], [true, false]);
      assert.match(r.picked.label, / › /);
      assert.deepEqual([r.search, r.afterEscape], [true, false]);
    } finally {
      await ctx.cleanup();
    }
  });

  it('T3-PW-64: sidebar x Customize x Mod+1–9 — pages move and come back from the dock, Today stays put, and number keys follow the sidebar', async () => {
    const ctx = await setupContext();
    try {
      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        timeoutMs: 40000,
        script: `(async () => {
          const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
          const $ = (id) => document.getElementById(id);
          const shown = () => [...document.querySelectorAll('#sidebar-pages .nav-btn[data-nav]')].filter((b) => !b.hidden).map((b) => b.dataset.nav);
          const btn = (id) => document.querySelector('#sidebar-pages .nav-btn[data-nav="' + id + '"]');
          const view = () => document.querySelector('.view.active, section.view:not(.hidden)')?.id || '';
          const key = (n) => document.dispatchEvent(new KeyboardEvent('keydown', { key: String(n), code: 'Digit' + n, ctrlKey: true, bubbles: true, cancelable: true }));
          await wait(1000);
          const before = shown();
          key(3); await wait();
          const third = view();
          btn('dashboard').click(); await wait();
          $('btn-bento-edit').click(); await wait(400);
          const arranging = $('sidebar-pages').classList.contains('is-arranging');
          const badges = [...document.querySelectorAll('#sidebar-pages .nav-remove')].map((b) => b.closest('.nav-btn').dataset.nav);
          const pinned = ['dashboard', 'settings', 'help'].map((id) => document.querySelector('.nav-btn[data-nav="' + id + '"]').dataset.pinned);
          // A click while arranging does not navigate.
          btn('tasks').click(); await wait();
          const stayed = view();
          btn('calendar').querySelector('.nav-remove').click(); await wait();
          const afterRemove = shown();
          document.querySelector('.pk-dock-tabs button[data-category="sidebar"]')?.click(); await wait();
          const dockCards = [...document.querySelectorAll('.pk-dock-card.is-page')].map((c) => c.dataset.key);
          btn('study').focus();
          btn('study').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true })); await wait();
          const afterMove = shown();
          btn('tasks').focus();
          btn('tasks').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true })); await wait();
          const todayStays = shown()[0];
          $('btn-bento-edit').click(); await wait(400);
          const doneArranging = $('sidebar-pages').classList.contains('is-arranging');
          key(3); await wait();
          const thirdNow = view();
          const tip = btn('study').title;
          $('btn-bento-edit').click(); await wait(400);
          document.querySelector('.pk-dock-tabs button[data-category="sidebar"]')?.click(); await wait();
          document.querySelector('.pk-dock-card.is-page [data-catalog-add="page:calendar"]')?.click(); await wait();
          const restored = shown();
          // Pointer drag: the page follows the pointer, a landing slot shows, and it lands there; Escape cancels.
          const isArranging = () => $('sidebar-pages').classList.contains('is-arranging');
          if (isArranging()) { $('btn-bento-edit').click(); await wait(400); }
          btn('dashboard').click(); await wait(400);
          $('btn-bento-edit').click(); await wait(400);
          const ptr = (el, type, y) => {
            const r = el.getBoundingClientRect();
            el.dispatchEvent(new PointerEvent(type, { pointerId: 7, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + 20, clientY: y, bubbles: true, cancelable: true }));
          };
          const mid = (id) => { const r = btn(id).getBoundingClientRect(); return r.top + r.height / 2; };
          const ide = btn('ide');
          ptr(ide, 'pointerdown', mid('ide'));
          for (let y = mid('ide'); y >= mid('tasks') + 2; y -= 6) { ptr(ide, 'pointermove', y); await wait(16); }
          await wait(120);
          const midDrag = {
            dragging: ide.classList.contains('is-dragging'),
            landing: Boolean(document.querySelector('#sidebar-pages .sidebar-page-landing')),
            groupOutline: getComputedStyle($('sidebar-pages')).outlineStyle,
          };
          ptr(ide, 'pointerup', mid('tasks') + 2); await wait(400);
          const afterDrag = shown();
          const ideNow = btn('ide');
          ptr(ideNow, 'pointerdown', mid('ide'));
          for (let y = mid('ide'); y <= mid('moodle'); y += 8) { ptr(ideNow, 'pointermove', y); await wait(16); }
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(400);
          ptr(ideNow, 'pointerup', mid('moodle')); await wait(200);
          const afterCancel = shown();
          if (isArranging()) { $('btn-bento-edit').click(); await wait(400); }
          return { before, third, arranging, badges, pinned, stayed, afterRemove, dockCards, afterMove, todayStays, midDrag, afterDrag, afterCancel, doneArranging, thirdNow, tip, restored };
        })()`,
      });
      assert.ok(smoke.report, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      assert.deepEqual(smoke.report.consoleErrors, []);
      const r = smoke.report.customResult;
      assert.deepEqual(r.before, ['dashboard', 'tasks', 'calendar', 'moodle', 'study', 'ide']);
      assert.equal(r.third, 'view-calendar', 'Mod+3 opens the third page');
      assert.equal(r.arranging, true);
      assert.deepEqual(r.badges, ['tasks', 'calendar', 'moodle', 'study', 'ide'], 'Today has no remove badge');
      assert.deepEqual(r.pinned, ['true', 'true', 'true']);
      assert.equal(r.stayed, 'view-dashboard', 'clicking a page while arranging does not leave Today');
      assert.deepEqual(r.afterRemove, ['dashboard', 'tasks', 'moodle', 'study', 'ide']);
      assert.deepEqual(r.dockCards, ['page:calendar'], 'the removed page waits in the dock');
      assert.deepEqual(r.afterMove, ['dashboard', 'tasks', 'study', 'moodle', 'ide']);
      assert.equal(r.todayStays, 'dashboard', 'nothing moves in front of Today');
      assert.deepEqual(r.midDrag, { dragging: true, landing: true, groupOutline: 'none' }, 'the page follows the pointer over a landing slot, with no box around the group');
      assert.deepEqual(r.afterDrag, ['dashboard', 'tasks', 'ide', 'calendar', 'study', 'moodle'], 'a dragged page lands where it was dropped');
      assert.deepEqual(r.afterCancel, r.afterDrag, 'Escape cancels a drag');
      assert.equal(r.doneArranging, false);
      assert.equal(r.thirdNow, 'view-study', 'Mod+3 follows the new order');
      assert.match(r.tip, /Study Hub/);
      assert.deepEqual(r.restored, ['dashboard', 'tasks', 'calendar', 'study', 'moodle', 'ide'], 'a page comes back to its place');
    } finally {
      await ctx.cleanup();
    }
  });
});
