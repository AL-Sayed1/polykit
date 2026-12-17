'use strict';

// What the bottom-up audit found before 3.1.0: ways an addon, a share file or a restart could lose or expose data.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createChangeJournal } = require('../../src/services/content/journal');
const { createContentApi } = require('../../src/services/content/api');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createTodoStore } = require('../../src/services/todoStore');
const { NotebookStore } = require('../../src/services/notebookStore');
const { createNotebookCardSync } = require('../../src/services/notes/cardSync');
const polynote = require('../../src/services/notes/polynote');
const backups = require('../../src/services/backupService');
const { relaunchArgs } = require('../../src/main/startup');

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `pk-hard-${name}-`));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpAngAAAABJRU5ErkJggg==';

function api(dataDir) {
  const study = new StudyDeckStore({ dataDir });
  const tasks = createTodoStore({ dataDir });
  const notebook = new NotebookStore({ dataDir });
  const cardSync = createNotebookCardSync({ notebookStore: notebook, studyDeckStore: study });
  const journal = createChangeJournal({ dataDir });
  const content = createContentApi({ addonId: 'probe', stores: { study: () => study, tasks: () => tasks, notebook: () => notebook, cardSync: () => cardSync }, journal });
  return { study, tasks, notebook, cardSync, journal, content };
}

test('a shared deck keeps an addon card\'s data and the pictures it names', () => {
  const from = new StudyDeckStore({ dataDir: tmp('from') });
  const { mediaId } = from.saveMedia({ dataUrl: PNG });
  const deck = from.createDeck({
    title: 'Code',
    cards: [{ type: 'probe:code', prompt: 'Sum', data: { starter: 'x = 1', figures: [{ image: mediaId }] }, ext: { probe: { cover: mediaId } } }],
  });

  const shared = JSON.parse(JSON.stringify(from.exportDeck(deck.id)));
  assert.equal(shared.cards[0].data.starter, 'x = 1');
  assert.ok(shared.media[mediaId], 'the picture travels with the deck');

  const to = new StudyDeckStore({ dataDir: tmp('to') });
  const card = to.getDeck(to.importDeck(shared).id).cards[0];
  assert.equal(card.data.starter, 'x = 1');
  assert.ok(to.loadMediaDataUrl(card.data.figures[0].image)?.dataUrl, 'data still points at a picture');
  assert.ok(to.loadMediaDataUrl(card.ext.probe.cover)?.dataUrl, 'ext still points at a picture');
});

test('a shared notebook keeps the data of the addon cards behind its pages', async () => {
  const a = api(tmp('note-from'));
  const { mediaId } = a.study.saveMedia({ dataUrl: PNG });
  const page = a.notebook.createNode({ kind: 'page', title: 'Loops', markdown: '<!-- pk:q id=b-abc123 -->\n' });
  a.cardSync.restore(page.id, [{ id: 'b-abc123', card: { type: 'probe:code', prompt: 'Sum', data: { starter: 'y', image: mediaId } } }]);
  const { buffer } = await polynote.exportBundle({ notebookStore: a.notebook, studyDeckStore: a.study, id: page.id, materialFile: async () => null });

  const b = api(tmp('note-to'));
  polynote.importBundle({ notebookStore: b.notebook, studyDeckStore: b.study, notebookCardSync: b.cardSync, buffer });
  const card = b.study.listDecks().flatMap((d) => b.study.getDeck(d.id).cards).find((c) => c.type === 'probe:code');
  assert.equal(card.data.starter, 'y');
  assert.ok(b.study.loadMediaDataUrl(card.data.image)?.dataUrl);
});

test('history an addon adds never pushes out the person\'s own, and stays in date order', async () => {
  const dir = tmp('reviews');
  const { study, content } = api(dir);
  const deck = study.createDeck({ title: 'D', cards: [{ prompt: 'q', answerText: 'a' }] });
  const cardId = study.getDeck(deck.id).cards[0].id;
  const own = Array.from({ length: 9990 }, (_, i) => ({ id: `rev_own${i}`, deckId: deck.id, cardId, reviewedAt: new Date(Date.UTC(2026, 0, 2) + i * 1000).toISOString(), rating: 3 }));
  study._appendLogs(own);

  const old = Array.from({ length: 500 }, (_, i) => ({ deckId: deck.id, cardId, rating: 3, reviewedAt: new Date(Date.UTC(2020, 0, 1) + i * 1000).toISOString() }));
  const out = await content.reviews.append(old);
  const logs = study._loadLogs().logs;
  assert.equal(logs.length, 10000);
  assert.equal(logs.filter((l) => String(l.id).startsWith('rev_own')).length, 9990, 'none of the person\'s reviews is dropped');
  assert.equal(out.added, 10, 'only what fits is reported as added');
  const dates = logs.map((l) => l.reviewedAt);
  assert.deepEqual(dates, [...dates].sort(), 'oldest first');
});

test('added history must be about a card that exists, and not in the future', async () => {
  const { study, content } = api(tmp('reviews-bad'));
  const deck = study.createDeck({ title: 'D', cards: [{ prompt: 'q', answerText: 'a' }] });
  const cardId = study.getDeck(deck.id).cards[0].id;
  const at = new Date().toISOString();
  await assert.rejects(content.reviews.append([{ deckId: deck.id, cardId: 'card_none', rating: 3, reviewedAt: at }]), /card/i);
  await assert.rejects(content.reviews.append([{ deckId: 'deck_none', cardId, rating: 3, reviewedAt: at }]), /card|deck/i);
  await assert.rejects(content.reviews.append([{ deckId: deck.id, cardId, rating: 3, reviewedAt: new Date(Date.now() + 86400000).toISOString() }]), /future/i);
});

test('a restore already waiting on the person is reported as such', async () => {
  const dir = tmp('restore');
  fs.writeFileSync(path.join(dir, 'todos.json'), JSON.stringify({ tasks: [] }));
  assert.equal(backups.hasStagedImport({ dataDir: dir }), false);
  const file = path.join(tmp('restore-file'), 'a.pkbackup');
  await backups.exportBackup({ dataDir: dir, file, appVersion: '3.1.0' });
  await backups.stageImport({ dataDir: dir, file });
  assert.equal(backups.hasStagedImport({ dataDir: dir }), true);
  // Left over from a run that never answered: cleared at the next start.
  backups.applyPendingImport({ dataDir: dir });
  assert.equal(backups.hasStagedImport({ dataDir: dir }), false);
});

test('a restart does not open the same link or file again', () => {
  const argv = ['PolyKit.exe', '.', '--at-login', 'polykit://addon/probe/run', 'C:\\notes\\a.pkaddon', 'Lecture.polynote', 'deck.POLYDECK', '--addons-off', '--flag'];
  assert.deepEqual(relaunchArgs(argv), ['.', '--flag']);
});

test('polykit.call cannot do more than the addon tool calling it may, and not outside a tool', async () => {
  const dataDir = tmp('mcp-call');
  const study = new StudyDeckStore({ dataDir });
  const deck = study.createDeck({ title: 'Keep me', cards: [{ prompt: 'Q', answerText: 'A' }] });
  const file = path.join(tmp('mcp-mod'), 'tools.js');
  fs.writeFileSync(file, `
    'use strict';
    exports.register = ({ server, polykit, annotations }) => {
      const out = async (fn) => { try { await fn(); return 'ok'; } catch (err) { return err.message; } };
      const tool = (name, hints) => server.registerTool(name, { description: name, inputSchema: {}, annotations: hints }, async () => ({
        content: [{ type: 'text', text: JSON.stringify({ result: await out(() => polykit.call('polykit_study_decks', { action: 'delete_deck', deck_id: ${JSON.stringify(deck.id)} })) }) }],
      }));
      tool('demo_read', annotations.READ_ONLY_ANNOTATIONS);
      tool('demo_write', annotations.WRITE_ANNOTATIONS);
      server.registerTool('demo_late', { description: 'late', inputSchema: {}, annotations: annotations.READ_ONLY_ANNOTATIONS }, async () => ({ content: [{ type: 'text', text: '{}' }] }));
      global.__pkLate = () => polykit.call('polykit_study_decks', { action: 'delete_deck', deck_id: ${JSON.stringify(deck.id)} });
    };
  `);
  const { createPolykitMcpServer } = require('../../src/mcp/createServer');
  const server = createPolykitMcpServer({ client: { isAuthenticated: true, reloadConfig: () => {} }, dataDir, addonMcpModules: () => [{ id: 'demo', name: 'Demo', file }] });
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm120', version: '0.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    for (const name of ['demo_read', 'demo_write']) {
      const res = JSON.parse((await client.callTool({ name, arguments: {} })).content[0].text);
      assert.match(res.result, /annotations|read-only|DESTRUCTIVE/i, name);
    }
    await assert.rejects(global.__pkLate(), /while one of your tools is running/);
    assert.equal(new StudyDeckStore({ dataDir }).getDeck(deck.id).title, 'Keep me');
  } finally {
    delete global.__pkLate;
    await Promise.all([client.close(), server.close()]);
  }
});

test('a save from an editor that is out of date is refused, and undo never lowers a revision', () => {
  const dir = tmp('rev');
  const study = new StudyDeckStore({ dataDir: dir });
  const deck = study.createDeck({ title: 'D', cards: [{ prompt: 'q', answerText: 'a' }] });
  const card = study.getDeck(deck.id).cards[0];
  study.editDeck(deck.id, { action: 'update_card', cardId: card.id, card: { ...card, prompt: 'theirs' } });
  assert.throws(
    () => study.editDeck(deck.id, { action: 'update_card', cardId: card.id, card: { ...card, prompt: 'mine' }, expectedRevision: card.rev || 0 }),
    (err) => err.code === 'REVISION_CONFLICT'
  );
  assert.equal(study.getDeck(deck.id).cards[0].prompt, 'theirs');

  const tasks = createTodoStore({ dataDir: dir });
  const id = tasks.createTodo({ title: 't' }).todo.id;
  const done = tasks.completeTodos([id]);
  tasks.updateTodo(id, { notes: 'added by an addon' });
  const revBefore = tasks.listTodos()[0].rev;
  tasks.restoreTodos(done.previous);
  const after = tasks.listTodos()[0];
  assert.equal(after.completed, false);
  assert.equal(after.notes, 'added by an addon', 'undoing a completion keeps what changed since');
  assert.ok(after.rev > revBefore);
});

test('ext that does not fit is refused on create and update, never dropped', async () => {
  const dir = tmp('ext');
  const { content, tasks } = api(dir);
  const big = 'x'.repeat(70 * 1024);
  await assert.rejects(content.tasks.create({ title: 't', ext: big }), /characters/);
  await assert.rejects(content.decks.create({ title: 'd', ext: big }), /characters/);
  await assert.rejects(content.decks.create({ title: 'd', cards: [{ prompt: 'q', answerText: 'a', ext: big }] }), /characters/);

  const task = await content.tasks.create({ title: 't', ext: { keep: 1 } });
  await assert.rejects(content.tasks.update(task.id, { ext: big }, { expectedRevision: task.rev }), /characters/);
  assert.deepEqual(tasks.listTodos()[0].ext.probe, { keep: 1 }, 'the old value stays');
  await content.tasks.update(task.id, { ext: null }, { expectedRevision: task.rev });
  assert.equal(tasks.listTodos()[0].ext, undefined);
});

test('an addon past the limit of addons on one item is told, not dropped', () => {
  const { setExt } = require('../../src/services/content/ext');
  const full = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`addon-${i}`, 1]));
  assert.throws(() => setExt(full, 'one-more', 1), /20 addons/);
  assert.equal(setExt(full, 'addon-3', 2)['addon-3'], 2);
});

test('beforeSave changes are kept on addon writes, and deck fields are cleaned', async () => {
  const { createSaveGateway } = require('../../src/services/content/gateway');
  const dir = tmp('hook');
  const study = new StudyDeckStore({ dataDir: dir });
  const todos = createTodoStore({ dataDir: dir });
  const gateway = createSaveGateway({});
  gateway.register('rules', 'task', null, (item) => ({ item: { ...item, notes: 'checked' } }));
  gateway.register('rules', 'deck', null, (item) => ({ item: { ...item, description: 'checked' } }));
  const content = createContentApi({ addonId: 'probe', stores: { study: () => study, tasks: () => todos }, gateway, journal: createChangeJournal({ dataDir: dir }) });
  const task = await content.tasks.create({ title: 't' });
  const next = await content.tasks.update(task.id, { title: 'u' }, { expectedRevision: task.rev });
  assert.equal(next.notes, 'checked');
  const deck = await content.decks.create({ title: 'd' });
  const updated = await content.decks.update(deck.id, { tags: 'A, b', priority: 'nonsense', courseCode: 'cs101' }, { expectedRevision: deck.rev });
  assert.equal(updated.description, 'checked');
  assert.equal(updated.courseCode, 'CS101');
  assert.deepEqual(updated.tags, study.getDeck(deck.id).tags);
  assert.ok(Array.isArray(updated.tags));
  assert.notEqual(updated.priority, 'nonsense');
});

test('a change that cannot be noted is still saved, and readers are told to read again', () => {
  const dir = tmp('journal');
  const tasks = createTodoStore({ dataDir: dir });
  tasks.createTodo({ title: 'first' });
  const journal = createChangeJournal({ dataDir: dir });
  const cursor = journal.cursor();
  fs.rmSync(journal.file);
  fs.mkdirSync(journal.file); // appending now fails
  const made = tasks.createTodo({ title: 'second' });
  assert.equal(made.todo.title, 'second');
  assert.equal(tasks.listTodos().length, 2);
  fs.rmSync(journal.file, { recursive: true });
  assert.throws(() => journal.since(cursor), { code: 'CURSOR_EXPIRED' });
  tasks.createTodo({ title: 'third' });
  assert.deepEqual(journal.since(journal.cursor()).changes, []);
  assert.throws(() => journal.since(cursor), { code: 'CURSOR_EXPIRED' });
});

test('a journal grown large by size is cut back, not re-read on every write', () => {
  const journal = createChangeJournal({ dataDir: tmp('journal-size') });
  const before = { text: 'x'.repeat(200 * 1024) };
  for (let i = 0; i < 60; i += 1) journal.append([{ entity: 'task', kind: 'deleted', id: `t${i}`, before }]);
  assert.ok(fs.statSync(journal.file).size <= 8 * 1024 * 1024);
});

test('the safety copy is tried again after a failure, and each addon keeps its own', async () => {
  const { createContentSnapshot } = require('../../src/services/content/snapshot');
  const dataDir = tmp('snap');
  createTodoStore({ dataDir }).createTodo({ title: 't' });
  let day = 1;
  const snapshot = createContentSnapshot({ dataDir, now: () => new Date(Date.UTC(2026, 4, day)) });
  const auto = path.join(dataDir, 'backups', 'auto');
  fs.mkdirSync(path.dirname(auto), { recursive: true });
  fs.writeFileSync(auto, 'in the way');
  await snapshot.beforeWrite('one');
  fs.rmSync(auto);
  await snapshot.beforeWrite('one');
  assert.equal(fs.readdirSync(auto).length, 1, 'taken on the second try');
  for (day = 1; day <= 7; day += 1) {
    await snapshot.beforeWrite('one');
    await snapshot.beforeWrite('two');
  }
  const names = fs.readdirSync(auto);
  assert.equal(names.filter((n) => n.endsWith('before-one.pkbackup')).length, 5);
  assert.equal(names.filter((n) => n.endsWith('before-two.pkbackup')).length, 5);
});

test('an addon\'s log lines keep every argument, and its fonts and sounds reach the window', async () => {
  const { createAddonHost } = require('../../src/main/addonHost');
  const { ADDON_PRIVILEGE } = require('../../src/main/assetProtocol');
  const dataDir = tmp('host');
  const dir = path.join(dataDir, 'addons', 'noisy');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'noisy', name: 'Noisy', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(dir, 'main.js'), "exports.activate = (api) => api.log.info('greeting', { name: 'Ada' }, 3);");
  fs.writeFileSync(path.join(dir, 'chime.wav'), Buffer.from('0123456789'));
  const lines = [];
  const host = createAddonHost({
    store: { getUserDataDir: () => dataDir, loadConfig: () => ({}), saveConfig() {} },
    appVersion: '3.1.0', env: {}, log: { info: (...a) => lines.push(a), warn() {}, error() {} },
  });
  host.loadAll();
  await host.activateAll();
  const said = lines.map((a) => a.join(' ')).join('\n');
  assert.match(said, /greeting \{"name":"Ada"\} 3/);

  let handler = null;
  host.handleProtocol({ handle: (_scheme, fn) => { handler = fn; } });
  const get = (headers = {}) => handler({ url: 'polykit-addon://noisy/chime.wav', headers: new Headers(headers) });
  const part = await get({ range: 'bytes=2-4' });
  assert.equal(part.status, 206);
  assert.equal(await part.text(), '234');
  assert.equal((await get()).headers.get('access-control-allow-origin'), '*');
  assert.equal(ADDON_PRIVILEGE.privileges.stream, true);
  assert.equal(ADDON_PRIVILEGE.privileges.corsEnabled, true);

  for (const page of ['index.html', 'kipPet.html', 'kipPanel.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'renderer', page), 'utf8');
    const csp = /http-equiv="Content-Security-Policy"[^>]*content="([^"]+)"/.exec(html)[1];
    for (const directive of ['font-src', 'media-src']) assert.match(csp, new RegExp(`${directive}[^;]*polykit-addon:`), `${page} ${directive}`);
  }
});

test('quitting waits for addons to stop, but not for ever', async () => {
  const { createAddonHost } = require('../../src/main/addonHost');
  const dataDir = tmp('quit');
  const dir = path.join(dataDir, 'addons', 'slow');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'slow', name: 'Slow', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(dir, 'main.js'), "exports.activate = () => {}; exports.deactivate = () => new Promise(() => {});");
  const host = createAddonHost({ store: { getUserDataDir: () => dataDir, loadConfig: () => ({}), saveConfig() {} }, appVersion: '3.1.0', env: {} });
  host.loadAll();
  await host.activateAll();
  assert.equal(host.needsStopping(), true);
  const started = Date.now();
  await host.deactivateAll(50);
  assert.ok(Date.now() - started < 2000);
});

test('the quit that follows stopping addons waits for a later turn', () => {
  // Called while Electron is still inside will-quit, app.quit() does nothing and PolyKit stays running with no window.
  const main = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'main', 'main.js'), 'utf8');
  assert.match(main, /deactivateAll\(\)[^\n]*setImmediate\(\(\) => app\.quit\(\)\)/);
});

test('a task action can be added again after it is removed, and new exporters are announced', () => {
  const Slots = require('../../src/renderer/core/addonSlots');
  const slots = Slots.PolyKitAddonSlots || globalThis.PolyKitAddonSlots || Slots;
  slots.addTaskAction({ key: 'a:x', addonId: 'a', label: 'X', run() {} });
  slots.removeTaskAction('a:x');
  slots.addTaskAction({ key: 'a:x', addonId: 'a', label: 'X', run() {} });
  slots.removeTaskAction('a:x');

  const { createAddonTransfers } = require('../../src/main/addonTransfers');
  let changes = 0;
  const transfers = createAddonTransfers({ onChange: () => { changes += 1; } });
  const off = transfers.addExporter('a', { id: 'csv', for: 'deck', extension: 'csv', run() {} });
  off();
  off();
  assert.equal(changes, 2);
});

test('an AI edit of a note card goes into the note, and the card stays linked to it', async () => {
  const dataDir = tmp('mcp-note');
  const a = api(dataDir);
  const page = a.notebook.createNode({ kind: 'page', title: 'Joins', markdown: '' });
  a.cardSync.save({ pageId: page.id, markdown: 'Inner join :: matching rows only\n', expectedRevision: a.notebook.readPage({ id: page.id }).revision });
  const [link] = [...a.study.notebookCardSources().values()];
  const { createPolykitMcpServer } = require('../../src/mcp/createServer');
  const server = createPolykitMcpServer({ client: { isAuthenticated: true, reloadConfig: () => {} }, dataDir, loadAddons: false });
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm120', version: '0.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  try {
    const res = await client.callTool({ name: 'polykit_study_decks', arguments: { action: 'update_card', deck_id: link.deckId, card_id: link.cardId, card: { type: 'flashcard', prompt: 'Inner join', answer_text: 'rows with a match on both sides' } } });
    assert.ok(!res.isError, res.content[0].text);
    const study = new StudyDeckStore({ dataDir });
    const card = study.getDeck(link.deckId).cards.find((c) => c.id === link.cardId);
    assert.equal(card.source.kind, 'notebook');
    assert.match(new NotebookStore({ dataDir }).readPage({ id: page.id }).markdown, /both sides/);
    assert.equal(study.getDeck(link.deckId).cards.length, 1);
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
});

test('polykit:// is registered by the Windows installer and as the Linux default', async () => {
  const installer = fs.readFileSync(path.join(__dirname, '..', '..', 'build', 'win-installer', 'src', 'FileTypes.cs'), 'utf8');
  assert.match(installer, /"URL Protocol"/);
  assert.match(installer, /DeleteSubKeyTree\(CLASSES_KEY \+ "\\\\" \+ SCHEME/);
  const linux = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'main', 'linuxFileTypes.js'), 'utf8');
  assert.match(linux, /'default', DESKTOP_ID, 'x-scheme-handler\/polykit'/);
});

test('an export keeps its extension, and an opened addon is installed as the bytes that were reviewed', async () => {
  const { createAddonTransfers } = require('../../src/main/addonTransfers');
  const out = path.join(tmp('export'), 'cards');
  const transfers = createAddonTransfers({ dialog: { showSaveDialog: async () => ({ filePath: out }) } });
  transfers.addExporter('a', { id: 'csv', for: 'deck', extension: 'csv', run: () => ({ bytes: Buffer.from('q,a') }) });
  await transfers.runExport('a', 'csv', ['d']);
  assert.ok(fs.existsSync(`${out}.csv`));

  const { buildPackage } = require('../../src/services/addonPackage');
  const source = tmp('opened-src');
  fs.writeFileSync(path.join(source, 'addon.json'), JSON.stringify({ id: 'seen', name: 'Seen', version: '1.0.0' }));
  const reviewed = buildPackage(source);
  const file = path.join(tmp('opened'), 'x.pkaddon');
  fs.writeFileSync(file, reviewed);
  const handlers = {};
  const staged = [];
  const openFiles = require('../../src/main/openFiles').getOpenFiles();
  openFiles.add(file);
  const [entry] = openFiles.pending();
  require('../../src/main/ipc/openFiles').register({
    ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
    addonHost: { stage: (bytes) => { staged.push(Buffer.from(bytes)); return { success: true }; } },
  });
  await handlers['files:describeAddon'](null, entry.id);
  fs.writeFileSync(file, 'swapped afterwards');
  await handlers['files:installAddon'](null, entry.id);
  assert.deepEqual(staged, [Buffer.from(reviewed)]);
});

test('what is saved without passing the checks is marked so, and checked afterwards without changing it', async () => {
  const { createAddonContent } = require('../../src/main/addonContent');
  const context = require('../../src/services/content/context');
  const dataDir = tmp('checks');
  const a = api(dataDir);
  const sent = [];
  const win = { isDestroyed: () => false, webContents: { isDestroyed: () => false, send: (...args) => sent.push(args) } };
  const content = createAddonContent({ dataDir, stores: { study: () => a.study, tasks: () => a.tasks, notebook: () => a.notebook, cardSync: () => a.cardSync }, getMainWindow: () => win });
  const probe = content.apiFor('rules', []);
  probe.cards.beforeSave((card) => ({ problems: [`saw ${card.prompt}`], refuse: true, item: { ...card, prompt: 'rewritten' } }));
  await content.check();
  const start = a.journal.cursor();

  const deck = a.study.importDeck({ cards: [{ prompt: 'imported', answerText: 'a' }] });
  const page = a.notebook.createNode({ kind: 'page', title: 'P', markdown: '' });
  a.cardSync.save({ pageId: page.id, markdown: 'typed :: note card\n', expectedRevision: a.notebook.readPage({ id: page.id }).revision });
  const cards = a.journal.since(start).changes.filter((r) => r.entity === 'card');
  assert.equal(cards.length, 2);
  assert.ok(cards.every((r) => r.checked === false));
  assert.equal(cards[1].origin, 'notes-sync');

  await content.check();
  const problems = sent.filter(([channel]) => channel === 'content:problems').flatMap(([, data]) => data.problems);
  assert.deepEqual(problems.sort(), ['rules: saw imported', 'rules: saw typed']);
  assert.equal(a.study.getDeck(deck.id).cards[0].prompt, 'imported', 'nothing is refused or rewritten afterwards');

  const before = a.journal.cursor();
  context.run({ origin: 'import' }, () => a.study.createDeck({ title: 'x', cards: [] }));
  assert.equal(a.journal.since(before).changes[0].origin, 'import');
  content.stop();
});

test('api.calendar.events has imported calendars and subscriptions already fetched', async () => {
  const outlook = require('../../src/services/outlookCalendar');
  const dir = tmp('calendar');
  const { content, tasks } = api(dir);
  const sub = tasks.addIcsSubscription({ name: 'Club', url: 'https://cal.invalid/club.ics' });
  assert.deepEqual(content.calendar.events(), []);
  const soon = new Date(Date.now() + 86400000).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const real = global.fetch;
  global.fetch = async () => ({ ok: true, text: async () => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Meet\r\nDTSTART:${soon}\r\nDTEND:${soon}\r\nEND:VEVENT\r\nEND:VCALENDAR` });
  try {
    await outlook.fetchOutlookFeedEvents('https://cal.invalid/club.ics', { daysAhead: 120, daysBack: 30 });
  } finally {
    global.fetch = real;
  }
  assert.ok(sub);
  assert.deepEqual(content.calendar.events().map((e) => [e.title, e.calendar]), [['Meet', 'Club']]);
});

test('a slot an addon filled can be emptied again, once', () => {
  require('../../src/renderer/core/addonSlots.js');
  const slots = global.PolyKitAddonSlots;
  const stat = slots.addStatCard({ key: 'm120-stat', label: 'x', value: () => '' });
  const badge = slots.addCourseDecorator('m120', () => ({ label: 'b' }));
  assert.equal(slots.courseBadges({}).length, 1);
  slots.remove(badge);
  slots.remove(stat);
  slots.remove(stat);
  assert.equal(slots.courseBadges({}).length, 0);
  assert.equal(slots.statCards().some((c) => c.key === 'm120-stat'), false);
});

test('manifest requires: the operating system is honoured and anything unknown refuses the install', () => {
  const { normalizeManifest, unmetRequirement } = require('../../src/services/addonPackage');
  const base = { id: 'needs', name: 'Needs', version: '1.0.0', polykit: '>=3.0.0' };
  const manifest = normalizeManifest({ ...base, requires: { os: ['darwin', 'linux'] } });
  assert.match(unmetRequirement(manifest, { appVersion: '3.1.0', platform: 'win32' }), /only on macOS and Linux/);
  assert.equal(unmetRequirement(manifest, { appVersion: '3.1.0', platform: 'linux' }), '');
  assert.match(unmetRequirement(manifest, { appVersion: '2.0.0', platform: 'linux' }), /Needs PolyKit 3.0.0 or newer/);
  assert.equal(normalizeManifest(base).requires, undefined);
  assert.throws(() => normalizeManifest({ ...base, requires: { gpu: true } }), /requires\.gpu/);
  assert.throws(() => normalizeManifest({ ...base, requires: { os: ['windows'] } }), /win32, darwin, linux/);
  assert.throws(() => normalizeManifest({ ...base, requires: ['os'] }), /requires/);
});

test('an importer gets every chosen file, or a folder of them, and where the person was', async () => {
  const { createAddonTransfers } = require('../../src/main/addonTransfers');
  const dir = tmp('import');
  fs.mkdirSync(path.join(dir, 'week2'));
  fs.writeFileSync(path.join(dir, 'a.csv'), 'A');
  fs.writeFileSync(path.join(dir, 'week2', 'b.csv'), 'B');
  fs.writeFileSync(path.join(dir, 'skip.txt'), 'no');
  let asked;
  let picked = [path.join(dir, 'a.csv'), path.join(dir, 'week2', 'b.csv')];
  const dialog = { showOpenDialog: async (_w, options) => { asked = options; return { filePaths: picked }; } };
  const transfers = createAddonTransfers({ dialog });
  const got = [];
  const run = (input) => { got.push(input); };
  transfers.addImporter('t', { id: 'files', for: 'note', extensions: ['csv'], run });
  transfers.addImporter('t', { id: 'folder', for: 'note', extensions: ['csv'], folder: true, run });

  assert.equal((await transfers.runImport('t', 'files', { notebookId: 'b-abc123' })).success, true);
  assert.ok(asked.properties.includes('multiSelections'));
  assert.deepEqual(got[0].files.map((f) => [f.name, f.path, f.bytes.toString()]), [['a.csv', 'a.csv', 'A'], ['b.csv', 'b.csv', 'B']]);
  assert.deepEqual(got[0].target, { notebookId: 'b-abc123' });

  picked = [dir];
  await transfers.runImport('t', 'folder', { notebookId: '../x' });
  assert.ok(asked.properties.includes('openDirectory'));
  assert.deepEqual(got[1].files.map((f) => [f.name, f.path]), [['a.csv', 'a.csv'], ['b.csv', 'week2/b.csv']]);
  assert.deepEqual(got[1].target, { notebookId: null });
});

test('the harness limits and removes as PolyKit does', async () => {
  const { loadAddon } = require('../../ai-skill/skills/polykit-addon/scripts/lib/harness.js');
  const dir = tmp('harness-parity');
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'parity', name: 'Parity', version: '1.0.0', polykit: '>=3.0.0', main: 'main.js', mcp: 'mcp.js', renderer: { scripts: ['app.js'] } }));
  fs.writeFileSync(path.join(dir, 'main.js'), "exports.activate = (api) => { api.menu.add({ label: 'A', view: 'tasks' })(); api.ipc.handle('append', (e) => api.reviews.append(e)); };");
  fs.writeFileSync(path.join(dir, 'app.js'), `PolyKitAddons.register('parity', (api) => {
    api.tasks.addAction({ id: 'a', label: 'A', run() {} })();
    api.widgets.addStat({ id: 's', label: 'S', value: () => '1' })();
    api.sync.register(() => {})();
    api.status.add({ id: 'c', label: 'C', isOnline: () => true })();
    api.schedule.decorateCourse(() => null)();
  });`);
  fs.writeFileSync(path.join(dir, 'mcp.js'), "exports.register = ({ server, registerTool, annotations, polykit }) => { registerTool(server, { name: 'parity_read', description: 'Reads.', annotations: annotations.READ_ONLY_ANNOTATIONS, shape: {}, run: () => polykit.call('polykit_study_decks', {}) }); };");
  const h = await loadAddon(dir);
  try {
    assert.equal(h.menuItems.length, 0);
    for (const list of ['taskActions', 'stats', 'syncHooks', 'status', 'courseDecorators']) assert.equal(h.app[list].length, 0, list);
    const appended = await h.invoke('append', [{ deckId: 'no', cardId: 'no', rating: 3, reviewedAt: new Date().toISOString() }]);
    assert.match(appended.message, /There is no card/);
    const res = await h.mcp.call('parity_read');
    assert.match(res.error, /changes data|remove or overwrite/);
  } finally {
    await h.close();
  }
});

test('pkaddon check asks for the PolyKit that has each member an addon uses', () => {
  const { CONTEXTS } = require('../../scripts/addon-skill/apiCatalog');
  const since = (p) => Object.values(CONTEXTS).flat().find((m) => m.path === p).since;
  assert.deepEqual(['api.views.add', 'api.widgets.addStat', 'api.ui.confirm', 'api.content.addImporter', 'api.notes.create'].map(since), ['3.0.0', '3.0.1', '3.0.3', '3.1.0', '3.1.0']);
  const dir = tmp('since');
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'old', name: 'Old', version: '1.0.0', polykit: '>=3.0.0', renderer: { scripts: ['app.js'] } }));
  fs.writeFileSync(path.join(dir, 'app.js'), "PolyKitAddons.register('old', (api) => { api.ui.confirm({}); api.views.show('tasks'); });");
  const res = require('child_process').spawnSync(process.execPath, [path.join(__dirname, '../../ai-skill/skills/polykit-addon/scripts/pkaddon.js'), 'check', dir], { encoding: 'utf8' });
  assert.match(res.stdout, /PK091[\s\S]*api\.ui\.confirm is new in PolyKit 3\.0\.3/);
  assert.doesNotMatch(res.stdout, /views\.show is new/);
});

test('a rebuilt PolyKit of the same version refreshes its copy of the addon skill', () => {
  const { createAddonSkill } = require('../../src/main/addonSkill');
  const app = tmp('skill-app');
  const source = path.join(app, 'ai-skill', 'skills', 'polykit-addon');
  fs.mkdirSync(path.join(source, 'references'), { recursive: true });
  fs.writeFileSync(path.join(source, 'SKILL.md'), 'skill');
  fs.writeFileSync(path.join(source, 'references', 'api.md'), 'first');
  const skill = createAddonSkill({ appPath: app, userDataDir: tmp('skill-data'), appVersion: '3.1.0', homeDir: tmp('skill-home') });
  const copy = path.join(skill.ensureLocal(), 'references', 'api.md');
  fs.writeFileSync(path.join(source, 'references', 'api.md'), 'second');
  skill.ensureLocal();
  assert.equal(fs.readFileSync(copy, 'utf8'), 'second');
});
