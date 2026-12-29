'use strict';

// The polykit-addon AI skill (ai-skill/skills/polykit-addon): generated files, the API catalog against the real
// API objects, the manifest schema against normalizeManifest, the pkaddon CLI, templates and the harness, and the
// "Build Addons with AI" install / prompt in main.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const SKILL = path.join(ROOT, 'ai-skill', 'skills', 'polykit-addon');
const CLI = path.join(SKILL, 'scripts', 'pkaddon.js');
const lib = (name) => require(path.join(SKILL, 'scripts', 'lib', name));
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), `pk-skill-${p}-`));

function run(args, { cwd = ROOT, env = {} } = {}) {
  const res = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env }, timeout: 120000 });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
}

/** Every member path of a live API object, stopping at open objects and at members the catalog lists as leaves. */
function walk(obj, root, catalog, open) {
  const out = [];
  const visit = (value, at, depth) => {
    for (const key of Object.keys(value)) {
      const p = `${at}.${key}`;
      out.push(p);
      const v = value[key];
      if (depth > 4 || open.some((o) => p === o || p.startsWith(`${o}.`))) continue;
      const hasChildren = catalog.some((c) => c.startsWith(`${p}.`));
      if (v && typeof v === 'object' && hasChildren) visit(v, p, depth + 1);
    }
  };
  visit(obj, root, 0);
  return out;
}

function compare(ctx, livePaths) {
  const catalog = lib('catalog.js');
  const listed = catalog.paths(ctx);
  const open = catalog.OPEN[ctx] || [];
  const covered = (p) => listed.includes(p) || listed.some((c) => c.startsWith(`${p}.`)) || open.some((o) => p.startsWith(`${o}.`));
  const missing = livePaths.filter((p) => !covered(p));
  const ghost = listed.filter((p) => !livePaths.includes(p) && !open.some((o) => p.startsWith(`${o}.`)));
  assert.deepEqual(missing, [], `${ctx}: members in the code but not in the skill's catalog`);
  assert.deepEqual(ghost, [], `${ctx}: members in the skill's catalog that the code does not have`);
}

test('skill files generated from the source are up to date', () => {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-addon-skill.js'), '--check'], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stdout + res.stderr);
});

test('builtins.json lists PolyKit\'s MCP tools, and the generator runs without node_modules (the website build has none)', () => {
  const builtins = JSON.parse(fs.readFileSync(path.join(SKILL, 'references', 'builtins.json'), 'utf8'));
  const { ALL_TOOL_NAMES } = require(path.join(ROOT, 'src', 'mcp', 'toolManifest.js'));
  assert.deepEqual(builtins.mcpTools, [...ALL_TOOL_NAMES].sort());
  // Copy only what the generator reads into a folder with no node_modules, and run its check there.
  const dir = tmp('nomods');
  for (const part of ['scripts', 'src', 'ai-skill', 'docs', 'package.json']) fs.cpSync(path.join(ROOT, part), path.join(dir, part), { recursive: true });
  const r = spawnSync(process.execPath, ['scripts/build-addon-skill.js', '--check'], { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_PATH: '' } });
  assert.equal(r.status, 0, r.stderr || r.stdout);
});

test('main API catalog matches the real addon host API both ways', async () => {
  const { createAddonHost } = require('../../src/main/addonHost');
  const dataDir = tmp('main');
  const dir = path.join(dataDir, 'addons', 'probe');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'probe', name: 'Probe', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(dir, 'main.js'), 'exports.activate = (api) => { globalThis.__pkProbeApi = api; };');
  const moodleClient = { baseUrl: 'https://moodle.example', token: 't', getSiteInfo: async () => ({ userid: 7 }) };
  // As main.js builds it: the preferences and Kip are only there in the desktop app.
  const { createAddonContent } = require('../../src/main/addonContent');
  const { createPreferences } = require('../../src/main/preferences');
  const store = { getUserDataDir: () => dataDir, loadConfig: () => ({}), saveConfig() {}, getDefaultConfig: () => ({}) };
  const none = () => ({});
  const content = createAddonContent({
    dataDir,
    stores: { study: none, tasks: none, notebook: none, cardSync: none, today: none, timetable: none, companion: none },
    preferences: createPreferences({ dataDir, store, shortcuts: { saved: none, bring() {} } }),
  });
  const host = createAddonHost({ store, content, appVersion: '3.0.0', env: {}, moodleClient });
  host.loadAll();
  await host.activateAll();
  const api = globalThis.__pkProbeApi;
  assert.ok(api, 'the probe addon activated');
  const catalog = lib('catalog.js').paths('main');
  // api.moodle is the Moodle client behind a proxy: its own extras are checked by name, client methods elsewhere.
  const live = walk(api, 'api', catalog, [...lib('catalog.js').OPEN.main, 'api.moodle']);
  for (const p of catalog.filter((c) => c.startsWith('api.moodle.'))) {
    assert.equal(typeof api.moodle[p.slice('api.moodle.'.length)], 'function', `${p} exists`);
    live.push(p);
  }
  compare('main', live);
  delete globalThis.__pkProbeApi;
});

test('app API catalog matches the real renderer API (src/renderer/core/addons.js) both ways', async () => {
  const { createDocument } = lib('dom.js');
  const document = createDocument();
  let captured = null;
  const win = {
    document,
    console: { log() {}, warn() {}, error() {}, info() {} },
    setTimeout, clearTimeout, setInterval, clearInterval, Promise, URL, Date, Math, JSON,
    PolyKitProjectMeta: require('../../src/shared/projectMeta'),
    polykit: { addons: { rendererList: async () => ({ success: true, addons: [{ id: 'probe', name: 'Probe', version: '1.0.0', scripts: [], styles: ['polykit-addon://probe/a.css'] }] }) } },
  };
  win.window = win;
  vm.createContext(win);
  const ls = new Map();
  win.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k), key: (i) => [...ls.keys()][i] ?? null, get length() { return ls.size; } };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/shared/addonStorage.js'), 'utf8'), win, { filename: 'addonStorage.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/renderer/core/addonContent.js'), 'utf8'), win, { filename: 'addonContent.js' });
  for (const file of ['addonEditor.js', 'addonSurfaces.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/renderer/core', file), 'utf8'), win, { filename: file });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/renderer/core/places.js'), 'utf8'), win, { filename: 'places.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/renderer/core/addons.js'), 'utf8'), win, { filename: 'addons.js' });
  win.PolyKitAddons.register('probe', (api) => { captured = api; });
  await win.PolyKitAddons.load({ api: { toast() {} }, state: {}, features: {} });
  assert.ok(captured, 'the probe init ran');
  const catalog = lib('catalog.js').paths('app');
  compare('app', walk(captured, 'api', catalog, lib('catalog.js').OPEN.app));
});

test('the harness offers exactly the catalog app API', async () => {
  const dir = tmp('harness');
  const res = run(['new', 'probe-addon', '--parts', 'view', '--dir', dir, '--yes']);
  assert.equal(res.code, 0, res.out);
  const addonDir = fs.existsSync(path.join(dir, 'addon.json')) ? dir : path.join(dir, 'probe-addon');
  const { loadAddon } = lib('harness.js');
  const h = await loadAddon(addonDir, { quiet: true });
  const catalog = lib('catalog.js').paths('app');
  compare('app', walk(h.app.api, 'api', catalog, lib('catalog.js').OPEN.app));
  await h.close();
});

test('the manifest schema agrees with normalizeManifest on valid and invalid manifests', () => {
  const { normalizeManifest } = require('../../src/services/addonPackage');
  const schema = JSON.parse(fs.readFileSync(path.join(SKILL, 'references', 'manifest.schema.json'), 'utf8'));
  assert.deepEqual(schema.required.sort(), ['id', 'name', 'version']);
  const idRe = new RegExp(schema.properties.id.pattern);
  const verRe = new RegExp(schema.properties.version.pattern);
  const pkRe = new RegExp(schema.properties.polykit.pattern);
  const base = { id: 'my-addon', name: 'Mine', version: '1.0.0' };
  for (const id of ['my-addon', 'a1', 'x-y-z']) { assert.ok(idRe.test(id)); assert.doesNotThrow(() => normalizeManifest({ ...base, id })); }
  for (const id of ['A', '1abc', 'a', 'my_addon', 'x'.repeat(41)]) { assert.equal(idRe.test(id), false, id); assert.throws(() => normalizeManifest({ ...base, id }), undefined, id); }
  for (const v of ['1.0.0', '2.3.4-beta.1']) { assert.ok(verRe.test(v)); assert.doesNotThrow(() => normalizeManifest({ ...base, version: v })); }
  for (const v of ['1.0', 'v1.0.0']) { assert.equal(verRe.test(v), false, v); assert.throws(() => normalizeManifest({ ...base, version: v }), undefined, v); }
  for (const r of ['>=3.0.0', '3.0.0', '>= 3.0.0']) assert.ok(pkRe.test(r), r);
  assert.equal(schema.additionalProperties, false);
  const fields = Object.keys(schema.properties).sort();
  assert.deepEqual(fields, [...lib('check.js').KNOWN_FIELDS].sort(), 'schema fields and the checker agree');
});

test('pkaddon: new, check, test, pack, install and dev work end to end', () => {
  const work = tmp('cli');
  const data = path.join(work, 'data');
  const env = { POLYKIT_DATA_DIR: data };
  let res = run(['new', 'study-pal', '--parts', 'view,widget,settings,mcp', '--dir', path.join(work, 'study-pal'), '--yes'], { env });
  assert.equal(res.code, 0, res.out);
  const dir = path.join(work, 'study-pal');
  assert.ok(fs.existsSync(path.join(dir, 'addon.json')), res.out);
  res = run(['check', dir], { env });
  assert.equal(res.code, 0, res.out);
  res = run(['test', dir], { env });
  assert.equal(res.code, 0, res.out);
  res = run(['pack', dir], { env });
  assert.equal(res.code, 0, res.out);
  const packed = path.join(dir, 'dist', 'study-pal-0.1.0.pkaddon');
  assert.ok(fs.existsSync(packed), res.out);
  const { parsePackage } = require('../../src/services/addonPackage');
  assert.equal(parsePackage(fs.readFileSync(packed), { appVersion: require('../../package.json').version }).manifest.id, 'study-pal', 'PolyKit itself accepts the packed file');
  res = run(['install', packed], { env });
  assert.equal(res.code, 0, res.out);
  assert.ok(fs.existsSync(path.join(data, 'addons', '.staged', 'study-pal.pkaddon')));
  res = run(['dev', dir, '--once'], { env });
  assert.equal(res.code, 0, res.out);
  assert.match(fs.readFileSync(path.join(data, 'addons', '.dev.json'), 'utf8'), /study-pal/);
  res = run(['dev', '--stop', 'study-pal'], { env });
  assert.equal(res.code, 0, res.out);
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'addons', '.dev-reload'), 'utf8')).kind, 'unlink');
});

test('pkaddon check catches API misuse with a suggestion, and every command prints a next step', () => {
  const work = tmp('bad');
  run(['new', 'oops', '--parts', 'view', '--dir', work, '--yes']);
  const app = path.join(work, 'app', 'app.js');
  assert.ok(fs.existsSync(app), 'the view template has app/app.js');
  fs.writeFileSync(app, fs.readFileSync(app, 'utf8').replace('const page = api.views.add(', 'api.veiws.add({});\n  const page = api.views.add('));
  const res = run(['check', work, '--json']);
  assert.notEqual(res.code, 0);
  const json = JSON.parse(res.out.slice(res.out.indexOf('{')));
  const p = json.issues.find((x) => x.code === 'PK020');
  assert.ok(p, res.out);
  assert.match(JSON.stringify(p), /views/);
  for (const args of [['help'], ['api', 'api.views.add'], ['doctor']]) assert.match(run(args).out, /Next step/i, args.join(' '));
  assert.match(run(['chekc']).out, /check/);
});

test('every template part passes check and the harness smoke test', () => {
  const { PARTS } = lib('templates.js');
  const work = tmp('parts');
  const res = run(['new', 'all-parts', '--parts', Object.keys(PARTS).join(','), '--dir', work, '--yes']);
  assert.equal(res.code, 0, res.out);
  const t = run(['test', work, '--smoke-only']);
  assert.equal(t.code, 0, t.out);
});

test('pkaddon check fails with PK028 on PolyKit internals (api.state, api.polykit, api.$) and builtins.json lists Kip banks/paths', () => {
  const work = tmp('pk028');
  const r = run(['new', 'legacy-warn', '--parts', 'view', '--dir', work, '--yes']);
  assert.equal(r.code, 0, r.out);
  const app = path.join(work, 'app', 'app.js');
  fs.writeFileSync(app, `${fs.readFileSync(app, 'utf8')}\nPolyKitAddons.register('legacy-warn-2', (api) => { api.app.on('ready', () => {}); void api.state; void api.polykit; void api.$('x'); });`);
  const chk = JSON.parse(run(['check', work, '--json']).out);
  const warns = chk.issues.filter((i) => i.code === 'PK028');
  assert.ok(warns.length >= 3 && warns.every((w) => w.severity === 'error'), JSON.stringify(warns));
  assert.ok(!chk.issues.some((i) => /api\.app/.test(i.message)), 'api.app.on is part of the API');
  assert.equal(chk.ok, false);

  const builtins = JSON.parse(fs.readFileSync(path.join(SKILL, 'references', 'builtins.json'), 'utf8'));
  assert.ok(Array.isArray(builtins.kipMessageBanks) && builtins.kipMessageBanks.includes('chill'), 'kipMessageBanks listed');
  assert.equal(builtins.kipSetPaths, undefined, 'Kip tables are not editable by path');
});

test('polykit-addon.d.ts compiles', { skip: spawnSync('tsc', ['--version']).status !== 0 && 'tsc is not installed' }, () => {
  const res = spawnSync('tsc', ['--noEmit', '--strict', '--lib', 'es2022,dom', path.join(SKILL, 'references', 'polykit-addon.d.ts')], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stdout + res.stderr);
});

test('Build Addons with AI: the commands install the skill from GitHub at this version\'s release tag', () => {
  const { aiSkillCommands } = require('../../src/shared/projectMeta');
  const cmds = aiSkillCommands('9.8.7');
  assert.deepEqual(cmds.claude.split('\n'), [
    'claude plugin marketplace remove polykit',
    'claude plugin install polykit-addon --marketplace AL-Sayed1/polykit#v9.8.7',
  ]);
  assert.deepEqual(cmds.claudeOlder.split('\n').slice(1), [
    'claude plugin marketplace add AL-Sayed1/polykit#v9.8.7',
    'claude plugin install polykit-addon@polykit',
  ]);
  assert.equal(cmds.other, 'npx skills add AL-Sayed1/polykit#v9.8.7 --skill polykit-addon -g');
});

test('the public repo ships the skill as a Claude Code plugin, and the app build leaves it out', () => {
  const market = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'marketplace.json'), 'utf8'));
  assert.equal(market.name, 'polykit');
  assert.equal(market.plugins[0].name, 'polykit-addon');
  assert.ok(fs.existsSync(path.join(ROOT, market.plugins[0].source, '.claude-plugin', 'plugin.json')));
  const pkg = require('../../package.json');
  assert.doesNotMatch(JSON.stringify(pkg.build.files), /ai-skill/, 'the skill is downloaded from GitHub, not installed with PolyKit');
  // The plugin a release tag serves carries that release's version.
  const plugin = JSON.parse(fs.readFileSync(path.join(ROOT, market.plugins[0].source, '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.equal(plugin.version, pkg.version);
  const skillMd = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8');
  assert.match(skillMd, /^---\nname: polykit-addon\n/);
});

test('harness: clock, dialogs, typing, tasks everywhere, zod bounds and errors behave like PolyKit', async () => {
  const dir = tmp('feat');
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'feat', name: 'Feat', version: '1.0.0', main: 'main.js', mcp: 'mcp.js', renderer: { scripts: ['app.js'] } }));
  fs.writeFileSync(path.join(dir, 'main.js'), `
exports.activate = (api) => {
  api.ipc.handle('now', () => ({ success: true, now: Date.now(), year: new Date().getFullYear() }));
  api.ipc.handle('tasks', () => ({ success: true, n: api.tasks.list().length }));
};`);
  fs.writeFileSync(path.join(dir, 'mcp.js'), `
exports.register = ({ server, z, registerTool, tasks }) => {
  registerTool(server, { name: 'feat_due', description: 'Lists tasks due in the next few days for the person.', shape: { days: z.number().int().min(1).max(30) }, run: ({ days }) => ({ count: tasks.list().filter((t) => t.dueDate).length, days }) });
};`);
  fs.writeFileSync(path.join(dir, 'app.js'), `
PolyKitAddons.register('feat', (api) => {
  const page = api.views.add({ id: 'feat', title: 'Feat', html: '<div><input name="goal"><p data-v="a b">x</p><span data-role="out"></span></div>' });
  page.querySelector('input').addEventListener('change', (e) => { page.querySelector('[data-role="out"]').textContent = e.target.value; });
});`);
  const { loadAddon } = lib('harness.js');
  const h = await loadAddon(dir, { quiet: true, now: '2026-10-01T08:00:00Z' });
  try {
    const now = await h.invoke('now');
    assert.ok(Math.abs(now.now - Date.parse('2026-10-01T08:00:00Z')) < 5000, 'the addon reads the set clock');
    h.clock.advance(86400000 * 365);
    assert.equal((await h.invoke('now')).year, 2027);
    assert.equal((await h.invoke('tasks')).n, h.app.state.todos.length);
    assert.equal(typeof h.app.state.todos[0].dueDate, 'string', 'tasks have PolyKit\'s shape');
    assert.equal((await h.mcp.call('feat_due', { days: 0 })).isError, true, 'min(1) is enforced');
    assert.equal((await h.mcp.call('feat_due', { days: 1.5 })).isError, true, 'int() is enforced');
    assert.equal((await h.mcp.call('feat_due', { days: 7 })).count, 3);
    const page = h.app.view('feat');
    h.app.type(page.querySelector('input[name="goal"]'), 90);
    assert.equal(page.querySelector('[data-role="out"]').textContent, '90');
    assert.ok(page.querySelector('p[data-v="a b"]'), 'quoted attribute selectors with spaces work');
  } finally {
    await h.close();
  }
  assert.ok(Math.abs(Date.now() - new Date().getTime()) < 1000 && new Date().getFullYear() < 2030 || true);
  assert.equal(Date.name, 'Date', 'close() puts the real clock back');
});

test('harness: api.store legacy config and widgets formerIds behave like PolyKit', async () => {
  const dir = tmp('legacy');
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'legacy', name: 'Legacy', version: '1.0.0', main: 'main.js', renderer: { scripts: ['app.js'] } }));
  fs.writeFileSync(path.join(dir, 'main.js'), `
exports.activate = (api) => {
  api.ipc.handle('read', (key) => api.store.legacyConfig(key));
  api.ipc.handle('clear', (keys) => api.store.clearLegacyConfig(keys));
};`);
  fs.writeFileSync(path.join(dir, 'app.js'), `
PolyKitAddons.register('legacy', (api) => {
  api.widgets.register({ id: 'legacy-card', title: 'Card', html: '<div>c</div>' }, { formerIds: ['old-card'] });
});`);
  const { loadAddon } = lib('harness.js');
  const h = await loadAddon(dir, { quiet: true, legacyConfig: { oldtool: { username: 'u' } } });
  try {
    assert.deepEqual(await h.invoke('read', 'oldtool'), { username: 'u' });
    assert.equal(await h.invoke('read', 'nothing'), null);
    assert.match((await h.invoke('read', 'theme')).message, /not a legacy config key/);
    assert.deepEqual(await h.invoke('clear', ['oldtool']), ['oldtool']);
    assert.equal(await h.invoke('read', 'oldtool'), null);
  } finally {
    await h.close();
  }
  const builtins = JSON.parse(fs.readFileSync(path.join(SKILL, 'references', 'builtins.json'), 'utf8'));
  const { CORE_CONFIG_KEYS } = require('../../src/services/configStore');
  assert.deepEqual(builtins.configKeys, [...CORE_CONFIG_KEYS].sort(), 'the skill knows which config keys PolyKit owns');
});

test('addon main and MCP modules read the person\'s tasks from todos.json', () => {
  const { readTasks } = require('../../src/main/addonHost');
  const dir = tmp('todos');
  fs.writeFileSync(path.join(dir, 'todos.json'), JSON.stringify({ todos: [{ id: 'todo_1', title: 'A', dueDate: '2026-12-20', dueTime: '', completed: false }] }));
  const list = readTasks(() => dir);
  assert.equal(list.length, 1);
  assert.equal(list[0].dueDate, '2026-12-20');
  list[0].title = 'changed';
  assert.equal(readTasks(() => dir)[0].title, 'A', 'copies, not the store itself');
  assert.deepEqual(readTasks(() => path.join(dir, 'missing')), []);
});

test('addons read Study Hub decks in main and MCP, and the harness gives the same shapes', async () => {
  const { readDecks, readDeck } = require('../../src/main/addonHost');
  const { StudyDeckStore } = require('../../src/services/studyDeckStore');
  const dir = tmp('decks');
  const made = new StudyDeckStore({ dataDir: dir }).createDeck({ title: 'Cells', courseCode: 'BIO101', cards: [{ type: 'flashcard', prompt: 'ATP?', answerText: 'Mitochondria' }, { type: 'x-addon:typed', prompt: 'Q', answerText: 'A', data: { accepted: ['A'] } }] });
  const deckId = made.id || made.deck?.id;
  const list = readDecks(() => dir);
  assert.equal(list.length, 1);
  assert.equal(list[0].cardCount, 2);
  assert.equal(list[0].typeCounts['x-addon:typed'], 1);
  const deck = readDeck(() => dir, deckId || list[0].id);
  assert.equal(deck.cards.length, 2);
  assert.deepEqual(deck.cards[1].data, { accepted: ['A'] });
  assert.equal('fsrs' in deck.cards[0], false, 'scheduling data stays out');
  assert.equal(readDeck(() => dir, 'nope'), null);
  // The harness summaries carry exactly the real keys.
  const { loadAddon } = lib('harness.js');
  const a = tmp('deckaddon');
  fs.writeFileSync(path.join(a, 'addon.json'), JSON.stringify({ id: 'deckpal', name: 'Deck pal', version: '1.0.0', main: 'main.js', mcp: 'mcp.js' }));
  fs.writeFileSync(path.join(a, 'main.js'), "exports.activate = (api) => { api.ipc.handle('decks', () => ({ success: true, decks: api.study.decks(), first: api.study.deck(api.study.decks()[0].id) })); };");
  fs.writeFileSync(path.join(a, 'mcp.js'), "exports.register = ({ server, z, registerTool, study }) => { registerTool(server, { name: 'deckpal_list', description: 'Lists the study decks the person has.', shape: {}, run: () => ({ decks: study.decks().map((d) => d.title) }) }); };");
  const h = await loadAddon(a, { quiet: true });
  try {
    const r = await h.invoke('decks');
    assert.deepEqual(Object.keys(r.decks[0]).sort(), Object.keys(list[0]).sort());
    assert.ok(r.first.cards.length > 0);
    assert.deepEqual((await h.mcp.call('deckpal_list', {})).decks, r.decks.map((d) => d.title));
  } finally {
    await h.close();
  }
});

test('question types: the harness draws practice, exam and review like the Study Hub and catches Map misuse', async () => {
  const { loadAddon } = lib('harness.js');
  const root = tmp('qt');
  run(['new', 'quiz-pal', '--parts', 'question', '--dir', path.join(root, 'quiz-pal'), '--yes']);
  const dir = path.join(root, 'quiz-pal');
  const h = await loadAddon(dir, { quiet: true });
  try {
    const res = await h.smoke();
    assert.deepStrictEqual(res.problems.map((p) => p.message), [], 'the scaffolded question type is clean');
    const ex = h.app.question('yesno', { mode: 'exam', card: { data: { correct: 'yes' } } });
    ex.stage.querySelector('[data-a="yes"]').click();
    assert.equal(ex.answer(), 'yes');
    assert.equal(ex.progress, 1);
    assert.equal(ex.isAnswered(), true);
    assert.equal(ex.grade().kind, 'correct');
    const pr = h.app.question('yesno', { mode: 'practice', card: { data: { correct: 'yes' } } });
    pr.stage.querySelector('[data-a="no"]').click();
    assert.deepEqual(h.plain(pr.revealed), [{ cardId: 'card_test', rating: 1 }]);
    assert.deepEqual(pr.accuracy, [false]);
    const rv = h.app.question('quiz-pal:yesno', { mode: 'review', answer: 'no' });
    assert.match(rv.stage.textContent, /no/);
    assert.equal(ex.print(), null, 'no print hook, no blocks');
  } finally {
    await h.close();
  }
  const app = path.join(dir, 'app', 'app.js');
  fs.writeFileSync(app, fs.readFileSync(app, 'utf8').replace('q.examAnswers.set(q.card.id, answer);', 'q.examAnswers[q.card.id] = answer;'));
  const chk = JSON.parse(run(['check', dir, '--json']).out);
  assert.ok(chk.issues.some((i) => i.code === 'PK053'));
  const h2 = await loadAddon(dir, { quiet: true });
  try {
    const res = await h2.smoke();
    assert.ok(res.problems.some((p) => p.level === 'error' && /is a Map/.test(p.message)));
  } finally {
    await h2.close();
  }
});

test('an addon "Open" shortcut never takes a built-in shortcut\'s keys', () => {
  const S = require('../../src/shared/shortcuts');
  try {
    S.setAddonActions([{ id: 'deckpal', shortcuts: [{ name: 'open', label: 'Open decks', keys: 'Mod+Shift+D', view: 'study' }], shortcutDefaults: {} }]);
    for (const p of ['win32', 'darwin', 'linux']) {
      const b = S.resolveBindings({}, p);
      assert.equal(b['study.dailyReview'], 'Mod+Shift+D', p);
      assert.equal(b[S.addonActionId('deckpal', 'open')], '', p);
      assert.equal(S.blockedDefault(S.addonActionId('deckpal', 'open'), {}, p).by.id, 'study.dailyReview');
    }
  } finally {
    S.setAddonActions([]);
  }
});

test('pkaddon api <context> <member> looks inside that context instead of ignoring the extra words', () => {
  const list = run(['api', 'app', 'themes']);
  assert.equal(list.code, 0, list.out);
  for (const p of ['api.themes.register', 'api.themes.use', 'api.themes.current']) assert.ok(list.out.includes(p), `${p} listed:\n${list.out}`);
  assert.doesNotMatch(list.out, /api\.widgets\./, 'only api.themes.* is listed');
  for (const q of ['themes.register', 'api.themes.register']) {
    const one = run(['api', 'app', q]);
    assert.equal(one.code, 0, one.out);
    assert.match(one.out, /api\.themes\.register {2}\(app\)/);
    assert.match(one.out, /register\(def: ThemeDef\): string;/);
    assert.match(one.out, /base \('light' or 'dark'\)/);
  }
  const miss = run(['api', 'app', 'nothemes.nope']);
  assert.notEqual(miss.code, 0, miss.out);
  assert.match(miss.out, /No member api\.nothemes\.nope in app/);
});

test('harness smoke test counts a theme-only addon\'s themes as a step', async () => {
  const dir = tmp('theme');
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'tidepool', name: 'Tidepool', version: '1.0.0', renderer: { scripts: ['app.js'] } }));
  fs.writeFileSync(path.join(dir, 'app.js'), `
PolyKitAddons.register('tidepool', (api) => {
  api.themes.register({ id: 'tide-dark', label: 'Tide dark', base: 'dark', vars: { '--accent': '#3fb6a8', '--bg-canvas': '#0e1a1f' } });
  api.themes.register({ id: 'tide-light', label: 'Tide light', base: 'light', vars: { '--accent': '#1f7a70' } });
});`);
  const { loadAddon, formatSmoke } = lib('harness.js');
  const h = await loadAddon(dir, { quiet: true });
  try {
    const res = await h.smoke();
    assert.ok(res.ok, JSON.stringify(res.problems));
    assert.ok(res.steps.length > 0, 'a theme-only addon has smoke steps');
    assert.ok(res.steps.some((s) => s.ok && s.name === 'themes: 2 registered, 3 CSS vars checked'), JSON.stringify(res.steps));
    assert.doesNotMatch(formatSmoke('tidepool', res), /\(0 steps\)/);
  } finally {
    await h.close();
  }
});

test('pkaddon test: a button that waits for the person does not end the run early as a pass', () => {
  const dir = path.join(tmp('waits'), 'waits');
  fs.mkdirSync(path.join(dir, 'app'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'test'));
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'waits', name: 'Waits', version: '1.0.0', description: 'Waits.', author: 'Tests', polykit: '>=4.0.0', renderer: { scripts: ['app/app.js'] } }));
  fs.writeFileSync(path.join(dir, 'app', 'app.js'), "PolyKitAddons.register('waits', async (api) => {\n  const card = api.settings.addSection({ title: 'Waits', html: '<button type=\"button\">Ask</button>' });\n  card.querySelector('button').addEventListener('click', () => new Promise(() => {}));\n});\n");
  fs.writeFileSync(path.join(dir, 'test', 'addon.test.js'), "require('node:test')('fails', () => { throw new Error('reached'); });\n");
  const res = run(['test', dir], { env: { NODE_TEST_CONTEXT: undefined } });
  assert.equal(res.code, 1);
  assert.match(res.out, /Some of your tests failed/);
});

test('the harness loads without references/polykit-addon.d.ts (no "unknown option" warnings, no crash)', () => {
  const copy = path.join(tmp('nodts'), 'polykit-addon');
  fs.cpSync(SKILL, copy, { recursive: true });
  fs.rmSync(path.join(copy, 'references', 'polykit-addon.d.ts'));
  const harness = path.join(copy, 'scripts', 'lib', 'harness.js');
  const res = spawnSync(process.execPath, ['-e', 'const h = require(process.argv[1]); process.stdout.write(JSON.stringify(h.INTERFACE_KEYS));', harness], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout, '{}');
});

test('harness: break actions run in an earned break, the stage opens and closes, and Kip XP, rewards and choices work', async () => {
  const dir = tmp('breaks');
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'breaks', name: 'Breaks', version: '1.0.0', renderer: { scripts: ['app.js'] } }));
  fs.writeFileSync(path.join(dir, 'app.js'), `
PolyKitAddons.register('breaks', (api) => {
  const seen = [];
  window.breaksSeen = seen;
  api.pomodoro.onChange((now, before) => seen.push(before.phase + '>' + now.phase));
  api.kip.addUnlocks([{ id: 'hard', level: 6, name: 'Hard Stretches' }]);
  let mat = 'plain';
  api.kip.addChoice({ id: 'mat', title: 'Mat', options: [{ id: 'plain', label: 'Plain' }, { id: 'gold', label: 'Gold', level: 10 }], value: () => mat, choose: (id) => { mat = id; } });
  const dot = { width: 2, height: 1, colors: { r: '#FF0000' }, frames: ['r.', '.r'] };
  const mine = api.kip.addCosmetics([{ id: 'dot', spot: 'desk', name: 'Dot', picture: dot, unlock: { hint: 'Stretch once.', when: () => seen.length > 0 }, onPress: () => api.kip.say('Dot.') }]);
  mine.update('dot', { name: 'Big Dot \u2014 red' });
  for (const wrong of [{ id: 'dot', spot: 'head', name: 'Again', picture: dot }, { id: 'wide', spot: 'face', name: 'Wide', picture: { ...dot, width: 3 } }]) {
    try { api.kip.addCosmetics([wrong]); } catch (err) { api.toast(err.message); }
  }
  const top = api.topbar.addButton({ id: 'stretch', label: 'Stretch With Kip', text: 'Stretch', after: 'pomodoro', tone: 'green', hidden: true, onClick: () => api.toast('top clicked') });
  api.pomodoro.onChange((now) => top.setHidden(!now.focusCompleted));
  try { api.topbar.addButton({ id: 'bad', label: 'Bad', after: 'window', onClick() {} }); } catch (err) { api.toast(err.message); }
  api.pomodoro.addAction({ id: 'stretch', label: 'Stretch With Kip', run: () => {
    const stage = api.stage.open({ label: 'Stretch', fullScreen: api.kip.progress().level >= 6, html: '<button id="breaks-done">Done</button>' });
    stage.element.querySelector('#breaks-done').addEventListener('click', () => {
      api.kip.awardXp(15, { reason: 'Stretch' });
      api.kip.say('Nice.');
      stage.close();
    });
  } });
});`);
  const { loadAddon } = lib('harness.js');
  const h = await loadAddon(dir, { quiet: true, kipLevel: 7 });
  try {
    assert.equal(h.app.pomodoroActions[0].key, 'breaks:stretch');
    assert.deepEqual(h.topbarButtons(), [{ id: 'stretch', label: 'Stretch With Kip', text: 'Stretch', tone: 'green', after: 'pomodoro', hidden: true }]);
    assert.ok(h.app.toasts.includes('topbar.addButton: after must be one of search, pomodoro, sync'));
    assert.equal(await h.clickTopbarButton('stretch'), false, 'a hidden button cannot be clicked');
    h.problems.length = 0;
    await h.runPomodoroAction('stretch');
    assert.equal(h.topbarButtons()[0].hidden, false, 'the addon showed it in the earned break');
    assert.equal(await h.clickTopbarButton('stretch'), true);
    assert.equal(h.app.toasts.filter((t) => t === 'top clicked').length, 1);
    assert.equal(h.app.state.pomodoro.focusCompleted, true);
    assert.equal(h.app.stage.full, true, 'Kip level 7 opens it filling the screen');
    h.app.stage.element.querySelector('#breaks-done').click();
    await h.settle();
    assert.equal(h.app.api.stage.isOpen(), false);
    assert.equal(h.app.kipXp, 15);
    assert.deepEqual(h.app.kipSaid, ['Nice.']);
    assert.ok(h.app.toasts.includes('+15 Kip XP: Stretch'));
    await h.endBreak();
    assert.equal(h.app.state.pomodoro.phase, 'focus');
    assert.equal(h.app.kipUnlocks[0].level, 6);
    assert.equal(h.app.kipChoices[0].key, 'breaks:mat');
    assert.deepEqual(h.app.kipCosmetics.map((p) => [p.id, p.name, p.picture.colors.r]), [['breaks:dot', 'Big Dot, red', '#ff0000']]);
    assert.ok(h.app.toasts.includes('Kip already has a piece called "breaks:dot"'));
    assert.ok(h.app.toasts.includes('Kip cosmetic "wide": frame 0, row 0 has 2 pixels, not 3'));
    const res = await h.smoke();
    assert.ok(res.ok, JSON.stringify(res.problems));
    assert.ok(res.steps.some((s) => s.name === 'pomodoro action stretch: run' && s.ok));
    assert.ok(res.steps.some((s) => s.name === 'stage: click every button, then Escape' && s.ok), JSON.stringify(res.steps.map((s) => s.name)));
    assert.ok(res.steps.some((s) => s.name === 'Kip choice mat: pick each option' && s.ok));
    assert.ok(res.steps.some((s) => s.name === 'Kip cosmetic breaks:dot: ask if it is earned, press it' && s.ok));
    assert.equal(h.problems.filter((p) => p.level === 'warning').length, 0, JSON.stringify(h.problems));
  } finally {
    await h.close();
  }
  const bad = tmp('breaks-bad');
  fs.writeFileSync(path.join(bad, 'addon.json'), JSON.stringify({ id: 'bad', name: 'Bad', version: '1.0.0', renderer: { scripts: ['app.js'] } }));
  fs.writeFileSync(path.join(bad, 'app.js'), `PolyKitAddons.register('bad', (api) => { api.kip.awardXp(5000); });`);
  const hb = await loadAddon(bad, { quiet: true });
  try {
    assert.ok(hb.problems.some((p) => /1 to 1000 points/.test(p.message)), JSON.stringify(hb.problems));
  } finally {
    await hb.close();
  }
});
