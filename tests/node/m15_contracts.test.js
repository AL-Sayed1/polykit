'use strict';
// R1 guardrails: IPC parity + inventory snapshot, MCP schema snapshot + contract lint.
// Regenerate snapshots only on purpose: UPDATE_SNAPSHOTS=1 npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m15-'));
process.env.POLYKIT_DATA_DIR = TMP;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const { readSourceGroup, REPO_ROOT } = require('../shared/sourceTree');
const { assertMatchesSnapshot } = require('../shared/snapshot');
const { EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
const { READ_ONLY_ANNOTATIONS, WRITE_ANNOTATIONS, DESTRUCTIVE_WRITE_ANNOTATIONS } = require('../../src/mcp/annotations');
const { SAFETY_CRITICAL_TOOLS } = require('../shared/contracts');

// ---------------------------------------------------------------------------------------------------------------------
// IPC parity
// ---------------------------------------------------------------------------------------------------------------------
function collect(source, regex) {
  const out = new Set();
  let m;
  while ((m = regex.exec(source))) out.add(m[1]);
  return out;
}

const mainSrc = readSourceGroup('main');
const preloadSrc = readSourceGroup('preload');
const handledChannels = collect(mainSrc, /ipcMain\.handle\(\s*['"`]([^'"`]+)['"`]/g);
const invokedChannels = collect(preloadSrc, /ipcRenderer\.invoke\(\s*['"`]([^'"`]+)['"`]/g);

test('IPC parity: every handled channel has a preload invoke and vice versa', () => {
  const missingInPreload = [...handledChannels].filter((c) => !invokedChannels.has(c));
  const missingInMain = [...invokedChannels].filter((c) => !handledChannels.has(c));
  assert.deepEqual(missingInPreload, [], `Channels handled in main but not exposed by preload: ${missingInPreload}`);
  assert.deepEqual(missingInMain, [], `Channels invoked by preload but not handled in main: ${missingInMain}`);
});

test('IPC parity: every preload push channel (subscribe) has a webContents.send in main', () => {
  const pushChannels = collect(preloadSrc, /subscribe\(\s*['"`]([^'"`]+)['"`]/g);
  assert.ok(pushChannels.size > 0, 'expected at least one push channel in preload');
  const sentChannels = collect(mainSrc, /\.send\(\s*['"`]([^'"`]+)['"`]/g);
  const orphans = [...pushChannels].filter((c) => !sentChannels.has(c));
  assert.deepEqual(orphans, [], `Preload subscribes to channels main never sends: ${orphans}`);
});

test('IPC inventory snapshot (channel names are a stable public surface)', () => {
  assertMatchesSnapshot('ipc_channels.json', [...handledChannels].sort());
});

// ---------------------------------------------------------------------------------------------------------------------
// MCP schema snapshot + contract lint
// ---------------------------------------------------------------------------------------------------------------------
async function listToolsViaTransport(turboMode) {
  const { createPolykitMcpServer } = require('../../src/mcp/createServer');
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const dataDir = fs.mkdtempSync(path.join(TMP, 'mcp-'));
  const server = createPolykitMcpServer({
    client: { isAuthenticated: true, reloadConfig: () => {} },
    dataDir,
    turboMode,
  });
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm15-contract-test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const { tools } = await client.listTools();
    return tools
      .map((t) => ({
        name: t.name,
        description: t.description || '',
        inputSchema: t.inputSchema,
        annotations: t.annotations || {},
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } finally {
    await client.close();
    await server.close();
  }
}

test('MCP tool list matches EXPECTED_MCP_TOOL_NAMES in both turbo modes', async () => {
  for (const turbo of [false, true]) {
    const tools = await listToolsViaTransport(turbo);
    assert.deepEqual(
      tools.map((t) => t.name),
      [...EXPECTED_MCP_TOOL_NAMES],
      `turbo=${turbo}`
    );
  }
});

test('MCP schema snapshot (name, description, inputSchema, annotations) with turbo off and on', async () => {
  const snapshot = {
    turbo_off: await listToolsViaTransport(false),
    turbo_on: await listToolsViaTransport(true),
  };
  assertMatchesSnapshot('mcp_tools.json', snapshot);
});

// Gaps that existed when R1 landed. K1 must empty this map; the test fails when an entry becomes stale so the list can
// only shrink, and fails when a tool gains a *new* gap.
// K1 closed every description-vs-schema gap; any new gap must be fixed in the tool description, not listed here.
const KNOWN_LINT_GAPS = Object.freeze({});

const ANNOTATION_PRESETS = [READ_ONLY_ANNOTATIONS, WRITE_ANNOTATIONS, DESTRUCTIVE_WRITE_ANNOTATIONS];

test('MCP contract lint: descriptions, property docs, annotation presets', async () => {
  for (const turbo of [false, true]) {
    const tools = await listToolsViaTransport(turbo);
    const problems = [];
    const actualGaps = {};
    for (const tool of tools) {
      if (tool.description.length < 80) problems.push(`${tool.name}: description shorter than 80 chars`);
      const props = (tool.inputSchema && tool.inputSchema.properties) || {};
      for (const [key, schema] of Object.entries(props)) {
        if (!schema || typeof schema.description !== 'string' || !schema.description.trim()) {
          problems.push(`${tool.name}.${key}: missing property description`);
        }
      }
      if (!ANNOTATION_PRESETS.some((preset) => JSON.stringify(preset) === JSON.stringify(tool.annotations))) {
        problems.push(`${tool.name}: annotations are not one of the three presets`);
      }
      const unmentioned = Object.keys(props).filter((k) => !tool.description.includes(k));
      if (unmentioned.length) actualGaps[tool.name] = unmentioned;
    }
    assert.deepEqual(problems, [], `turbo=${turbo}\n${problems.join('\n')}`);
    assert.deepEqual(
      actualGaps,
      KNOWN_LINT_GAPS,
      'Description-vs-schema gaps changed. Fixing a gap? Remove it from KNOWN_LINT_GAPS. New gap? Document the parameter in the tool description.'
    );
  }
});

test('MCP safety annotations: deck deletion stays destructive, timetable and Moodle reads stay read-only (I-1, I-6)', async () => {
  const tools = await listToolsViaTransport(true); // Turbo must not weaken either
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  for (const name of SAFETY_CRITICAL_TOOLS.destructive) {
    assert.deepEqual(byName[name].annotations, DESTRUCTIVE_WRITE_ANNOTATIONS, `${name} must stay destructive in Turbo`);
  }
  for (const name of SAFETY_CRITICAL_TOOLS.readOnly) {
    assert.deepEqual(byName[name].annotations, READ_ONLY_ANNOTATIONS, `${name} must be read-only`);
  }
  assert.ok(!tools.some((t) => /submit|draft|delete|remove|trash/.test(t.name)), 'no Moodle write or delete tool exists');
});

test('IPC push-channel inventory snapshot (webContents.send channels exposed through preload subscribe)', () => {
  const pushChannels = collect(preloadSrc, /subscribe\(\s*['"`]([^'"`]+)['"`]/g);
  assert.ok(pushChannels.has('study:changed'), 'preload must expose study.onChanged');
  assertMatchesSnapshot('ipc_push_channels.json', [...pushChannels].sort());
});

test('study:changed wiring: preload onChanged + Study Hub subscribes and reloads when visible', () => {
  assert.match(preloadSrc, /onChanged:\s*\(cb\)\s*=>\s*subscribe\('study:changed',\s*cb\)/);
  const hub = fs.readFileSync(path.join(REPO_ROOT, 'src', 'renderer', 'features', 'study', 'hub.js'), 'utf8');
  assert.match(hub, /polykit\?\.study\?\.onChanged\?\.\(/);
  assert.match(hub, /state\.view !== 'study'/);
  assert.match(hub, /state\.studyNeedsRefresh = true/);
});

test('MCP create/edit deck tools call deps.onStudyChanged and still succeed when the hook throws', async () => {
  const { createPolykitMcpServer } = require('../../src/mcp/createServer');
  const calls = [];
  const dataDir = fs.mkdtempSync(path.join(TMP, 'study-hook-'));
  const server = createPolykitMcpServer({
    client: { isAuthenticated: true, reloadConfig: () => {} },
    dataDir,
    onStudyChanged: (payload) => {
      calls.push(payload);
      if (calls.length === 2) throw new Error('renderer gone');
    },
  });
  const tools = server._registeredTools;
  const created = await tools.polykit_study_decks.handler({ action: 'create',
    title: 'Hook Deck',
    course_code: 'IT0001',
    cards: [{ type: 'flashcard', prompt: 'Q?', answer_text: 'A' }],
  });
  const deckId = JSON.parse(created.content[0].text).deck.id;
  assert.deepEqual(calls[0], { action: 'create_deck', deckId });
  const renamed = await tools.polykit_study_decks.handler({ deck_id: deckId, action: 'rename', title: 'Hook Deck 2' });
  assert.equal(JSON.parse(renamed.content[0].text).success, true);
  assert.deepEqual(calls[1], { action: 'rename', deckId });
});

test('Embedded MCP write (HTTP) makes main send study:changed to the main window', async () => {
  const net = require('node:net');
  const { createElectronMockHarness } = require('../e2e/helpers/electronRunner');
  const configStore = require('../../src/services/configStore');
  const port = await new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
    srv.on('error', reject);
  });
  const dir = fs.mkdtempSync(path.join(TMP, 'study-push-'));
  const prev = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = dir;
  configStore
    .createConfigStore({ dataDir: dir, safeStorage: null })
    .saveConfig({ mcp: { enabled: true, port, token: 'pk_test_push_token_123456' } });
  const harness = createElectronMockHarness({ dataDir: dir, platform: 'darwin', singleInstanceLock: true });
  let mainMod = null;
  try {
    mainMod = harness.loadMain();
    const win = mainMod.createWindow();
    const sent = [];
    win.webContents.send = (channel, payload) => sent.push({ channel, payload });
    const status = await mainMod.syncEmbeddedMcpServer();
    assert.equal(status.running, true);
    const res = await fetch(status.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${status.token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'polykit_study_decks',
          arguments: { action: 'create', title: 'Push Deck', course_code: 'IT0002', cards: [{ type: 'flashcard', prompt: 'Q?', answer_text: 'A' }] },
        },
      }),
    });
    assert.equal(res.status, 200);
    await res.text();
    const push = sent.filter((m) => m.channel === 'study:changed');
    assert.equal(push.length, 1, JSON.stringify(sent));
    assert.equal(push[0].payload.action, 'create_deck');
    // The desktop store (shared with embedded MCP) sees the deck the renderer will reload.
    const listed = await harness.invokeIpc('study:listDecks');
    assert.ok(listed.decks.some((d) => d.id === push[0].payload.deckId));
  } finally {
    harness.emitAppEvent('will-quit');
    if (mainMod) await mainMod.stopEmbeddedMcpServer().catch(() => {});
    harness.restore();
    if (prev === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prev;
  }
});
