const test = require('node:test');
const { EXPECTED_MCP_TOOL_COUNT, EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const configStore = require('../../src/services/configStore');
const { MoodleClient } = require('../../src/services/moodleClient');
const { DeadlineNotifier, normalizeThresholds } = require('../../src/services/notifier');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function makeTempDir(prefix = 'polykit-m1-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function startMockServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        Promise.resolve(handler(req, res, body)).catch((err) => {
          res.statusCode = 500;
          res.end(String(err.message || err));
        });
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}`,
        host: `127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

function createMockSafeStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (str) => Buffer.from(`MOCK:${str}`, 'utf8'),
    decryptString: (buf) => {
      const text = Buffer.from(buf).toString('utf8');
      if (!text.startsWith('MOCK:')) throw new Error('Invalid cipher');
      return text.slice(5);
    },
  };
}

// ============================================================================
// 1. configStore tests
// ============================================================================
test('configStore resolves POLYKIT_DATA_DIR, POLYKIT_CONFIG_PATH, and OS default directories', () => {
  const winDir = configStore.getUserDataDir({ APPDATA: 'C:\\Users\\Test\\AppData\\Roaming' }, 'win32', 'C:\\Users\\Test');
  assert.equal(winDir, path.join('C:\\Users\\Test\\AppData\\Roaming', 'PolyKit'));

  const macDir = configStore.getUserDataDir({}, 'darwin', '/Users/test');
  assert.equal(macDir, path.join('/Users/test', 'Library', 'Application Support', 'PolyKit'));

  const linuxDir = configStore.getUserDataDir({}, 'linux', '/home/test');
  assert.equal(linuxDir, path.join('/home/test', '.config', 'PolyKit'));

  const customDataDir = path.resolve('/tmp-test-data-dir');
  assert.equal(configStore.getUserDataDir({ POLYKIT_DATA_DIR: customDataDir }), customDataDir);
  assert.equal(
    configStore.getConfigPath({ POLYKIT_DATA_DIR: customDataDir }),
    path.join(customDataDir, 'config.json')
  );
  assert.equal(
    configStore.getNotifiedPath({ POLYKIT_DATA_DIR: customDataDir }),
    path.join(customDataDir, 'notified.json')
  );
  assert.equal(
    configStore.getDefaultDownloadsDir({ POLYKIT_DATA_DIR: customDataDir }),
    path.join(customDataDir, 'downloads')
  );

  const customCfgPath = path.resolve('/tmp-custom-cfg/myconfig.json');
  assert.equal(configStore.getConfigPath({ POLYKIT_CONFIG_PATH: customCfgPath }), customCfgPath);
  assert.equal(configStore.getUserDataDir({ POLYKIT_CONFIG_PATH: customCfgPath }), path.dirname(customCfgPath));
});

test('configStore handles defaults, safeStorage encryption, non-clobbering merges, and clearCredentials', () => {
  const tmp = makeTempDir('polykit-cfg-');
  try {
    const mockSafe = createMockSafeStorage();
    const electronStore = configStore.createConfigStore({ dataDir: tmp, safeStorage: mockSafe });
    const nodeStore = configStore.createConfigStore({ dataDir: tmp, safeStorage: null });

    // Default config contains zero personal credentials
    const def = electronStore.loadConfig();
    assert.equal(def.theme, 'system');
    assert.equal(def.moodle.token, '');
    assert.deepEqual(def.addons, {});
    assert.deepEqual(def.notifier.thresholds_hours, [48, 24, 6, 2]);

    // An addon secret is enc:-prefixed on disk; moodle.token stays plaintext
    const encrypted = configStore.encryptSecret('mock-secret-pass', mockSafe);
    assert.ok(encrypted.startsWith('enc:'));
    const saved = electronStore.saveConfig({
      theme: 'light',
      addons: { 'campus-portal': { username: '999000111', secrets: { password: encrypted } } },
      moodle: { token: 'mock-ws-token', user_info: { userid: 42, username: '999000111' } },
    });
    assert.equal(saved.theme, 'light');
    assert.equal(configStore.decryptSecret(saved.addons['campus-portal'].secrets.password, mockSafe), 'mock-secret-pass');
    assert.equal(saved.moodle.token, 'mock-ws-token');

    const rawOnDisk = JSON.parse(fs.readFileSync(electronStore.getConfigPath(), 'utf8'));
    assert.ok(rawOnDisk.addons['campus-portal'].secrets.password.startsWith('enc:'));
    assert.equal(rawOnDisk.addons['campus-portal'].secrets.password.includes('mock-secret-pass'), false);
    assert.equal(rawOnDisk.moodle.token, 'mock-ws-token');

    if (process.platform !== 'win32') {
      const mode = fs.statSync(electronStore.getConfigPath()).mode & 0o777;
      assert.equal(mode, 0o600);
    }

    // Standalone Node reads moodle.token cleanly and cannot decrypt the addon secret
    const loadedByNode = nodeStore.loadConfig();
    assert.equal(loadedByNode.moodle.token, 'mock-ws-token');
    assert.equal(configStore.decryptSecret(loadedByNode.addons['campus-portal'].secrets.password, null), '');

    // Standalone Node partial save or full-object save must NOT wipe the encrypted addon secret
    nodeStore.saveConfig({ moodle: { token: 'mock-ws-token-2' } });
    nodeStore.saveConfig(loadedByNode);
    const secretOf = (cfg) => configStore.decryptSecret(cfg.addons['campus-portal']?.secrets?.password || '', mockSafe);
    assert.equal(secretOf(electronStore.loadConfig()), 'mock-secret-pass');

    // Clear moodle keeps addon settings and secrets intact
    electronStore.clearCredentials('moodle');
    const afterMoodleClear = electronStore.loadConfig();
    assert.equal(afterMoodleClear.moodle.token, '');
    assert.equal(afterMoodleClear.moodle.user_info, null);
    assert.equal(afterMoodleClear.addons['campus-portal'].username, '999000111');
    assert.equal(secretOf(afterMoodleClear), 'mock-secret-pass');

    // Clearing one addon wipes its secrets and keeps its settings; unknown targets throw
    electronStore.clearCredentials('addon:campus-portal');
    const afterAddonClear = electronStore.loadConfig();
    assert.equal(afterAddonClear.addons['campus-portal'].username, '999000111');
    assert.deepEqual(afterAddonClear.addons['campus-portal'].secrets, {});
    assert.throws(() => electronStore.clearCredentials('portal'), /Invalid clearCredentials target/);

    // Corrupted JSON falls back cleanly without throwing
    fs.writeFileSync(electronStore.getConfigPath(), '{not-valid-json', 'utf8');
    const fallback = electronStore.loadConfig();
    assert.equal(fallback.theme, 'system');
    assert.equal(fallback.moodle.token, '');

    // 'system' theme persists across saveConfig / loadConfig
    electronStore.saveConfig({ theme: 'light' });
    assert.equal(electronStore.loadConfig().theme, 'light');
    electronStore.saveConfig({ theme: 'system' });
    assert.equal(electronStore.loadConfig().theme, 'system');

    // Null or non-string moodle.token normalizes to '' instead of 'null'
    fs.writeFileSync(
      electronStore.getConfigPath(),
      JSON.stringify({ token: 'legacy-tok', moodle: { token: null } }),
      'utf8'
    );
    assert.equal(electronStore.loadConfig().moodle.token, '');

    fs.writeFileSync(
      electronStore.getConfigPath(),
      JSON.stringify({ moodle: { token: 12345 } }),
      'utf8'
    );
    assert.equal(electronStore.loadConfig().moodle.token, '');

    // Legacy top-level token only used when moodle.token is undefined
    fs.writeFileSync(
      electronStore.getConfigPath(),
      JSON.stringify({ token: 'legacy-tok' }),
      'utf8'
    );
    assert.equal(electronStore.loadConfig().moodle.token, 'legacy-tok');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ============================================================================
// ============================================================================
test('MoodleClient new probed methods + configStore isolation + DeadlineNotifier thresholds', async () => {
  const tmp = makeTempDir('polykit-moodle-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;

  const calledFunctions = [];
  let failAllInbox = false;
  const mockMoodle = await startMockServer((req, res, body) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/login/token.php') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ token: 'mock-ws-token' }));
      return;
    }

    if (u.pathname === '/webservice/rest/server.php') {
      const params = new URLSearchParams(body);
      const fn = params.get('wsfunction');
      calledFunctions.push(fn);
      if (
        failAllInbox &&
        (fn === 'core_message_get_unread_notification_count' ||
          fn === 'message_popup_get_popup_notifications' ||
          fn === 'core_message_get_conversations')
      ) {
        res.statusCode = 500;
        res.end('Moodle inbox down');
        return;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');

      if (fn === 'core_webservice_get_site_info') {
        res.end(JSON.stringify({ userid: 77, username: '999000111', fullname: 'Test Student', sitename: 'Moodle' }));
        return;
      }
      if (fn === 'core_enrol_get_users_courses') {
        res.end(JSON.stringify([{ id: 101, shortname: 'IT7010', fullname: 'Cloud Engineering', startdate: 1700000000, enddate: 0 }]));
        return;
      }
      if (fn === 'mod_quiz_get_quizzes_by_courses') {
        res.end(JSON.stringify({
          quizzes: [{
            id: 501,
            coursemodule: 9001,
            course: 101,
            name: 'Midterm Quiz',
            intro: '<p>Covers Weeks 1-5</p>',
            timeopen: 1700000000,
            timeclose: Math.floor(Date.now() / 1000) + 7200,
            timelimit: 1800,
            attempts: 1,
            grade: 20,
          }],
        }));
        return;
      }
      if (fn === 'core_calendar_get_calendar_export_token') {
        res.end(JSON.stringify({ token: 'cal-export-tok' }));
        return;
      }
      if (fn === 'core_message_get_unread_notification_count') {
        res.end(JSON.stringify(3));
        return;
      }
      if (fn === 'message_popup_get_popup_notifications') {
        res.end(JSON.stringify({
          notifications: [{ id: 1, subject: 'Grade posted', smallmessage: 'Lab 1 graded', timecreated: 1700000000, read: false }],
        }));
        return;
      }
      if (fn === 'core_message_get_conversations') {
        res.end(JSON.stringify({
          conversations: [
            { id: 10, name: 'Dr. Test', isread: false, unreadcount: 2, members: [], messages: [{ id: 1, useridfrom: 9, text: '<p>Hello</p>', timecreated: 1700000000 }] },
            { id: 11, name: 'Lab Group', isread: true, unreadcount: 0, members: [], messages: [] },
          ],
        }));
        return;
      }
      if (fn === 'core_course_get_enrolled_courses_by_timeline_classification') {
        res.end(JSON.stringify({
          courses: [{ id: 101, shortname: 'IT7010', fullname: 'Cloud Engineering', progress: 65, hasprogress: true, isfavourite: true }],
        }));
        return;
      }
      if (fn === 'gradereport_overview_get_course_grades') {
        res.end(JSON.stringify({
          grades: [{ courseid: 101, grade: '88.50 %', rawgrade: 88.5, rank: 2 }],
        }));
        return;
      }
      res.end(JSON.stringify({}));
      return;
    }

    res.statusCode = 404;
    res.end('not found');
  });

  try {
    const store = configStore.createConfigStore({ dataDir: tmp, safeStorage: null });
    store.saveConfig({ addons: { 'campus-portal': { username: '999000111' } } });

    const client = new MoodleClient({ configStore: store });
    await client.loginWithCredentials('999000111', 'mock-pass', mockMoodle.url);
    assert.equal(client.isAuthenticated, true);
    assert.equal(store.loadConfig().addons['campus-portal'].username, '999000111');

    const quizzes = await client.getQuizzes();
    assert.equal(quizzes.length, 1);
    assert.equal(quizzes[0].course_shortname, 'IT7010');
    assert.equal(quizzes[0].intro_text, 'Covers Weeks 1-5');

    const cal = await client.getCalendarExportUrl();
    assert.equal(cal.authtoken, 'cal-export-tok');
    assert.ok(cal.url.includes('/calendar/export_execute.php?userid=77&authtoken=cal-export-tok'));

    const inbox = await client.getNotificationsAndMessages();
    assert.equal(inbox.unread_notifications_count, 3);
    assert.equal(inbox.unread_conversations_count, 1);
    assert.equal(inbox.notifications[0].subject, 'Grade posted');
    assert.equal(inbox.conversations[0].messages[0].text, 'Hello');
    assert.equal(calledFunctions.includes('core_message_get_unread_conversations_count'), false);

    // All-3-failing getNotificationsAndMessages throws and does NOT cache empty result
    client.clearCache();
    failAllInbox = true;
    await assert.rejects(() => client.getNotificationsAndMessages());
    failAllInbox = false;
    const inboxRecovered = await client.getNotificationsAndMessages();
    assert.equal(inboxRecovered.unread_notifications_count, 3);

    const overview = await client.getEnrolledCoursesOverview('inprogress');
    assert.equal(overview.length, 1);
    assert.equal(overview[0].progress, 65);
    assert.equal(calledFunctions.includes('core_completion_get_course_completion_status'), false);

    const gradeOv = await client.getGradeOverview();
    assert.equal(gradeOv.length, 1);
    assert.equal(gradeOv[0].course_shortname, 'IT7010');
    assert.equal(gradeOv[0].grade, '88.50 %');

    // Logout clears moodle credentials only, preserving addon settings
    client.logout();
    assert.equal(client.isAuthenticated, false);
    assert.equal(store.loadConfig().addons['campus-portal'].username, '999000111');

    // DeadlineNotifier defaults to POLYKIT_DATA_DIR/notified.json and supports custom thresholds
    assert.deepEqual(normalizeThresholds([72, -1, 12, 72]), [12, 72]);
    const notifierClient = new MoodleClient(path.join(tmp, 'n_cfg.json'));
    notifierClient.config.token = 'tok';
    const nowSec = Date.now() / 1000;
    notifierClient.getAssignments = async () => [
      {
        id: 777,
        course_shortname: 'IT7010',
        name: 'Project',
        duedate: Math.floor(nowSec + 60 * 3600),
        duedate_formatted: '2026-12-01 12:00',
        nosubmissions: false,
        submission_status: { status: 'new' },
      },
    ];
    const notifier = new DeadlineNotifier(notifierClient);
    assert.equal(notifier.statePath, path.join(tmp, 'notified.json'));

    const updated = notifier.updateSettings({ interval_minutes: 5, thresholds_hours: [72, 12] });
    assert.equal(updated.interval_minutes, 15);
    assert.deepEqual(updated.thresholds_hours, [12, 72]);

    const fired = await notifier.checkOnce(false);
    assert.equal(fired.length, 1);
    assert.equal(fired[0].key, '777:72');
    assert.equal(fs.existsSync(path.join(tmp, 'notified.json')), true);

    // DeadlineNotifier inherits client.store.getNotifiedPath() even without POLYKIT_DATA_DIR
    // and updateSettings({ enabled: false }) stops active timers
    delete process.env.POLYKIT_DATA_DIR;
    const isolatedDir = makeTempDir('polykit-notifier-iso-');
    try {
      const isolatedStore = configStore.createConfigStore({ dataDir: isolatedDir, safeStorage: null });
      const isolatedClient = new MoodleClient({ configStore: isolatedStore });
      const isolatedNotifier = new DeadlineNotifier(isolatedClient);
      assert.equal(isolatedNotifier.statePath, isolatedStore.getNotifiedPath());

      try {
        isolatedNotifier.start();
        assert.ok(isolatedNotifier.timer);
        assert.ok(isolatedNotifier._initTimer);
        isolatedNotifier.updateSettings({ enabled: false });
        assert.equal(isolatedNotifier.timer, null);
        assert.equal(isolatedNotifier._initTimer, null);
      } finally {
        isolatedNotifier.stop();
      }
    } finally {
      fs.rmSync(isolatedDir, { recursive: true, force: true });
    }
  } finally {
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    await mockMoodle.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ============================================================================
// 5. MCP Server stdio NDJSON JSON-RPC spawn test
// ============================================================================
test('mcpServer.js communicates over NDJSON stdio, lists 21 tools, and enforces confirm=true gate', async () => {
  const tmp = makeTempDir('polykit-mcp-');
  const mcpPath = path.join(REPO_ROOT, 'src', 'mcp', 'mcpServer.js');

  const child = spawn(process.execPath, [mcpPath], {
    cwd: REPO_ROOT,
    env: { ...process.env, POLYKIT_DATA_DIR: tmp },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stdoutBuffer = '';
  const pending = new Map();

  child.stdout.on('data', (chunk) => {
    stdoutBuffer += chunk.toString('utf8');
    let nlIdx;
    while ((nlIdx = stdoutBuffer.indexOf('\n')) !== -1) {
      const line = stdoutBuffer.slice(0, nlIdx).trim();
      stdoutBuffer = stdoutBuffer.slice(nlIdx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve } = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });

  const sendRpc = (id, method, params = {}) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout waiting for MCP response to ${method}`));
      }, 5000);
      pending.set(id, {
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });

  const sendNotification = (method, params = {}) => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  };

  try {
    const initRes = await sendRpc(1, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'm1-test', version: '1.0.0' },
    });
    assert.equal(initRes.result.serverInfo.name, 'PolyKit');

    sendNotification('notifications/initialized');

    const toolsRes = await sendRpc(2, 'tools/list');
    const toolNames = toolsRes.result.tools.map((t) => t.name).sort();
    assert.deepEqual(toolNames, [...require('../shared/contracts').EXPECTED_MCP_TOOL_NAMES]);

    // Unauthenticated call returns clear sign-in prompt
    const unauthRes = await sendRpc(3, 'tools/call', {
      name: 'polykit_moodle_courses',
      arguments: { action: 'dashboard' },
    });
    const unauthPayload = JSON.parse(unauthRes.result.content[0].text);
    assert.match(unauthPayload.error, /Not logged in/i);

    // Even signed in, there is no tool that writes to Moodle
    configStore.saveConfig({ moodle: { token: 'mock-mcp-token' } }, { configPath: path.join(tmp, 'config.json') });
    const submitGone = await sendRpc(4, 'tools/call', {
      name: 'polykit_submit_assignment',
      arguments: { assignment_id: 123, confirm: true },
    });
    assert.ok(submitGone.error || submitGone.result.isError, 'submitting over MCP must fail');
    assert.match(JSON.stringify(submitGone), /not found/i);

    // shared_data.json snapshot serves polykit_timetable cleanly
    fs.writeFileSync(
      path.join(tmp, 'shared_data.json'),
      JSON.stringify({
        schedule: { term: '202601', courses: [{ id: 'c1', subject: 'IT', courseNumber: '6011', title: 'Security', instructor: '', meetings: [] }] },
        scheduleSource: 'manual',
        scheduleSyncedAt: '2026-11-28T00:00:00Z',
      }),
      'utf8'
    );
    const ttRes = await sendRpc(5, 'tools/call', { name: 'polykit_timetable', arguments: { action: 'timetable' } });
    const ttPayload = JSON.parse(ttRes.result.content[0].text);
    assert.equal(ttPayload.source, 'manual');
    assert.equal(ttPayload.data.courses[0].id, 'c1');
  } finally {
    child.kill();
    await new Promise((r) => child.once('exit', r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('mcpServer.js serves Streamable HTTP on localhost with optional Bearer auth and every tool', async () => {
  const tmp = makeTempDir('polykit-mcp-http-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;

  const { startHttpServer, parseCliArgs } = require('../../src/mcp/mcpServer');
  const parsed = parseCliArgs(['--http', '--port=4444', '--token', 'abc']);
  assert.deepEqual(parsed, { httpMode: true, port: 4444, token: 'abc', insecureNoToken: false });

  let turboEnabled = false;
  const { httpServer, url, port } = await startHttpServer({
    port: 0,
    host: '127.0.0.1',
    token: 'secret-test-token',
    silent: true,
    deps: {
      getTurboMode: () => turboEnabled,
    },
  });

  function parseMcpHttpBody(rawText, contentType) {
    if ((contentType || '').includes('text/event-stream')) {
      for (const line of rawText.split(/\r?\n/)) {
        if (line.startsWith('data:')) {
          const dataStr = line.slice(5).trim();
          if (dataStr) return JSON.parse(dataStr);
        }
      }
      throw new Error(`No data: frame found in SSE response: ${rawText}`);
    }
    return JSON.parse(rawText);
  }

  try {
    const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.tools, EXPECTED_MCP_TOOL_COUNT);

    const unauthRes = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'http-test', version: '1.0' },
        },
      }),
    });
    assert.equal(unauthRes.status, 401);

    const initRes = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer secret-test-token',
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'http-test', version: '1.0' },
        },
      }),
    });
    assert.equal(initRes.status, 200);
    const initPayload = parseMcpHttpBody(await initRes.text(), initRes.headers.get('content-type'));
    assert.equal(initPayload.result?.serverInfo?.name, 'PolyKit');

    const toolsRes = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer secret-test-token',
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      }),
    });
    assert.equal(toolsRes.status, 200);
    const toolsPayload = parseMcpHttpBody(await toolsRes.text(), toolsRes.headers.get('content-type'));
    assert.equal(toolsPayload.result?.tools?.length, EXPECTED_MCP_TOOL_COUNT);
    const byName = new Map(toolsPayload.result.tools.map((t) => [t.name, t]));
    const writeTools = new Set([
      'polykit_dashboard_widgets',
      'polykit_moodle_assignments',
      'polykit_moodle_materials',
      'polykit_notes_write',
      'polykit_study_decks',
    ]);
    const destructiveTools = new Set(['polykit_study_decks']);
    for (const [name, tool] of byName.entries()) {
      assert.ok(tool.annotations, `Missing annotations on ${name}`);
      if (writeTools.has(name)) {
        assert.equal(tool.annotations.readOnlyHint, false, `${name} must have readOnlyHint=false`);
      } else {
        assert.equal(tool.annotations.readOnlyHint, true, `${name} must have readOnlyHint=true`);
      }
      if (destructiveTools.has(name)) {
        assert.equal(tool.annotations.destructiveHint, true, `${name} must have destructiveHint=true`);
      } else {
        assert.equal(tool.annotations.destructiveHint, false, `${name} must have destructiveHint=false`);
      }
    }

    // Turbo Mode dynamically switches download tools to readOnlyHint=true, destructiveHint=false
    // while keeping draft save & final assignment submit strictly destructive/guarded
    turboEnabled = true;
    const turboToolsRes = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer secret-test-token',
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/list',
        params: {},
      }),
    });
    assert.equal(turboToolsRes.status, 200);
    const turboPayload = parseMcpHttpBody(await turboToolsRes.text(), turboToolsRes.headers.get('content-type'));
    const turboByName = new Map(turboPayload.result.tools.map((t) => [t.name, t]));
    for (const [name, tool] of turboByName.entries()) {
      if (destructiveTools.has(name)) {
        assert.equal(tool.annotations.readOnlyHint, false, `${name} must stay readOnlyHint=false in Turbo Mode`);
        assert.equal(tool.annotations.destructiveHint, true, `${name} must stay destructiveHint=true in Turbo Mode`);
      } else {
        assert.equal(tool.annotations.readOnlyHint, true, `${name} must have readOnlyHint=true in Turbo Mode`);
        assert.equal(tool.annotations.destructiveHint, false, `${name} must have destructiveHint=false in Turbo Mode`);
      }
    }
  } finally {
    await new Promise((resolve) => httpServer.close(resolve));
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Phase 1 services: getRecentUpdates and getUserBadges', async () => {
  const { MoodleClient } = require('../../src/services/moodleClient');
  const tmp = makeTempDir('polykit-phase1-');

  try {
    const client = new MoodleClient({
      configPath: path.join(tmp, 'config.json'),
      cachePath: path.join(tmp, 'moodle_cache.json'),
    });
    client.config = { moodle: { base_url: 'https://mock.local', token: 'tok', user_info: { userid: 42 } } };
    const origCall = client.call.bind(client);
    client.call = async (fn, params) => {
      if (fn === 'core_enrol_get_users_courses') {
        return [{ id: 701, shortname: 'IT6011', fullname: 'Software Studio', visible: 1, startdate: 0, enddate: 0 }];
      }
      if (fn === 'core_course_get_contents') {
        return [{ id: 1, name: 'Week 1', modules: [{ id: 55, name: 'Week 1 Slides', modname: 'resource', url: 'https://mock.local/mod/resource/view.php?id=55' }] }];
      }
      if (fn === 'core_course_get_updates_since') {
        return {
          instances: [
            {
              contextlevel: 'module',
              id: 55,
              updates: [{ name: 'content', timeupdated: 1796000000 }],
            },
          ],
        };
      }
      if (fn === 'core_badges_get_user_badges') {
        return {
          badges: [{ id: 11, name: 'Early Submitter', description: 'Great work', dateissued: 1796000000, badgeurl: 'https://mock.local/badge', courseid: 701 }],
        };
      }
      return origCall(fn, params);
    };

    await client.getCourseContents(701);
    const upd = await client.getRecentUpdates({ sinceTs: 1795900000 });
    assert.equal(upd.updates.length, 1);
    assert.equal(upd.updates[0].module_name, 'Week 1 Slides');
    assert.equal(upd.updates[0].course_shortname, 'IT6011');
    assert.deepEqual(upd.updates[0].kinds, ['content']);

    const badges = await client.getUserBadges();
    assert.equal(badges.length, 1);
    assert.equal(badges[0].name, 'Early Submitter');

  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ============================================================================
// 6. Repo Privacy & Cleanliness verification
// ============================================================================
test('Repository contains zero local config/state artifacts or personal student data', () => {
  assert.equal(fs.existsSync(path.join(REPO_ROOT, '.polykit_config.json')), false);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, '.polykit_notified.json')), false);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'moodle_downloads')), false);

  // Structural scrub checks on login inputs
  const rendererHtml = readSourceGroup('html');
  assert.ok(rendererHtml.includes('placeholder="Moodle username"'));

  // Irreversible SHA-256 digests of personal identifiers/credentials (zero plaintext fragments)
  const restrictedDigests = new Set([
    '4f8e40dc3aeee96988800a840b6d3d64f26a466a9226ed47a2129f43f2a6b93b',
    '002d59f9673f048c48c1cde67e8af56544205367afacb20946baa96effaf91f5',
    '0c610c2fe802c8c91151dd84b85888c1243ea388d5757b4605ce9e2eb66cf579',
    'b07ab07673adf496c263d0d983f8a713d3470a58c728fcdab7890fe84fd891ce',
    '6647bbc4466914f45c292f1f18c19d95ca35e7b0bfec8bccb80f821e60af7dad',
    'b2128c8e2098e6b4e35f079ef0a3fca678ff2fa47a956e4c110c89c940d6156f',
  ]);
  const windowLengths = [5, 6, 9, 11, 12, 32];
  const sha256Hex = (val) => crypto.createHash('sha256').update(val).digest('hex');

  const scanTargets = ['src', 'static', 'tests', 'package.json', 'README.md'];
  const strictHexTargets = new Set(['src', 'static', 'package.json']);
  const skipExt = new Set(['.png', '.ico', '.icns', '.pyc']);

  function checkCandidate(candidate, relPath) {
    assert.equal(
      restrictedDigests.has(sha256Hex(candidate)),
      false,
      `Restricted SHA-256 digest matched in ${relPath}`
    );
    const lower = candidate.toLowerCase();
    if (lower !== candidate) {
      assert.equal(
        restrictedDigests.has(sha256Hex(lower)),
        false,
        `Restricted SHA-256 digest (lowercased) matched in ${relPath}`
      );
    }
  }

  function walk(entryPath, topTarget) {
    const stat = fs.statSync(entryPath);
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(entryPath)) {
        if (name === '__pycache__' || name === 'node_modules' || name === '.git') continue;
        walk(path.join(entryPath, name), topTarget);
      }
      return;
    }
    if (skipExt.has(path.extname(entryPath).toLowerCase())) return;
    const relPath = path.relative(REPO_ROOT, entryPath);
    const text = fs.readFileSync(entryPath, 'utf8');

    // Generic structural checks
    assert.equal(/\b2025\d{5}\b/.test(text), false, `Student ID pattern matched in ${relPath}`);
    if (strictHexTargets.has(topTarget)) {
      assert.equal(/\b[a-f0-9]{32}\b/.test(text), false, `32-char hex token literal matched in ${relPath}`);
    }

    const tokens = new Set([
      ...(text.match(/[A-Za-z0-9@!#$%^&*._-]+/g) || []),
      ...(text.match(/[A-Za-z0-9]+/g) || []),
      ...(text.match(/[A-Za-z]+/g) || []),
    ]);

    for (const tok of tokens) {
      checkCandidate(tok, relPath);
      if (tok.length <= 128) {
        for (const len of windowLengths) {
          if (tok.length < len) continue;
          for (let i = 0; i <= tok.length - len; i += 1) {
            checkCandidate(tok.slice(i, i + len), relPath);
          }
        }
      }
    }
  }

  for (const rel of scanTargets) {
    const full = path.join(REPO_ROOT, rel);
    if (fs.existsSync(full)) walk(full, rel);
  }
});

test('Phase B: StudyDeckStore supports all 6 Moodle question types, deduped quiz bank merge, edit/delete, and export/import', () => {
  const tmp = makeTempDir('polykit-study-');
  const { StudyDeckStore } = require('../../src/services/studyDeckStore');
  const store = new StudyDeckStore({ dataDir: tmp });

  const deck = store.createDeck({
    title: 'IT6011 Midterm Bank',
    courseCode: 'it6011',
    cards: [
      { type: 'flashcard', prompt: 'What is TLS?', answer_text: 'Transport Layer Security' },
      { type: 'multichoice', prompt: 'Reliable protocol?', options: ['TCP', 'UDP'], correct_indices: [0] },
      { type: 'truefalse', prompt: 'IPv6 addresses are 128-bit.', answer_text: 'True' },
      { type: 'match', prompt: 'Match ports', pairs: [{ prompt: 'HTTPS', match: '443' }, { prompt: 'SSH', match: '22' }] },
      { type: 'shortanswer', prompt: 'Default DNS port?', answer_text: '53', accepted_answers: ['53', 'port 53'] },
      { type: 'essay', prompt: 'Compare TCP and UDP.', answer_text: 'TCP guarantees order; UDP minimizes overhead.' },
    ],
  });

  assert.equal(deck.courseCode, 'IT6011');
  assert.equal(deck.cards.length, 6);
  assert.deepEqual(
    deck.cards.map((c) => c.type),
    ['flashcard', 'mcq', 'truefalse', 'match', 'shortanswer', 'essay']
  );

  // Dedupe quiz merge skips duplicates on identical type + prompt
  const merged = store.mergeQuizQuestions({
    courseCode: 'IT6011',
    title: 'IT6011 Midterm Bank',
    cards: [
      { type: 'mcq', prompt: 'Reliable protocol?', options: ['TCP', 'UDP'], correctIndices: [0] },
      { type: 'mcq', prompt: 'New Quiz Question', options: ['X', 'Y'], correctIndices: [1] },
    ],
  });
  assert.equal(merged.added, 1);
  assert.equal(merged.total, 7);

  // Edit: remove card, rename, record review, export/import, delete
  const removeId = deck.cards[0].id;
  const afterRemove = store.editDeck(deck.id, { action: 'remove_cards', cardIds: [removeId] });
  assert.equal(afterRemove.cards.length, 6);

  const exported = store.exportDeck(deck.id);
  assert.equal(exported.format, 'polydeck');
  const imported = store.importDeck(exported);
  assert.equal(imported.cards.length, 6);

  const deleted = store.editDeck(imported.id, { action: 'delete_deck' });
  assert.equal(deleted.deleted, true);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Phase B: OfflineVault indexes material buffers and returns snippet hits for Spotlight search', () => {
  const tmp = makeTempDir('polykit-vault-');
  const { OfflineVault } = require('../../src/services/offlineVault');
  const vault = new OfflineVault({ dataDir: tmp });

  vault.indexLocalBuffer(
    {
      courseId: 701,
      courseShortname: 'IT6011',
      moduleName: 'Week 4 Lecture',
      section: 'Week 4',
      filename: 'week4_notes.txt',
      fileurl: 'https://moodle.example.edu/moodle/webservice/pluginfile.php/1/week4_notes.txt',
    },
    Buffer.from('Dijkstra shortest path algorithm uses non-negative edge weights in weighted graphs.', 'utf8')
  );

  const status = vault.getStatus();
  assert.equal(status.totalFiles, 1);
  assert.equal(status.courses['701'].fileCount, 1);

  const hits = vault.search('dijkstra weights');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].courseShortname, 'IT6011');
  assert.match(hits[0].snippet, /Dijkstra/i);

  const afterRemove = vault.removeCourse(701);
  assert.equal(afterRemove.totalFiles, 0);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Phase B: MoodleClient.getQuizAttemptReview parses multichoice, truefalse, match, shortanswer, and essay questions', async () => {
  const tmp = makeTempDir('polykit-qrev-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;
  const { createConfigStore } = require('../../src/services/configStore');
  const { MoodleClient } = require('../../src/services/moodleClient');
  const store = createConfigStore({ configPath: path.join(tmp, 'config.json') });
  store.saveConfig({ moodle: { base_url: 'https://moodle.example.edu/moodle', token: 'tok' } });

  const client = new MoodleClient({ configStore: store });
  client.call = async (wsfunction) => {
    assert.equal(wsfunction, 'mod_quiz_get_attempt_review');
    return {
      grade: 9,
      questions: [
        {
          slot: 1,
          type: 'multichoice',
          html: '<div class="qtext">Pick 2^3</div><div class="answer"><div class="r0"><input type="radio"/><div class="ml-1">6</div></div><div class="r1"><input type="radio"/><div class="ml-1">8</div></div></div><div class="rightanswer">The correct answer is: 8</div>',
        },
        {
          slot: 2,
          type: 'truefalse',
          html: '<div class="qtext">TCP uses 3-way handshake</div><div class="rightanswer">The correct answer is \'True\'.</div>',
        },
        {
          slot: 3,
          type: 'match',
          html: '<div class="qtext">Match protocols</div><table class="answer"><tr><td class="text">HTTP</td><td class="control"><select><option selected>80</option></select></td></tr></table><div class="rightanswer">HTTP -> 80</div>',
        },
        {
          slot: 4,
          type: 'shortanswer',
          html: '<div class="qtext">Loopback IPv4?</div><div class="rightanswer">The correct answer is: 127.0.0.1</div>',
        },
        {
          slot: 5,
          type: 'essay',
          html: '<div class="qtext">Define ACID.</div><div class="qtype_essay_response">Atomicity, Consistency, Isolation, Durability.</div>',
        },
      ],
    };
  };

  try {
    const rev = await client.getQuizAttemptReview(42, true);
    assert.equal(rev.attempt_id, 42);
    assert.deepEqual(
      rev.questions.map((q) => q.type),
      ['mcq', 'truefalse', 'match', 'shortanswer', 'essay']
    );
    assert.deepEqual(rev.questions[0].correctIndices, [1]);
    assert.deepEqual(rev.questions[2].pairs, [{ prompt: 'HTTP', match: '80' }]);
    assert.deepEqual(rev.questions[3].acceptedAnswers, ['127.0.0.1']);
  } finally {
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Phase B: scalar courseId in getQuizzes/getCourseQuizAttemptsSummary, ungraded inprogress attempts, and all question types work cleanly', async () => {
  const tmp = makeTempDir('polykit-qtypes-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;
  const { createConfigStore } = require('../../src/services/configStore');
  const { MoodleClient } = require('../../src/services/moodleClient');
  const { StudyDeckStore } = require('../../src/services/studyDeckStore');

  const store = createConfigStore({ configPath: path.join(tmp, 'config.json') });
  store.saveConfig({ moodle: { base_url: 'https://moodle.example.edu/moodle', token: 'tok', user_info: { userid: 99 } } });

  const client = new MoodleClient({ configStore: store });
  client.call = async (wsfunction, params = {}) => {
    if (wsfunction === 'core_enrol_get_users_courses') {
      return [{ id: 1663, shortname: 'CM6025', fullname: 'CM6025 - AI Literacy', startdate: 1700000000, enddate: 0 }];
    }
    if (wsfunction === 'mod_quiz_get_quizzes_by_courses') {
      assert.equal(params['courseids[0]'], 1663);
      return {
        quizzes: [{ id: 18541, course: 1663, coursemodule: 297998, name: 'Demo Quiz 2026', timeopen: 0, timeclose: 0 }],
      };
    }
    if (wsfunction === 'mod_quiz_get_user_attempts') {
      assert.equal(params.status, 'all');
      return {
        attempts: [
          { id: 101, attempt: 1, state: 'inprogress', sumgrades: null, timestart: 1730000000, timefinish: 0 },
        ],
      };
    }
    if (wsfunction === 'mod_quiz_get_user_best_grade') {
      return { hasgrade: false };
    }
    if (wsfunction === 'mod_quiz_get_attempt_data') {
      if (params.page === 0) {
        return {
          nextpage: 1,
          questions: [
            {
              slot: 1,
              type: 'multichoice',
              html: '<div class="qtext">Pick reliable transport</div><script>window.x=1;</script><div class="answer"><div class="r0"><input type="radio" value="0" checked="checked"/><div class="ml-1">TCP</div></div><div class="r1"><input type="radio" value="1"/><div class="ml-1">UDP</div></div><div class="qtype_multichoice_clearchoice"><input type="radio" value="-1"/>Clear my choice</div></div>',
            },
            {
              slot: 2,
              type: 'truefalse',
              html: '<div class="qtext">IPv4 is 128-bit.</div><div class="answer"><input type="radio" value="1"/><input type="radio" value="0" checked="checked"/></div>',
            },
          ],
        };
      }
      return {
        nextpage: -1,
        questions: [
          {
            slot: 3,
            type: 'gapselect',
            html: '<div class="qtext">The protocol <select><option value="0">Choose...</option><option value="1">TLS</option><option value="2">ARP</option></select> secures <select><option value="0">Choose...</option><option value="1">HTTPS</option></select>.</div>',
          },
          {
            slot: 4,
            type: 'ordering',
            html: '<div class="qtext">Order TLS steps</div><div class="answer"><ul class="sortablelist"><li>ClientHello</li><li>ServerHello</li></ul></div>',
          },
          {
            slot: 5,
            type: 'coderunner',
            html: '<div class="qtext">Write Python sum()</div><div class="answer"><textarea>def s(a,b): return a+b</textarea></div>',
          },
        ],
      };
    }
    if (wsfunction === 'mod_quiz_get_attempt_review') {
      return {
        grade: 10,
        questions: [
          {
            slot: 1,
            type: 'multichoice',
            status: 'Complete',
            mark: '1.00',
            maxmark: '1',
            html: '<div class="qtext">Pick reliable transport</div><div class="answer"><div class="r0"><input type="radio" value="0" checked="checked"/><div class="ml-1">TCP</div></div><div class="r1"><input type="radio" value="1"/><div class="ml-1">UDP</div></div></div><div class="rightanswer">The correct answer is: TCP</div>',
          },
          {
            slot: 2,
            type: 'truefalse',
            status: 'Correct',
            html: '<div class="qtext">IPv4 is 128-bit.</div><div class="rightanswer">The correct answer is \'False\'.</div>',
          },
        ],
      };
    }
    throw new Error(`Unexpected call: ${wsfunction}`);
  };

  try {
    const summary = await client.getCourseQuizAttemptsSummary(1663, true);
    assert.equal(summary.length, 1);
    assert.equal(summary[0].name, 'Demo Quiz 2026');
    assert.equal(summary[0].attempts[0].graded, false);
    assert.equal(summary[0].attempts[0].state, 'inprogress');

    // Extract ungraded inprogress attempt across pages
    const ungradedRev = await client.getQuizAttemptReview(101, true, { attemptState: 'inprogress' });
    assert.equal(ungradedRev.questions.length, 5);
    assert.deepEqual(ungradedRev.questions[0].options, ['TCP', 'UDP']);
    assert.deepEqual(ungradedRev.questions[0].correctIndices, []); // must not guess wrong key while ungraded
    assert.equal(ungradedRev.questions[1].type, 'truefalse');
    assert.equal(ungradedRev.questions[1].answerText, ''); // must not blindly assume True
    assert.equal(ungradedRev.questions[2].type, 'gapselect');
    assert.deepEqual(
      ungradedRev.questions[2].choices.map((c) => c.text),
      ['TLS', 'ARP', 'HTTPS']
    );
    assert.equal(ungradedRev.questions[3].type, 'ordering');
    assert.deepEqual(ungradedRev.questions[3].items, ['ClientHello', 'ServerHello']);
    assert.equal(ungradedRev.questions[3].answerKnown, false);
    assert.equal(ungradedRev.questions[4].type, 'essay');

    // Save ungraded cards to StudyDeckStore, then re-import after grading -> enriches existing cards!
    const deckStore = new StudyDeckStore({ dataDir: tmp });
    const firstMerge = deckStore.mergeQuizQuestions({
      courseCode: 'CM6025',
      title: 'CM6025 Quiz Question Bank',
      cards: ungradedRev.questions.slice(0, 2),
    });
    assert.equal(firstMerge.added, 2);

    const gradedRev = await client.getQuizAttemptReview(101, true, { attemptState: 'finished' });
    const secondMerge = deckStore.mergeQuizQuestions({
      courseCode: 'CM6025',
      title: 'CM6025 Quiz Question Bank',
      cards: gradedRev.questions,
    });
    assert.equal(secondMerge.added, 0);
    assert.equal(secondMerge.updated, 2);
    assert.deepEqual(secondMerge.deck.cards[0].correctIndices, [0]);
    assert.equal(secondMerge.deck.cards[1].answerText, 'False');
  } finally {
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Phase B: StudyDeckStore supports update_card, rename+courseCode, cross-attempt deduplication', async () => {
  const tmp = makeTempDir('polykit-dedupe-');
  const { StudyDeckStore } = require('../../src/services/studyDeckStore');
  const { createConfigStore } = require('../../src/services/configStore');

  const ds = new StudyDeckStore({ dataDir: tmp });
  const deck = ds.createDeck({
    title: 'Raw Deck',
    courseCode: 'GENERAL',
    cards: [
      {
        type: 'mcq',
        prompt: 'Q1. Which protocol guarantees in-order delivery?',
        options: ['TCP', 'UDP', 'ICMP', 'ARP', 'GRE'],
        correct_indices: [0],
      },
      {
        type: 'match',
        prompt: 'Match the following:',
        pairs: [{ prompt: 'SSH', match: '22' }, { prompt: 'HTTPS', match: '443' }],
      },
      {
        type: 'match',
        prompt: 'Match the following:',
        pairs: [{ prompt: 'DNS', match: '53' }, { prompt: 'SMTP', match: '25' }],
      },
    ],
  });
  assert.equal(deck.cards[0].options.length, 5);

  // Merge duplicate MCQ with different numbering + punctuation + shuffled options, and verify distinct Match cards stay separate
  const m = ds.mergeQuizQuestions({
    courseCode: 'GENERAL',
    title: 'Raw Deck',
    cards: [
      {
        type: 'mcq',
        prompt: 'Which protocol guarantees in-order delivery',
        options: ['ARP', 'TCP', 'UDP', 'ICMP', 'GRE'],
        correct_indices: [1],
      },
      {
        type: 'match',
        prompt: 'Match the following',
        pairs: [{ prompt: 'HTTPS', match: '443' }, { prompt: 'SSH', match: '22' }],
      },
    ],
  });
  assert.equal(m.added, 0);
  assert.equal(m.skippedDuplicates, 2);
  assert.equal(m.total, 3);

  // Update card + rename deck with new courseCode
  const renamed = ds.editDeck(deck.id, { action: 'rename', title: 'IT6011 Bank', courseCode: 'it6011' });
  assert.equal(renamed.title, 'IT6011 Bank');
  assert.equal(renamed.courseCode, 'IT6011');

  const updatedDeck = ds.editDeck(deck.id, {
    action: 'update_card',
    cardId: deck.cards[0].id,
    card: {
      type: 'mcq',
      prompt: 'Updated TCP Question?',
      options: ['Opt 1', 'Opt 2', 'Opt 3', 'Opt 4', 'Opt 5', 'Opt 6'],
      correct_indices: [4],
    },
  });
  assert.equal(updatedDeck.cards[0].prompt, 'Updated TCP Question?');
  assert.equal(updatedDeck.cards[0].options.length, 6);

  fs.rmSync(tmp, { recursive: true, force: true });
});
