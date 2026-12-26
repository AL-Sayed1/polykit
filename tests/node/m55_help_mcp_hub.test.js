'use strict';

// PolyKit Docs (the Help view: groups, pages, licenses) and the AI Integration & MCP hub (free port, activity feed,
// client configs).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const RENDERER = path.join(ROOT, 'src', 'renderer');
const Activity = require('../../src/services/mcpActivity');
const Docs = require('../../src/shared/helpDocs.js');
for (const f of fs.readdirSync(path.join(__dirname, '../../src/renderer/features/help/pages'))) {
  require(`../../src/renderer/features/help/pages/${f}`);
}
const Shortcuts = require('../../src/shared/shortcuts.js');
const Platform = require('../../src/shared/platform.js');
const { supports, covered, CLIENTS, PROMPTS } = require('../../src/renderer/features/mcp/workspace.js');
const mcpIpc = require('../../src/main/ipc/mcp.js');
const { getIdeConfigPaths } = require('../../src/main/mcpEmbedded.js');
const { LICENSE } = require('../../src/shared/projectMeta.js');
const { EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');

const html = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');
// How the docs read on one platform: static keys and each action's default keys, formatted for that OS.
const docsFor = (platform) => {
  const bindings = Shortcuts.resolveBindings({}, platform);
  return { platform, keys: (a) => Platform.formatShortcut(a, platform), action: (id) => Platform.formatShortcut(bindings[id] || '', platform) };
};
const allText = (opts) => Docs.ordered().map((p) => [p.title, Docs.plain(p.summary, opts),
  ...p.sections.flatMap((s) => [Docs.plain(s.title, opts), ...s.blocks.flatMap((b) => Docs.blockText(b).map((t) => Docs.plain(t, opts)))])].join('\n')).join('\n');

test('Help: every group on the rail has pages, and every page, link and button points somewhere real', () => {
  const ids = Docs.GROUPS.map((g) => g.id);
  for (const page of Docs.ordered()) assert.ok(ids.includes(page.group), `${page.id} has no group`);
  for (const group of Docs.nav()) assert.ok(group.pages.length > 0, `${group.id} is empty`);
  assert.equal(Docs.ordered()[0].id, 'welcome');
  const views = require('../../src/shared/views.js').VIEWS.map((v) => v.id);
  assert.deepEqual(Docs.validate({ views, sandboxIds: [...fs.readFileSync(path.join(__dirname, '../../src/renderer/features/help/sandbox.js'), 'utf8').matchAll(/define\('([a-z0-9-]+)'/g)].map((m) => m[1]).concat(fs.existsSync(path.join(__dirname, '../../src/renderer/features/help/sandboxes')) ? fs.readdirSync(path.join(__dirname, '../../src/renderer/features/help/sandboxes')).flatMap((f) => [...fs.readFileSync(path.join(__dirname, '../../src/renderer/features/help/sandboxes', f), 'utf8').matchAll(/define\('([a-z0-9-]+)'/g)].map((m) => m[1])) : []), showcaseIds: fs.readdirSync(path.join(__dirname, '../../src/renderer/features/help/showcase')).flatMap((f) => [...fs.readFileSync(path.join(__dirname, '../../src/renderer/features/help/showcase', f), 'utf8').matchAll(/Show\.define\('([a-z0-9-]+)'/g)].map((m) => m[1])) }), []);
  for (const page of Docs.ordered()) {
    if (page.open) assert.ok(html.includes(`id="view-${page.open.view}"`), `${page.id} opens a missing view`);
  }
});

test('Help: each platform reads its own shortcuts only', () => {
  for (const [platform, other] of [['win32', '⌘'], ['darwin', 'Ctrl']]) {
    const text = allText(docsFor(platform));
    assert.ok(!text.includes(other), `${platform} text mentions ${other}`);
  }
});

test('Help: the license page matches the vendored libraries', () => {
  const page = Docs.get('licenses');
  assert.match(Docs.plain(page.summary), /GPL version 3/);
  assert.ok(page.sections.some((s) => s.blocks.some((b) => b[0] === 'p' && Docs.resolveTokens(b[1]).includes(`**${LICENSE}**`))));
  const rows = page.sections.flatMap((s) => s.blocks.filter((b) => b[0] === 'table').flatMap((b) => b[2]));
  const licenseOf = (name) => rows.find((r) => r[0].includes(name))[2];
  assert.equal(licenseOf('KaTeX'), 'MIT');
  assert.equal(licenseOf('ProseMirror'), 'MIT');
  assert.equal(licenseOf('pdf.js'), 'Apache-2.0');
  assert.match(fs.readFileSync(path.join(RENDERER, 'vendor', 'katex', 'LICENSE'), 'utf8'), /MIT License/);
  assert.match(fs.readFileSync(path.join(RENDERER, 'vendor', 'pdfjs', 'VENDOR.md'), 'utf8'), /Apache-2\.0/);
});

test('MCP hub: Copy Config gives each client its own format', () => {
  const config = {
    mcp_remote_json: { a: 1 }, universal_mcp_json: { b: 2 }, agent_prompt: 'setup', npx_launch_cmd: 'npx launch',
    claude_desktop_config_path: 'c', antigravity_config_path: 'a',
  };
  assert.deepEqual([...html.matchAll(/data-client="([a-z]+)"/g)].map((m) => m[1]), Object.keys(CLIENTS));
  assert.deepEqual([...html.matchAll(/data-client="[a-z]+">([^<]+)</g)].map((m) => m[1]), ['Any', 'Claude Desktop', 'Gemini', 'Antigravity / VS Code']);
  assert.match(html, /class="active" data-client="other"/, 'Any is the default');
  assert.deepEqual(JSON.parse(CLIENTS.claude.text(config)), { a: 1 });
  assert.equal(CLIENTS.gemini.text(config), 'npx launch');
  assert.equal(supports(CLIENTS.gemini, 'darwin'), true);
  assert.equal(supports(CLIENTS.gemini, 'win32'), false);
  assert.equal(supports(CLIENTS.gemini, 'linux'), false);
  assert.match(CLIENTS.gemini.unsupported.win32, /Windows/);
  assert.match(CLIENTS.gemini.unsupported.linux, /Linux/);
  assert.doesNotMatch(CLIENTS.gemini.hint + CLIENTS.gemini.unsupported.win32 + CLIENTS.gemini.unsupported.linux, /macOS|Mac\b/);
  assert.doesNotMatch(CLIENTS.gemini.unsupported.win32, /Linux/);
  assert.doesNotMatch(CLIENTS.gemini.unsupported.linux, /Windows/);
  for (const platform of ['darwin', 'win32']) assert.equal(supports(CLIENTS.claude, platform), true);
  assert.equal(CLIENTS.other.text(config), 'setup');
  for (const name of PROMPTS.flatMap((p) => p.text.match(/polykit_\w+/g))) assert.ok(EXPECTED_MCP_TOOL_NAMES.includes(name), name);
});

test('MCP hub: the prompt on screen covers the token', () => {
  assert.equal(covered('Bearer abc123, again abc123', 'abc123'), 'Bearer \u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022, again \u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022');
  assert.equal(covered('no token yet', null), 'no token yet');
});

test('MCP hub: Use Free Port saves a port that can be listened on and restarts the server', async () => {
  const handlers = {};
  const saved = { mcp: { enabled: true, port: 7799 } };
  const runtime = { running: false, port: 7799, token: 't', error: 'Port 7799 is already in use.' };
  let restarts = 0;
  mcpIpc.register({
    app: {},
    ipcMain: { handle: (channel, fn) => { handlers[channel] = fn; } },
    store: { loadConfig: () => saved, saveConfig: (patch) => Object.assign(saved.mcp, patch.mcp) },
    mcpRuntime: runtime,
    syncEmbeddedMcpServer: async () => {
      restarts += 1;
      Object.assign(runtime, { running: true, port: saved.mcp.port, error: null });
    },
    buildMcpRemoteJson: () => ({}),
    buildUnifiedAgentPrompt: () => '',
    resolveMcpScriptPath: () => 'mcpServer.js',
    getIdeConfigPaths,
  });
  const res = await handlers['mcp:setSettings'](null, { useFreePort: true });
  assert.equal(res.success, true);
  assert.equal(restarts, 1);
  assert.notEqual(res.port, 7799);
  assert.ok(res.port >= 1024 && res.port <= 65535);
  await new Promise((resolve, reject) => {
    const server = net.createServer().once('error', reject);
    server.listen(res.port, '127.0.0.1', () => server.close(resolve));
  });
});

test('MCP hub: the activity feed is newest first and carries what Open needs', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-hub-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const deck = Activity.describeToolResult(
    'polykit_study_decks',
    { action: 'add_cards', deck_id: 'deck_1', cards: [{}] },
    { content: [{ text: JSON.stringify({ result: { title: 'Synthetic' } }) }] }
  );
  const gone = Activity.describeToolResult(
    'polykit_study_decks',
    { action: 'delete_deck', deck_id: 'deck_1' },
    { content: [{ text: JSON.stringify({ result: { title: 'Synthetic' } }) }] }
  );
  assert.equal(deck.deckId, 'deck_1');
  assert.equal(gone.deckId, undefined);
  Activity.recordActivity(dataDir, deck);
  Activity.recordActivity(dataDir, { text: 'note', open: 'study', ref: 'pg_1' });
  const handlers = {};
  mcpIpc.register({ ipcMain: { handle: (c, fn) => { handlers[c] = fn; } }, store: { getUserDataDir: () => dataDir } });
  const { events } = await handlers['mcp:activity']();
  assert.deepEqual(events.map((e) => [e.pageId, e.deckId]), [['pg_1', null], [null, 'deck_1']]);
});
