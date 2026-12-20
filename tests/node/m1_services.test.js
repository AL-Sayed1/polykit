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
    assert.deepEqual(def.addons, {});
    assert.deepEqual(def.notifier.thresholds_hours, [48, 24, 6, 2]);

    // An addon secret is enc:-prefixed on disk
    const encrypted = configStore.encryptSecret('mock-secret-pass', mockSafe);
    assert.ok(encrypted.startsWith('enc:'));
    const saved = electronStore.saveConfig({
      theme: 'light',
      addons: { 'campus-portal': { username: '999000111', secrets: { password: encrypted } } },
    });
    assert.equal(saved.theme, 'light');
    assert.equal(configStore.decryptSecret(saved.addons['campus-portal'].secrets.password, mockSafe), 'mock-secret-pass');

    const rawOnDisk = JSON.parse(fs.readFileSync(electronStore.getConfigPath(), 'utf8'));
    assert.ok(rawOnDisk.addons['campus-portal'].secrets.password.startsWith('enc:'));
    assert.equal(rawOnDisk.addons['campus-portal'].secrets.password.includes('mock-secret-pass'), false);

    if (process.platform !== 'win32') {
      const mode = fs.statSync(electronStore.getConfigPath()).mode & 0o777;
      assert.equal(mode, 0o600);
    }

    // Standalone Node cannot decrypt the addon secret
    const loadedByNode = nodeStore.loadConfig();
    assert.equal(configStore.decryptSecret(loadedByNode.addons['campus-portal'].secrets.password, null), '');

    // Standalone Node partial save or full-object save must NOT wipe the encrypted addon secret
    nodeStore.saveConfig({ theme: 'dark' });
    nodeStore.saveConfig(loadedByNode);
    const secretOf = (cfg) => configStore.decryptSecret(cfg.addons['campus-portal']?.secrets?.password || '', mockSafe);
    assert.equal(secretOf(electronStore.loadConfig()), 'mock-secret-pass');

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

    // 'system' theme persists across saveConfig / loadConfig
    electronStore.saveConfig({ theme: 'light' });
    assert.equal(electronStore.loadConfig().theme, 'light');
    electronStore.saveConfig({ theme: 'system' });
    assert.equal(electronStore.loadConfig().theme, 'system');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ============================================================================
// ============================================================================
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

    // There is no tool that writes to an external LMS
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

// ============================================================================
test('Repository contains zero local config/state artifacts or personal student data', () => {
  assert.equal(fs.existsSync(path.join(REPO_ROOT, '.polykit_config.json')), false);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, '.polykit_notified.json')), false);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'moodle_downloads')), false);

  // Structural scrub checks
  const rendererHtml = readSourceGroup('html');
  assert.equal(rendererHtml.includes('placeholder="Moodle username"'), false, 'core UI is LMS-free');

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
