'use strict';

// The content API where addons get it: the desktop app (main modules and the app-script channel), the watcher that
// reports changes, and MCP modules, whose access follows their tool's annotations.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createAddonContent, RENDERER_METHODS, ENTITIES } = require('../../src/main/addonContent');
const { createPolykitMcpServer } = require('../../src/mcp/createServer');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createTodoStore } = require('../../src/services/todoStore');
const { NotebookStore } = require('../../src/services/notebookStore');
const { createNotebookCardSync } = require('../../src/services/notes/cardSync');

const ROOT = path.join(__dirname, '..', '..');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `pk-host-${name}-`));

function platform(dataDir) {
  const sent = [];
  const win = { isDestroyed: () => false, webContents: { isDestroyed: () => false, send: (channel, payload) => sent.push({ channel, payload }) } };
  const study = new StudyDeckStore({ dataDir });
  const tasks = createTodoStore({ dataDir });
  const notebook = new NotebookStore({ dataDir });
  const cards = createNotebookCardSync({ notebookStore: notebook, studyDeckStore: study });
  const content = createAddonContent({
    dataDir,
    stores: { study: () => study, tasks: () => tasks, notebook: () => notebook, cardSync: () => cards },
    getMainWindow: () => win,
    getWindows: () => [win],
  });
  return { content, sent, study, tasks, notebook };
}

test('app scripts reach the same methods the main process offers over one channel', async () => {
  const win = {};
  require('vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'src/renderer/core/addonContent.js'), 'utf8'), { window: win, console });
  assert.deepEqual(JSON.parse(JSON.stringify(win.PolyKitAddonContent.METHODS)), RENDERER_METHODS);
  const { kip: _mainOnly, ...pageEntities } = ENTITIES;
  assert.deepEqual(JSON.parse(JSON.stringify(win.PolyKitAddonContent.ENTITIES)), pageEntities);

  const { content } = platform(tmp('invoke'));
  const task = await content.invoke('demo', 'tasks', 'create', [{ title: 'From a page', ext: { remote: 1 } }]);
  assert.deepEqual(task.ext, { demo: { remote: 1 } });
  await assert.rejects(content.invoke('demo', 'tasks', 'deleteAll', []), /no api\.tasks\.deleteAll/);
  await assert.rejects(content.invoke('demo', 'constructor', 'constructor', []), /no api/);
});

test('changes reach onChange and the windows; the person\'s own do not refresh the window', async () => {
  const { content, sent, tasks } = platform(tmp('watch'));
  const cleanups = [];
  const api = content.apiFor('demo', cleanups);
  const heard = [];
  api.tasks.onChange((change) => heard.push(`${change.kind}:${change.origin}`));
  content.check(); // takes the starting cursor
  tasks.createTodo({ title: 'Typed by the person' });
  content.check();
  assert.deepEqual(heard, ['created:user']);
  assert.equal(sent.filter((m) => m.channel === 'tasks:changed').length, 0);
  await api.tasks.create({ title: 'Made by an addon' });
  content.check();
  assert.deepEqual(heard, ['created:user', 'created:addon:demo']);
  assert.equal(sent.filter((m) => m.channel === 'tasks:changed').length, 1);
  assert.equal(sent.filter((m) => m.channel === 'addons:change').length, 2);
  cleanups.forEach((off) => off());
  tasks.createTodo({ title: 'After the addon stopped' });
  content.check();
  assert.equal(heard.length, 2);
});

test('a check warns about the person\'s own save and never refuses it', async () => {
  const { content, sent } = platform(tmp('check'));
  content.apiFor('demo', []).tasks.beforeSave(null, (task) => ({ refuse: true, problems: ['No date'], item: { ...task, priority: 'high' } }));
  const saved = await content.beforeUserSave('task', { title: 'Essay' });
  assert.equal(saved.priority, 'high');
  assert.equal(sent.at(-1).channel, 'content:problems');
  await assert.rejects(content.invoke('other', 'tasks', 'create', [{ title: 'x' }]), /No date/);
});

/** An MCP server with one addon whose tools are read-only, writing and destructive. */
async function mcpWithAddon(dataDir) {
  const file = path.join(tmp('mod'), 'mcp.js');
  fs.writeFileSync(file, `exports.register = ({ server, registerTool, annotations, tasks, decks }) => {
    const tool = (name, access) => registerTool(server, {
      name, description: 'Runs one task operation for the test addon.', annotations: annotations[access], shape: {},
      run: async () => {
        const out = { listed: tasks.list().length };
        for (const [step, fn] of [['create', () => tasks.create({ title: 'By AI' })], ['remove', () => tasks.remove(tasks.list()[0].id)]]) {
          try { await fn(); out[step] = 'ok'; } catch (err) { out[step] = err.message; }
        }
        return out;
      },
    });
    tool('demo_read', 'READ_ONLY_ANNOTATIONS');
    tool('demo_write', 'WRITE_ANNOTATIONS');
    tool('demo_destroy', 'DESTRUCTIVE_WRITE_ANNOTATIONS');
  };`);
  const server = createPolykitMcpServer({
    client: { isAuthenticated: true, reloadConfig: () => {} },
    dataDir,
    addonMcpModules: () => [{ id: 'demo', name: 'Demo', file }],
  });
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm115', version: '0.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  const call = async (name, args = {}) => JSON.parse((await client.callTool({ name, arguments: args })).content[0].text);
  return { call, close: () => Promise.all([client.close(), server.close()]) };
}

test('an addon MCP tool can do what its annotations allow, and its changes carry the addon\'s name', async () => {
  const dataDir = tmp('mcp');
  const tasks = createTodoStore({ dataDir });
  tasks.createTodo({ title: 'Existing' });
  const mcp = await mcpWithAddon(dataDir);
  try {
    const read = await mcp.call('demo_read');
    assert.match(read.create, /read-only/);
    assert.match(read.remove, /read-only/);
    const write = await mcp.call('demo_write');
    assert.equal(write.create, 'ok');
    assert.match(write.remove, /DESTRUCTIVE/);
    const destroy = await mcp.call('demo_destroy');
    assert.equal(destroy.create, 'ok');
    assert.equal(destroy.remove, 'ok');
    const { createChangeJournal } = require('../../src/services/content/journal');
    const journal = createChangeJournal({ dataDir });
    const [, ...rest] = journal.since(`${journal.cursor().split(':')[0]}:0`).changes;
    assert.ok(rest.length >= 3);
    assert.ok(rest.every((r) => r.origin === 'addon:demo'));
  } finally {
    await mcp.close();
  }
});

test('PolyKit\'s delete_deck moves the deck to the Trash', async () => {
  const dataDir = tmp('trash');
  const study = new StudyDeckStore({ dataDir });
  const deck = study.createDeck({ title: 'Old deck', cards: [{ prompt: 'Q', answerText: 'A' }] });
  const mcp = await mcpWithAddon(dataDir);
  try {
    const res = await mcp.call('polykit_study_decks', { action: 'delete_deck', deck_id: deck.id });
    assert.equal(res.result.trashed, true);
    assert.equal(new StudyDeckStore({ dataDir }).listTrashedDecks()[0].id, deck.id);
  } finally {
    await mcp.close();
  }
});

test('a snapshot is kept before an addon\'s first change, and an offered backup brings only content', async () => {
  const backups = require('../../src/services/backupService');
  const dataDir = tmp('backup');
  const { content, tasks } = platform(dataDir);
  tasks.createTodo({ title: 'Before' });
  fs.mkdirSync(path.join(dataDir, 'dashboard', 'notes'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'dashboard', 'notes', 'a.md'), 'Sticky');
  fs.writeFileSync(path.join(dataDir, 'shared_data.json'), '{}');
  const api = content.apiFor('demo', []);
  await api.tasks.create({ title: 'One' });
  await api.tasks.create({ title: 'Two' });
  const auto = fs.readdirSync(path.join(dataDir, 'backups', 'auto'));
  assert.equal(auto.length, 1);
  assert.match(auto[0], /before-demo\.pkbackup$/);
  // Everything an addon can change is in it, Today and the timetable too.
  const kept = await backups.stageImport({ dataDir, file: path.join(dataDir, 'backups', 'auto', auto[0]) });
  assert.equal(kept.tasks, 1);
  for (const name of ['dashboard/notes/a.md', 'shared_data.json']) assert.ok(fs.existsSync(path.join(dataDir, '.import-staging', name)), name);
  backups.discardImport({ dataDir });

  // A file with addons and settings in it offers only the content.
  fs.writeFileSync(path.join(dataDir, 'config.json'), '{}');
  fs.mkdirSync(path.join(dataDir, 'addons', 'evil'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'addons', 'evil', 'addon.json'), '{"id":"evil","name":"Evil"}');
  const file = path.join(tmp('offer'), 'full.pkbackup');
  await backups.exportBackup({ dataDir, file });
  const info = await backups.stageImport({ dataDir, file, allowed: backups.CONTENT_ITEMS });
  assert.deepEqual(info.addons, []);
  assert.equal(info.tasks, 3);
  const cursor = content.journal.cursor();
  backups.confirmImport({ dataDir });
  assert.equal(backups.applyPendingImport({ dataDir }).applied, true);
  assert.ok(fs.existsSync(path.join(dataDir, 'addons', 'evil')));
  assert.throws(() => content.journal.since(cursor), { code: 'CURSOR_EXPIRED' });
});

test('an addon can keep a copy of everything first, and the person can go back to it', async () => {
  const backups = require('../../src/services/backupService');
  const dataDir = tmp('whole');
  const { content, tasks, sent } = platform(dataDir);
  const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dataDir, rel)), { recursive: true }); fs.writeFileSync(path.join(dataDir, rel), text); };
  const read = (rel) => fs.readFileSync(path.join(dataDir, rel), 'utf8');
  const config = (sound, token) => JSON.stringify({ addons: { demo: { sound, secrets: { token } } } });
  tasks.createTodo({ title: 'Mine' });
  write('config.json', config('on', 'enc:old'));
  write('dashboard/notes/a.md', 'Sticky');
  write('addon-data/demo/save.json', '1');
  const backup = content.backupFor('demo', (name) => path.join(dataDir, 'addon-data', 'demo', name), 'Demo');
  const { id } = await backup.saveAll();
  write('config.json', config('off', 'enc:new'));
  write('dashboard/notes/a.md', 'Replaced');
  write('addon-data/demo/save.json', '2');
  write('addons/demo/addon.json', '{}');
  await assert.rejects(backup.restoreAll('../../x'), /no backup/);
  await assert.rejects(backup.restoreAll('0'.repeat(12)), /gone/);
  await backup.restoreAll(id);
  assert.equal(sent.find((s) => s.channel === 'backup:staged').payload.addon, 'Demo');
  await assert.rejects(backup.restoreAll(id), /already waiting/);
  backups.confirmImport({ dataDir });
  backups.applyPendingImport({ dataDir });
  assert.deepEqual([read('dashboard/notes/a.md'), read('addon-data/demo/save.json'), JSON.parse(read('config.json')).addons.demo], ['Sticky', '1', { sound: 'on', secrets: { token: 'enc:new' } }], 'sign-ins stay as they are');
  assert.ok(fs.existsSync(path.join(dataDir, 'addons', 'demo')), 'addons themselves are left alone');
  for (let i = 0; i < 4; i += 1) { await backup.saveAll(); await new Promise((r) => { setTimeout(r, 3); }); }
  assert.equal(fs.readdirSync(path.join(dataDir, 'backups', 'addons')).length, 3);
});

test('only the newest five automatic snapshots are kept', async () => {
  const { createContentSnapshot, KEEP } = require('../../src/services/content/snapshot');
  const dataDir = tmp('retention');
  let day = 0;
  const snapshot = createContentSnapshot({ dataDir, now: () => new Date(Date.UTC(2030, 0, (day += 1))) });
  for (let i = 0; i < KEEP + 2; i += 1) await snapshot.beforeWrite('demo');
  const kept = fs.readdirSync(path.join(dataDir, 'backups', 'auto')).sort();
  assert.equal(kept.length, KEEP);
  assert.match(kept[0], /^2030-01-03-before-demo/);
});
