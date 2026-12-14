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
  runElectronSmoke,
  createElectronMockHarness,
} = require('./helpers/testEnv');
const {
  auditWorkingRepo,
  auditPackageJsonConfig,
  auditPackagedBuild,
  scanTextForPii,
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
  assertValidMoodleGrades,
  assertValidMoodleNotifications,
  assertValidMoodleIcs,
  assertValidMcpDashboard,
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

function hasM4Packaging() {
  const pkgAudit = auditPackageJsonConfig(ROOT_DIR);
  return (
    pkgAudit.hasMcpUnpack &&
    fs.existsSync(path.join(ROOT_DIR, 'assets', 'icon.ico')) &&
    fs.existsSync(path.join(ROOT_DIR, 'assets', 'icon.icns')) &&
    fs.existsSync(path.join(ROOT_DIR, 'assets', 'trayTemplate.png')) &&
    fs.existsSync(path.join(ROOT_DIR, '.github', 'workflows', 'build-macos.yml'))
  );
}

async function setupWorkload({ seedMoodle = false, seedSchedule = false, configExtra = {} } = {}) {
  const suite = await createMockPortalSuite();
  const restoreFetch = installFetchRewriter(suite.rewriteMap, { blockExternal: true });
  const env = createHermeticEnv();

  if (seedMoodle || seedSchedule || Object.keys(configExtra).length) {
    env.seedConfig({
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
    });
  }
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

describe('Tier 4: End-to-End Real-World Student Workloads', () => {
  it('T4-W01: Scenario 1 — New student first launch, privacy-clean onboarding, Settings Moodle + timetable setup, Dashboard hydration & reload persistence', async () => {
    const ctx = await setupWorkload();
    try {
      ctx.env.assertNoRepoArtifacts();
      const repoAudit = auditWorkingRepo(ROOT_DIR);
      assert.equal(repoAudit.ok, true, `Working repo has privacy artifacts: ${JSON.stringify(repoAudit)}`);

      // First boot defaults contain zero pre-filled credentials
      const initialCfg = ctx.store.loadConfig();
      assertValidConfig(initialCfg);
      assert.equal(initialCfg.moodle.token, '');
      assert.deepEqual(initialCfg.addons, {});

      // Student saves theme, connects Moodle and enters their class timetable
      ctx.store.saveConfig({ theme: 'dark', moodle: { base_url: ctx.suite.urls.moodle } });
      const moodle1 = new MoodleClient({ configStore: ctx.store });
      const moodleUser = await moodle1.loginWithCredentials(
        STUDENT.id,
        STUDENT.password,
        ctx.suite.urls.moodle
      );
      assert.equal(moodleUser.userid, STUDENT.moodleUserId);

      const dash1 = await moodle1.getDashboardSummary();
      assert.ok(dash1.upcoming_assignments.length >= 1);

      if (hasM2() && hasM3()) {
        const harness = createElectronMockHarness({ dataDir: ctx.env.dataDir, platform: 'darwin' });
        try {
          harness.loadMain();
          const empty = await harness.invokeIpc('schedule:get');
          assert.equal(empty.data, null);
          const saved = await harness.invokeIpc('schedule:save', CLASS_SCHEDULE);
          assert.equal(saved.success, true);
          assert.ok(saved.data.courses.some((c) => c.meetings.some((m) => m.locationLabel === 'Online / TBA')));
        } finally {
          harness.restore();
        }
      } else if (!isProgressive) {
        assert.fail('Strict mode requires M2/M3 Settings & Dashboard IPC handlers');
      }

      // Simulate restart/reload with fresh service instances
      const reloadedCfg = ctx.store.loadConfig();
      assertValidConfig(reloadedCfg);
      assert.equal(reloadedCfg.theme, 'dark');
      assert.equal(reloadedCfg.moodle.token, STUDENT.moodleToken);

      const moodle2 = new MoodleClient({ configStore: ctx.store });
      assert.equal(moodle2.isAuthenticated, true);
      const dash2 = await moodle2.getDashboardSummary();
      assert.equal(dash2.active_courses.length, dash1.active_courses.length);

      if (hasM2() && hasM3()) {
        const harness = createElectronMockHarness({ dataDir: ctx.env.dataDir, platform: 'darwin' });
        try {
          harness.loadMain();
          const settingsState = await harness.invokeIpc('settings:get');
          assert.equal(settingsState.theme, 'dark');
          const ipcSched = await harness.invokeIpc('schedule:get');
          assert.equal(ipcSched.success, true);
          assert.equal(ipcSched.source, 'manual');
          assert.equal(ipcSched.data.courses.length, CLASS_SCHEDULE.courses.length);
        } finally {
          harness.restore();
        }
      }

      ctx.env.assertNoNewRepoArtifacts();
    } finally {
      await ctx.cleanup();
    }
  });

  it('T4-W03: Scenario 3 — Assignment workflow via IDE: Moodle brief & starter download, MCP stdio draft save, confirm=false guard, confirm=true submit', async () => {
    const ctx = await setupWorkload({ seedMoodle: true });
    const mcp = createMcpClient({
      env: ctx.env.getChildEnv(),
      rewriteMap: ctx.suite.rewriteMap,
    });
    try {
      const serverInfo = await mcp.initialize();
      assert.equal(serverInfo.name, 'PolyKit');

      const tools = await mcp.listTools();
      assert.equal(tools.length, EXPECTED_MCP_TOOL_COUNT);

      const dash = await mcp.callTool('polykit_moodle_courses', { action: 'dashboard' });
      assertValidMcpDashboard(dash.data);

      const unsub = await mcp.callTool('polykit_moodle_assignments', { action: 'list', only_unsubmitted: true });
      assert.ok(Array.isArray(unsub.data));
      assert.ok(unsub.data.some((a) => a.id === 501));
      assert.equal(unsub.data.some((a) => a.id === 503 || a.id === 505), false);

      // Fetch assignment brief & download starter attachment into POLYKIT_DATA_DIR/downloads
      const assign501 = await mcp.callTool('polykit_moodle_assignments', {
        action: 'get',
        assignment_id: 501,
        download_attachments: true,
      });
      assert.equal(assign501.data.id, 501);
      assert.match(assign501.data.instructions, /architecture brief/i);
      assert.equal(assign501.data.downloaded_attachments.length, 1);

      const downloadedPath = assign501.data.downloaded_attachments[0].local_path;
      assert.ok(
        downloadedPath.startsWith(ctx.env.downloadsDir),
        `Starter file must download inside POLYKIT_DATA_DIR/downloads, got ${downloadedPath}`
      );
      assert.equal(fs.existsSync(downloadedPath), true);
      assert.match(fs.readFileSync(downloadedPath, 'utf8'), /def solve/);

      // MCP can only read: the student saves and submits in the desktop app
      const moodle = new MoodleClient({ configStore: ctx.store });
      const solFile = ctx.env.writeWorkspaceFile('refactored_solution.py', 'def solve(x):\n    return x * 3\n');
      const gone = await mcp.callTool('polykit_submit_assignment', { assignment_id: 501, confirm: true }).catch((err) => ({ error: err.message }));
      assert.match(JSON.stringify(gone), /not found/i, 'no MCP tool submits work');
      const draftRes = await moodle.saveAssignmentDraft(501, {
        onlineText: 'Refactored architecture brief and starter solution.',
        filePaths: [solFile],
      });
      assert.equal(draftRes.mode, 'draft');
      assert.equal((await moodle.getSubmissionStatus(501, true)).status, 'draft');
      assert.equal((await moodle.submitAssignment(501, true)).mode, 'submitted');
      assert.equal((await moodle.getSubmissionStatus(501, true)).status, 'submitted');

      ctx.env.assertNoNewRepoArtifacts();
    } finally {
      await mcp.close();
      await ctx.cleanup();
    }
  });

  it('T4-W05: Scenario 5 — Theme & topbar daily usage: Dark/Light switch in Settings, reload persistence, macOS topbar title & menu', async (t) => {
    if (isProgressive && (!hasM2() || !hasM3())) {
      t.skip('awaiting M2/M3: src/main/topbar.js and Settings Dark/Light theme persistence');
      return;
    }

    const ctx = await setupWorkload({
      seedSchedule: true,
      seedMoodle: true,
      configExtra: { theme: 'dark', topbar: { enabled: true, show_next_event: true } },
    });

    const harness = createElectronMockHarness({ dataDir: ctx.env.dataDir, platform: 'darwin' });
    try {
      harness.loadMain();
      const topbarMod = harness.loadModule('src/main/topbar.js');

      const summary = {
        nextClass: { course: 'IT 6011', time: '10:00', location: 'B25 25.104' },
        nextDeadline: { title: 'Sprint 2 Architecture Brief', hoursLeft: 4.0 },
        show_next_event: true,
      };

      const title = topbarMod.formatTopbarTitle(summary);
      assert.ok(title.length > 0 && !/undefined/i.test(title));

      await harness.invokeIpc('topbar:updateSummary', summary);
      assert.ok(harness.trayInstances.length >= 1);
      assert.ok(harness.trayInstances[0].title.length > 0);
      assert.ok(harness.menuTemplates.length >= 1);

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
      assert.equal(ctx.env.readConfig().theme, 'dark');
    } finally {
      harness.restore();
      await ctx.cleanup();
    }
  });

  it('T4-W06: Scenario 6 — Credential rotation & friend-sharing clean export: clear credentials, audit repo & dist/win-unpacked for zero PII and zero Python', async (t) => {
    if (isProgressive && !hasM4Packaging()) {
      t.skip('awaiting M4: assets/, .github/workflows/build-macos.yml, package.json asarUnpack, and dist/win-unpacked');
      return;
    }

    const ctx = await setupWorkload({ seedMoodle: true, seedSchedule: true });
    const mcp = createMcpClient({
      env: ctx.env.getChildEnv(),
      rewriteMap: ctx.suite.rewriteMap,
    });
    try {
      // Rotate an addon's campus password, then clear Moodle & verify MCP blocks while the addon secret stays
      ctx.store.saveConfig({ addons: { 'campus-portal': { secrets: { password: STUDENT.altPassword } } } });

      await mcp.initialize();
      assert.ok(Array.isArray((await mcp.callTool('polykit_moodle_courses', { action: 'list' })).data));

      ctx.store.clearCredentials('moodle');
      const unauthedMcp = await mcp.callTool('polykit_moodle_courses', { action: 'list' });
      assert.match(unauthedMcp.data.error || '', /Not logged in/i);
      assert.equal(ctx.store.loadConfig().addons['campus-portal'].secrets.password, STUDENT.altPassword);

      // Clear all credentials cleanly
      ctx.store.clearCredentials('all');
      const cleared = ctx.store.loadConfig();
      assert.equal(cleared.moodle.token, '');
      assert.deepEqual(cleared.addons['campus-portal'].secrets, {});

      // Repo & packaging privacy audit
      const repoAudit = auditWorkingRepo(ROOT_DIR, { includeStatic: true, checkConfigDotfilesInSrc: true });
      assert.equal(repoAudit.ok, true, `Working repo privacy issues: ${JSON.stringify(repoAudit)}`);

      const pkgAudit = auditPackageJsonConfig(ROOT_DIR);
      assert.equal(pkgAudit.ok, true, `package.json packaging issues: ${pkgAudit.issues.join('; ')}`);

      // Validate assets & macOS workflow
      const iconPng = fs.readFileSync(path.join(ROOT_DIR, 'assets', 'icon.png'));
      assert.equal(iconPng.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])), true);
      const iconIco = fs.readFileSync(path.join(ROOT_DIR, 'assets', 'icon.ico'));
      assert.equal(iconIco.slice(0, 4).equals(Buffer.from([0x00, 0x00, 0x01, 0x00])), true);
      const iconIcns = fs.readFileSync(path.join(ROOT_DIR, 'assets', 'icon.icns'));
      assert.equal(iconIcns.slice(0, 4).toString('ascii'), 'icns');

      const wfPath = path.join(ROOT_DIR, '.github', 'workflows', 'build-macos.yml');
      const wfText = fs.readFileSync(wfPath, 'utf8');
      assert.match(wfText, /macos-latest/);
      assert.equal(scanTextForPii(wfText, wfPath, { includeConfigDotfiles: true }).length, 0);

      // Audit built unpacked Windows bundle if present
      const unpackedDir = path.join(ROOT_DIR, 'dist', 'win-unpacked');
      if (fs.existsSync(unpackedDir)) {
        const buildAudit = auditPackagedBuild(ROOT_DIR, { unpackedDir });
        assert.equal(buildAudit.ok, true, `Packaged build audit failed: ${JSON.stringify(buildAudit)}`);
        assert.deepEqual(buildAudit.forbiddenEntries, []);
        assert.deepEqual(buildAudit.piiViolations, []);
        assert.equal(buildAudit.hasMcpUnpacked, true);
      }
    } finally {
      await mcp.close();
      await ctx.cleanup();
    }
  });

  it('T4-W08: Scenario 8 — Full Electron smoke launch: offscreen window, zero errors, window.polykit, nodeIntegration:false, non-zero PNG, views & themes', async () => {
    const ctx = await setupWorkload({ seedSchedule: true, seedMoodle: true, configExtra: { theme: 'dark' } });
    try {
      const m3Ready = hasM3();
      const shouldVerifyM3 = m3Ready || !isProgressive;

      const script = `(() => {
        const navButtons = Array.from(document.querySelectorAll('[data-nav]')).map((el) => ({
          nav: el.getAttribute('data-nav'),
          rect: el.getBoundingClientRect().toJSON ? el.getBoundingClientRect().toJSON() : {
            width: el.getBoundingClientRect().width,
            height: el.getBoundingClientRect().height,
          },
        }));
        return {
          title: document.title,
          navButtons,
          dataTheme: document.documentElement.getAttribute('data-theme'),
        };
      })()`;

      const smoke = await runElectronSmoke({
        dataDir: ctx.env.dataDir,
        configPath: ctx.env.configPath,
        electronUserData: ctx.env.electronUserData,
        rewriteMap: ctx.suite.rewriteMap,
        offscreen: true,
        testTheme: shouldVerifyM3,
        script,
        timeoutMs: 25000,
      });

      assert.equal(smoke.exitCode, 0, `Electron smoke exited ${smoke.exitCode}: ${smoke.stderr}`);
      assert.equal(smoke.timedOut, false);
      assert.ok(smoke.report && smoke.report.ok, `Smoke failed: ${JSON.stringify(smoke.report)}`);
      assert.equal(smoke.report.windowCreated, true);
      assert.equal(smoke.report.hasPolykit, true);
      assert.equal(smoke.report.nodeLeak, false);
      assert.ok(smoke.report.pngBytes > 0, `Expected non-zero PNG paint, got ${smoke.report.pngBytes}`);
      assert.deepEqual(smoke.report.consoleErrors, []);
      assert.deepEqual(smoke.report.pageErrors, []);
      assert.deepEqual(smoke.report.didFailLoad, []);
      assert.equal(smoke.report.layout.overflowX, false);
      assert.ok(smoke.report.layout.bodyHeight > 0);
      assertNoForbiddenPersonalData(smoke.report, 'electron smoke report');

      if (shouldVerifyM3) {
        assert.equal(smoke.report.themePersistence?.supported, true);
        assert.equal(smoke.report.themePersistence.storedLight, 'light');
        assert.equal(smoke.report.themePersistence.storedDark, 'dark');
        const navs = new Set((smoke.report.customResult?.navButtons || []).map((b) => b.nav));
        for (const requiredView of ['dashboard', 'tasks', 'calendar', 'moodle', 'study', 'ide', 'settings']) {
          assert.equal(navs.has(requiredView), true, `Missing M3 nav view: ${requiredView}`);
        }
      }
    } finally {
      await ctx.cleanup();
    }
  });
  it('T4-W09: Scenario 9 — Offline PDF of a study page keeps every block type, runs no note markup and fetches nothing', async () => {
    const http = require('node:http');
    const os = require('node:os');
    const { spawn } = require('node:child_process');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-pdf-'));
    let hits = 0;
    const server = http.createServer((_req, res) => { hits += 1; res.end(); });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const remote = `http://127.0.0.1:${server.address().port}`;
      const markdown = [
        '# Heading text', '', 'Math $E = mc^2$ and a [link](' + remote + '/page). ^b-abc123', '',
        '> [!tip] Calloutword', '', '| Cellword | B |', '| --- | --- |', '| 1 | 2 |', '', '- [ ] Taskword', '',
        '```', 'codeword()', '```', '', 'The {{c1::Clozeword}} stays.', '', '<!-- pk:q id=b-qqq111 -->', '',
        '![[Embedded]]', '', '![[Nowhere]]', '',
        'مرحبا', '', `![Remotealt](${remote}/a.png)`, '', `<img src="${remote}/b.png" onerror="alert(1)"><script src="${remote}/c.js"></script>`,
      ].join('\n');
      const input = path.join(dir, 'note.json');
      const output = path.join(dir, 'note.pdf');
      const embeds = { embedded: { id: 'pg_inner', title: 'Embedword', markdown: 'Insideword\n\n![[Embedded]]' } };
      fs.writeFileSync(input, JSON.stringify({ title: 'Titleword', markdown, images: {}, embeds, cards: { 'b-qqq111': { prompt: 'Promptword', answer: 'Answerword', options: [] } }, credit: true }));
      const env = { ...process.env, POLYKIT_DATA_DIR: dir };
      delete env.ELECTRON_RUN_AS_NODE;
      const code = await new Promise((resolve, reject) => {
        const child = spawn(require('electron'), [path.join(__dirname, 'fixtures', 'printNoteMain.js'), input, output], { env, stdio: 'ignore', timeout: 60000 });
        child.on('error', reject);
        child.on('exit', resolve);
      });
      assert.equal(code, 0);

      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const open = pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(output)), isEvalSupported: false });
      const doc = await open.promise;
      let text = '';
      const links = [];
      for (let n = 1; n <= doc.numPages; n += 1) {
        const page = await doc.getPage(n);
        text += (await page.getTextContent()).items.map((item) => item.str).join(' ');
        links.push(...(await page.getAnnotations()).map((a) => a.url).filter(Boolean));
      }
      await open.destroy();
      assert.match(text.replace(/\s+/g, ' '), /Made with PolyKit\s*AL-Sayed1\/polykit/, 'the credit is printed');
      assert.ok(links.includes('https://github.com/AL-Sayed1/polykit'), `the credit links to PolyKit (${links.join(', ')})`);
      for (const word of ['Titleword', 'Heading text', 'Calloutword', 'Cellword', 'Taskword', 'codeword', 'Clozeword', 'Promptword', 'Answerword', 'Remotealt', 'Embedword', 'Insideword', 'Embedded page: Nowhere', 'Embedded page: Embedded']) {
        assert.ok(text.replace(/\s+/g, ' ').includes(word), `${word} is in the PDF`);
      }
      assert.doesNotMatch(text, /\^b-abc123|\{\{|pk:q/);
      assert.match(text, /<script src=/, 'raw markup prints as text');
      assert.equal(hits, 0, 'nothing was fetched');
    } finally {
      server.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('T4-W10: Scenario 10 — Offline PDF of a study deck prints every question type, math and pictures, with the answer key last', async () => {
    const os = require('node:os');
    const { spawn } = require('node:child_process');
    const { CARDS } = require('../shared/deckCards');
    const { StudyDeckStore } = require('../../src/services/studyDeckStore');
    const { printableDeck } = require('../../src/main/ipc/studyExport');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-deckpdf-'));
    try {
      const store = new StudyDeckStore({ dataDir: dir });
      const picture = `data:image/png;base64,${fs.readFileSync(path.join(ROOT_DIR, 'assets', 'icon.png')).toString('base64')}`;
      const cards = Object.entries(CARDS).map(([type, card]) => ({ type, ...card, ...(card.background_image ? { background_image: picture } : {}) }));
      cards.push({ type: 'flashcard', prompt: 'Energy is $E = mc^2$ and \\(a_1 + b_2\\)', prompt_image: picture, answer_text: 'Mathword' });
      const deck = store.createDeck({ title: 'Deckword', courseCode: 'IT6001', cards });
      const input = path.join(dir, 'deck.json');
      const output = process.env.POLYKIT_E2E_KEEP_PDF || path.join(dir, 'deck.pdf');
      fs.writeFileSync(input, JSON.stringify(printableDeck(store, deck.id)));
      const env = { ...process.env, POLYKIT_DATA_DIR: dir, POLYKIT_PRINT_KIND: 'deck' };
      delete env.ELECTRON_RUN_AS_NODE;
      const code = await new Promise((resolve, reject) => {
        const child = spawn(require('electron'), [path.join(__dirname, 'fixtures', 'printNoteMain.js'), input, output], { env, stdio: 'ignore', timeout: 60000 });
        child.on('error', reject);
        child.on('exit', resolve);
      });
      assert.equal(code, 0);

      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const open = pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(output)), isEvalSupported: false });
      const doc = await open.promise;
      const pages = [];
      let pictures = 0;
      for (let n = 1; n <= doc.numPages; n += 1) {
        const page = await doc.getPage(n);
        pages.push((await page.getTextContent()).items.map((item) => item.str).join(' ').replace(/\s+/g, ' '));
        const ops = await page.getOperatorList();
        pictures += ops.fnArray.filter((fn) => fn === pdfjs.OPS.paintImageXObject).length;
      }
      await open.destroy();

      const keyPage = pages.findIndex((text) => text.includes('Answer key'));
      assert.ok(keyPage > 0, 'the key starts on its own page');
      const questions = pages.slice(0, keyPage).join(' ');
      const key = pages.slice(keyPage).join(' ');
      assert.match(questions, /Deckword.*IT6001.*16 questions/);
      for (let n = 1; n <= cards.length; n += 1) assert.ok(questions.includes(`Question ${n}`), `question ${n}`);
      for (const word of ['SECRET-flash', 'SECRET-short', 'SECRET-blank', 'SECRET-essay', 'SECRET-code', 'Mathword']) {
        assert.ok(key.includes(word), `${word} is in the key`);
        assert.ok(!questions.includes(word), `${word} is not on the question pages`);
      }
      assert.doesNotMatch(pages.join(' '), /\$E|\\\(|\{\{/, 'math is typeset, not left as source');
      assert.ok(pictures >= 2, `pictures are drawn (${pictures})`);
      assert.doesNotMatch(pages.join(' '), /Made with PolyKit/, 'no credit when it is turned off');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
