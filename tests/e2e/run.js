'use strict';

require('../shared/isolate');
const fs = require('node:fs');
const { EXPECTED_MCP_TOOL_COUNT, EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { run } = require('node:test');
const { spec } = require('node:test/reporters');

const { STUDENT, assertNoForbiddenPersonalData } = require('./fixtures/syntheticData');
const validators = require('./fixtures/schemaValidators');
const { createMockPortalSuite } = require('./helpers/mockServers');
const { installFetchRewriter, isFetchRewriterInstalled } = require('./helpers/fetchRewriter');
const {
  ROOT_DIR,
  createHermeticEnv,
  createMcpClient,
  runElectronSmoke,
  createElectronMockHarness,
} = require('./helpers/testEnv');
const { auditE2eDirectory } = require('./helpers/privacyAudit');

const E2E_DIR = __dirname;

const TIER_PATTERNS = {
  1: ['tier1_features.test.js', 'tier1-contracts.test.js'],
  2: ['tier2_boundaries.test.js', 'tier2-integration.test.js'],
  3: ['tier3_pairwise.test.js', 'tier3-electron.test.js'],
  4: ['tier4_workloads.test.js', 'tier4-live-and-pkg.test.js'],
};

function collectJsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectJsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      out.push(full);
    }
  }
  return out;
}

function findTierFiles(tiers) {
  const selected = [];
  const missing = [];
  for (const t of tiers) {
    const candidates = TIER_PATTERNS[t] || [];
    const found = candidates.map((name) => path.join(E2E_DIR, name)).find((p) => fs.existsSync(p));
    if (found) {
      selected.push(found);
      // Extra files for a tier (tier3_addon_hooks.test.js) run after its main file.
      const regex = new RegExp(`^tier${t}[_-].*\\.test\\.js$`);
      for (const f of fs.readdirSync(E2E_DIR).filter((name) => regex.test(name) && !candidates.includes(name)).sort()) {
        selected.push(path.join(E2E_DIR, f));
      }
    } else {
      const regex = new RegExp(`^tier${t}[_-].*\\.test\\.js$`);
      const fallback = fs
        .readdirSync(E2E_DIR)
        .filter((f) => regex.test(f))
        .map((f) => path.join(E2E_DIR, f));
      if (fallback.length) selected.push(...fallback);
      else missing.push(t);
    }
  }
  return { selected, missing };
}

function countTierCases() {
  const counts = {};
  let total = 0;
  for (const t of [1, 2, 3, 4]) {
    const { selected } = findTierFiles([t]);
    let tierCount = 0;
    for (const file of selected) {
      const content = fs.readFileSync(file, 'utf8');
      const matches = content.match(/^\s*(?:test|it)\s*\(/gm) || [];
      tierCount += matches.length;
    }
    counts[`tier${t}`] = { files: selected.map((f) => path.basename(f)), count: tierCount };
    total += tierCount;
  }
  return { counts, total };
}

function getMilestoneCapabilityMap() {
  const check = (rel) => fs.existsSync(path.join(ROOT_DIR, rel));
  return {
    M1_core_services: {
      configStore: check('src/services/configStore.js'),
      moodleClient: check('src/services/moodleClient.js'),
      notifier: check('src/services/notifier.js'),
      mcpServer: check('src/mcp/mcpServer.js'),
    },
    M2_electron_topbar: {
      topbar: check('src/main/topbar.js'),
      addonHost: check('src/main/addonHost.js'),
      main: check('src/main/main.js'),
      preload: check('src/main/preload.js'),
    },
    M3_renderer_ui: {
      indexHtml: check('src/renderer/index.html'),
      stylesCss: check('src/renderer/styles.css'),
      appJs: check('src/renderer/app.js'),
    },
    M4_packaging_ci: {
      iconIco: check('assets/icon.ico'),
      iconIcns: check('assets/icon.icns'),
      trayTemplate: check('assets/trayTemplate.png'),
      macWorkflow: check('.github/workflows/build-macos.yml'),
    },
  };
}

async function runSelfCheck({ verbose = false } = {}) {
  const start = Date.now();
  const log = (...args) => {
    if (verbose) console.log(...args);
  };
  log('[self-check] 1. Syntax-checking all tests/e2e/**/*.js files...');
  const jsFiles = collectJsFiles(E2E_DIR);
  for (const file of jsFiles) {
    const chk = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (chk.status !== 0) {
      throw new Error(`Syntax check failed for ${file}:\n${chk.stderr}`);
    }
  }
  log(`[self-check]    OK (${jsFiles.length} files syntax-clean)`);

  log('[self-check] 2. Auditing tests/e2e/ for forbidden personal data...');
  const piiAudit = auditE2eDirectory(E2E_DIR);
  assert.equal(
    piiAudit.ok,
    true,
    `Privacy violations in tests/e2e/: ${JSON.stringify(piiAudit.violations)}`
  );
  const snapshotAudit = auditE2eDirectory(path.join(__dirname, '..', 'shared', 'snapshots'));
  assert.equal(
    snapshotAudit.ok,
    true,
    `Privacy violations in tests/shared/snapshots/: ${JSON.stringify(snapshotAudit.violations)}`
  );
  assertNoForbiddenPersonalData(STUDENT, 'STUDENT');
  log(`[self-check]    OK (${piiAudit.scannedFiles} files scanned, 0 violations)`);

  log('[self-check] 3. Booting the mock Moodle server & probing all endpoints + faults...');
  const suite = await createMockPortalSuite();
  const restoreFetch = installFetchRewriter(suite.rewriteMap, { blockExternal: true });
  const env = createHermeticEnv();

  try {
    assert.equal(isFetchRewriterInstalled(), true);

    // Verify external host blocking
    await assert.rejects(
      () => globalThis.fetch('https://example.com/blocked'),
      /Blocked unmocked outbound request/
    );

    // Moodle endpoints + upload + pluginfile + .ics + WS + faults
    let r = await globalThis.fetch('https://moodle.example.edu/moodle/login/token.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: STUDENT.id, password: 'wrong', service: 'moodle_mobile_app' }),
    });
    assert.equal((await r.json()).errorcode, 'invalidlogin');

    r = await globalThis.fetch('https://moodle.example.edu/moodle/login/token.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: STUDENT.id, password: STUDENT.password, service: 'moodle_mobile_app' }),
    });
    const tokJson = await r.json();
    assert.equal(tokJson.token, STUDENT.moodleToken);

    const form = new FormData();
    form.append('token', STUDENT.moodleToken);
    form.append('itemid', '0');
    form.append('file_1', new Blob(['hello submission'], { type: 'text/plain' }), 'work.txt');
    r = await globalThis.fetch('https://moodle.example.edu/moodle/webservice/upload.php', {
      method: 'POST',
      body: form,
    });
    const uploadJson = await r.json();
    assert.equal(uploadJson[0].filename, 'work.txt');

    r = await globalThis.fetch(
      `https://moodle.example.edu/moodle/webservice/pluginfile.php/99/mod_assign/introattachment/501/starter_code.py?token=${STUDENT.moodleToken}`
    );
    assert.match(await r.text(), /def solve/);

    r = await globalThis.fetch(
      `https://moodle.example.edu/moodle/calendar/export_execute.php?userid=${STUDENT.moodleUserId}&authtoken=${STUDENT.calendarAuthToken}`
    );
    validators.assertValidMoodleIcs(await r.text());

    // Exercise WS functions + cannotviewreport
    const wsCall = async (fn, extra = {}) => {
      const resp = await globalThis.fetch('https://moodle.example.edu/moodle/webservice/rest/server.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          wstoken: STUDENT.moodleToken,
          wsfunction: fn,
          moodlewsrestformat: 'json',
          ...extra,
        }),
      });
      return resp.json();
    };
    assert.equal((await wsCall('core_webservice_get_site_info')).userid, STUDENT.moodleUserId);
    assert.equal((await wsCall('core_completion_get_course_completion_status', { courseid: 701 })).errorcode, 'cannotviewreport');
    assert.ok((await wsCall('mod_quiz_get_quizzes_by_courses', { 'courseids[0]': 701 })).quizzes.length >= 1);
    assert.equal((await wsCall('core_message_get_unread_notification_count')), 3);
    await wsCall('mod_assign_save_submission', {
      assignmentid: 501,
      'plugindata[onlinetext_editor][text]': 'draft text',
      'plugindata[files_filemanager]': uploadJson[0].itemid,
    });
    let sub = await wsCall('mod_assign_get_submission_status', { assignid: 501 });
    assert.equal(sub.lastattempt.submission.status, 'draft');
    await wsCall('mod_assign_submit_for_grading', { assignmentid: 501, acceptsubmissionstatement: 1 });
    sub = await wsCall('mod_assign_get_submission_status', { assignid: 501 });
    assert.equal(sub.lastattempt.submission.status, 'submitted');

    log('[self-check]    OK (all 5 mock servers + faults + fetchRewriter verified)');

    log('[self-check] 4. Verifying testEnv, MCP stdio client, Electron mock harness & Electron offscreen smoke...');
    env.seedConfig({
      moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
    });
    assert.ok(fs.existsSync(env.configPath));
    env.assertNoNewRepoArtifacts();

    const mcp = createMcpClient({
      env: env.getChildEnv(),
      rewriteMap: suite.rewriteMap,
    });
    const serverInfo = await mcp.initialize();
    assert.equal(serverInfo.name, 'PolyKit');
    const tools = await mcp.listTools();
    assert.equal(tools.length, EXPECTED_MCP_TOOL_COUNT);
    const mcpRes = await mcp.callTool('polykit_moodle_courses', { action: 'list' });
    assert.ok(mcpRes.data !== null);
    await mcp.close();

    const mockHarness = createElectronMockHarness({ dataDir: env.dataDir, platform: 'darwin' });
    try {
      const api = mockHarness.loadPreload();
      assert.equal(api.platform, 'darwin');
      assert.ok(api.moodle && api.schedule && api.notifier && api.window);
    } finally {
      mockHarness.restore();
    }

    const smoke = await runElectronSmoke({
      dataDir: env.dataDir,
      configPath: env.configPath,
      electronUserData: env.electronUserData,
      rewriteMap: suite.rewriteMap,
      offscreen: true,
      timeoutMs: 20000,
    });
    assert.equal(smoke.exitCode, 0, `Electron smoke exited ${smoke.exitCode}: ${smoke.stderr}`);
    assert.ok(smoke.report && smoke.report.ok, `Electron smoke report failed: ${JSON.stringify(smoke.report)}`);
    assert.ok(smoke.report.pngBytes > 0, `Expected offscreen PNG > 0 bytes, got ${smoke.report.pngBytes}`);
    assert.equal(smoke.report.hasPolykit, true);
    assert.equal(smoke.report.nodeLeak, false);

    log(`[self-check]    OK (MCP tools=${tools.length}, Electron PNG=${smoke.report.pngBytes}B)`);

    const tierInfo = countTierCases();
    log('[self-check] 5. Tier test case inventory:', JSON.stringify(tierInfo));
    console.log(`[self-check] PASS (${tierInfo.total} cases, MCP tools=${tools.length}) in ${Date.now() - start}ms`);
  } finally {
    restoreFetch();
    env.cleanup();
    await suite.close();
  }
}

async function runTiers(tiersArg, { progressive, verbose = false, profile = false, workers = 1 }) {
  process.env.POLYKIT_E2E_PROGRESSIVE = progressive ? '1' : '0';
  process.env.POLYKIT_E2E_STRICT = progressive ? '0' : '1';

  const tiers =
    tiersArg === 'all'
      ? [1, 2, 3, 4]
      : String(tiersArg)
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => [1, 2, 3, 4].includes(n));

  if (!tiers.length) {
    throw new Error(`Invalid --tier argument: ${tiersArg}. Use 1, 2, 3, 4, or all.`);
  }

  if (progressive && verbose) {
    console.log('[e2e] Progressive mode enabled. Milestone capability map:');
    console.log(JSON.stringify(getMilestoneCapabilityMap(), null, 2));
  }

  const { selected, missing } = findTierFiles(tiers);
  if (missing.length && !progressive) {
    throw new Error(`Missing test file(s) for tier(s): ${missing.join(', ')}`);
  }
  if (!selected.length) {
    console.log('[e2e] No tier test files found in progressive mode.');
    return;
  }

  const startedAt = Date.now();
  // A progressive run may have no cases at all, and --verbose output is only readable from one process.
  const count = progressive || verbose ? 1 : workers;
  const results = count > 1
    ? await Promise.all(Array.from({ length: count }, (_, i) => runWorker(selected, { index: i, total: count })))
    : [await runFiles(selected, { verbose })];

  const sum = (key) => results.reduce((total, r) => total + r[key], 0);
  const passCount = sum('pass');
  const failCount = sum('fail');
  const skipCount = sum('skip');
  const failures = results.flatMap((r) => r.failures);
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);

  if (!verbose) {
    for (const block of failures) console.error(`\n${block}`);
  }
  if (profile) {
    console.log('[e2e] Slowest cases:');
    for (const t of results.flatMap((r) => r.times).sort((a, b) => b.ms - a.ms).slice(0, 20)) {
      console.log(`  ${(t.ms / 1000).toFixed(1).padStart(6)}s  ${t.name}`);
    }
  }

  if (!progressive && skipCount > 0) {
    throw new Error(`Strict E2E mode forbids skipped tests (skipped=${skipCount}).`);
  }
  // Sharding must never lose a case: every declared one has to report.
  const expected = tiers.reduce((n, t) => n + countTierCases().counts[`tier${t}`].count, 0);
  const missed = !progressive && passCount + failCount !== expected;
  if (failCount > 0 || missed) {
    if (missed) console.error(`[e2e] ${passCount + failCount} cases reported, ${expected} expected.`);
    console.error(`[e2e] FAIL: pass=${passCount}, fail=${failCount}, skip=${skipCount} (${elapsedSec}s)`);
    process.exitCode = 1;
  } else {
    console.log(`[e2e] PASS: ${passCount}/${passCount} (0 failed, ${skipCount} skipped) in ${elapsedSec}s, ${count} worker(s)`);
  }
}

/** Runs the tier files in this process (a child per file) and returns plain, serialisable results. */
async function runFiles(files, { verbose = false } = {}) {
  const out = { pass: 0, fail: 0, skip: 0, failures: [], times: [] };
  const stream = run({
    files,
    // Applies to each tier FILE as a whole (slow CI runners exceed 60 s); app launches have their own timeouts.
    timeout: 300000,
  });

  const timed = (ev) => out.times.push({ name: ev.name, ms: ev.details.duration_ms });
  stream.on('test:pass', (ev) => {
    if (ev.details && ev.details.type !== 'suite') {
      out.pass += 1;
      timed(ev);
    }
  });
  stream.on('test:fail', (ev) => {
    if (ev.details && ev.details.type !== 'suite') {
      out.fail += 1;
      timed(ev);
      const err = ev.details?.error;
      const detail =
        (err && (err.stack || err.message)) ||
        (typeof err === 'string' ? err : JSON.stringify(err));
      out.failures.push(`FAIL: ${ev.name || 'Unnamed test'}\n${detail}`);
    }
  });
  stream.on('test:skip', (ev) => {
    if (!ev.details || ev.details.type !== 'suite') out.skip += 1;
  });

  if (verbose) {
    stream.compose(spec).pipe(process.stdout);
  } else {
    stream.resume();
  }

  await new Promise((resolve, reject) => {
    stream.on('end', resolve);
    stream.on('error', reject);
  });
  return out;
}

/** One shard in its own process: its cases build their own mock servers, data folder and profile. */
function runWorker(files, { index, total }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [__filename, '--worker', JSON.stringify(files)], {
      env: { ...process.env, POLYKIT_E2E_SHARD: `${index}/${total}` },
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    let result = null;
    child.on('message', (message) => {
      result = message;
    });
    child.on('close', (code) => {
      resolve(result || { pass: 0, fail: 1, skip: 0, times: [], failures: [`FAIL: worker ${index} exited with ${code} and no results`] });
    });
  });
}

async function main() {
  const args = process.argv.slice(2);
  const selfCheck = args.includes('--self-check');
  const progressive = args.includes('--progressive');
  const verbose = args.includes('--verbose');
  const profile = args.includes('--profile');
  const requested = Number(args.find((a) => a.startsWith('--workers='))?.slice('--workers='.length));
  const workers = requested >= 1 ? Math.floor(requested) : Math.max(1, Math.min(4, os.availableParallelism() - 2));
  let tierArg = 'all';

  if (args[0] === '--worker') {
    const result = await runFiles(JSON.parse(args[1]));
    process.send(result, () => process.disconnect());
    return;
  }

  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--tier=')) {
      tierArg = args[i].slice('--tier='.length);
    } else if (args[i] === '--tier' && args[i + 1]) {
      tierArg = args[i + 1];
      i += 1;
    }
  }

  if (selfCheck) {
    await runSelfCheck({ verbose });
    return;
  }

  await runTiers(tierArg, { progressive, verbose, profile, workers });
}

main().catch((err) => {
  console.error('[e2e] Fatal error:', err);
  process.exit(1);
});
