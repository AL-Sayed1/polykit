'use strict';
// Stage N8: over MCP, PolyNotebooks and decks are create-freely, read-and-edit-by-id. Nothing existing can be found.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m53-'));
process.env.POLYKIT_DATA_DIR = TMP;
process.on('exit', () => {
  try {
    fs.rmSync(TMP, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
});

const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { createPolykitMcpServer } = require('../../src/mcp/createServer');
const { NotebookStore } = require('../../src/services/notebookStore');
const { readActivity } = require('../../src/services/mcpActivity');

async function setup() {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'd-'));
  const store = new NotebookStore({ dataDir });
  const notebook = store.createNode({ kind: 'notebook', title: 'Networks' });
  const page = store.createNode({ parentId: notebook.id, title: 'Layers', markdown: 'TCP :: reliable transport' });
  const sibling = store.createNode({ parentId: notebook.id, title: 'Private sibling', markdown: 'secret words' });
  const changes = [];
  const server = createPolykitMcpServer({ client: {}, dataDir, turboMode: false, onNotebookChanged: (c) => changes.push(c) });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm53', version: '0.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name, args) => {
    const res = await client.callTool({ name, arguments: args });
    const text = res.content[0].text;
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: text };
    }
    return { isError: Boolean(res.isError), text, body };
  };
  const read = (id) => call('polykit_notes_read', { page_id: id });
  const write = (args) => call('polykit_notes_write', args);
  return { dataDir, store, notebook, page, sibling, changes, client, call, read, write };
}

test('there is no tool that lists, searches or deletes notes', async () => {
  const { client } = await setup();
  const { tools } = await client.listTools();
  const noteTools = tools.filter((t) => /note|journal|page/i.test(t.name)).map((t) => t.name).sort();
  assert.deepEqual(noteTools, ['polykit_notes_read', 'polykit_notes_write']);
  const write = tools.find((t) => t.name === 'polykit_notes_write');
  assert.deepEqual(write.inputSchema.properties.action.enum.sort(), ['append', 'create_notebook', 'create_page', 'edit_page', 'update_page']);
  assert.ok(!tools.find((t) => t.name === 'polykit_study_decks').inputSchema.properties.action.enum.includes('list'));
  assert.deepEqual(tools.find((t) => t.name === 'polykit_notes_read').inputSchema.required, ['page_id']);
});

test('reading returns that page only; other ids look the same as missing ones', async () => {
  const { store, page, sibling, notebook, read } = await setup();
  const got = await read(page.id);
  assert.equal(got.body.page.title, 'Layers');
  assert.equal(got.body.page.cards[0].kind, 'flashcard');
  assert.match(got.body.page.revision, /^[a-f0-9]{40}$/);
  assert.doesNotMatch(got.text, new RegExp(`${sibling.id}|Private sibling|secret words|${notebook.id}`));

  store.trashNode({ id: sibling.id });
  const trashed = await read(sibling.id);
  const unknown = await read('pg_0000000000000000');
  for (const res of [trashed, unknown, await read(notebook.id), await read('2026-01-05'), await read('../index.json')]) {
    assert.equal(res.isError, true);
    assert.equal(res.body.error, unknown.body.error);
  }
});

test('writes need the current revision and sync cards', async () => {
  const { dataDir, store, page, read, write, changes } = await setup();
  const { revision } = (await read(page.id)).body.page;
  const updated = await write({ action: 'update_page', page_id: page.id, markdown: 'UDP :: unreliable transport', expected_revision: revision });
  assert.equal(updated.body.success, true, updated.text);
  assert.equal(updated.body.cards.created, 1);
  assert.match(store.readPage({ id: page.id }).markdown, /^UDP :: unreliable transport \^b-/);
  assert.deepEqual(changes.at(-1), { kind: 'content', id: page.id });
  assert.equal((await read(page.id)).body.page.cards[0].inDeck, true);
  assert.equal(readActivity(dataDir).at(-1).ref, page.id);

  const stale = await write({ action: 'append', page_id: page.id, markdown: 'more', expected_revision: revision });
  assert.equal(stale.body.code, 'REVISION_CONFLICT');
  assert.equal(stale.body.current_revision, updated.body.page.revision);
  assert.doesNotMatch(store.readPage({ id: page.id }).markdown, /more/);

  const appended = await write({ action: 'append', page_id: page.id, markdown: 'more', expected_revision: stale.body.current_revision });
  assert.equal(appended.body.success, true);
  assert.match(store.readPage({ id: page.id }).markdown, /\n\nmore$/);

  const noRevision = await write({ action: 'update_page', page_id: page.id, markdown: 'x' });
  assert.match(noRevision.body.error, /expected_revision/);
});

test('a page named into a notebook only goes into a live one', async () => {
  const { store, notebook, page, write, changes } = await setup();
  const made = await write({ action: 'create_page', notebook_id: notebook.id, title: 'Ports', markdown: 'HTTPS :: 443' });
  assert.equal(made.body.success, true, made.text);
  assert.equal(store.readPage({ id: made.body.page.id }).parentId, notebook.id);
  assert.equal(made.body.page.revision, store.readPage({ id: made.body.page.id }).revision);
  assert.deepEqual(changes.at(-1), { kind: 'tree', id: made.body.page.id });

  assert.match((await write({ action: 'create_page', notebook_id: page.id, title: 'x' })).body.error, /Notebook not found/);
  assert.match((await write({ action: 'create_page', notebook_id: 'nb_0000000000000000', title: 'x' })).body.error, /Notebook not found/);
  assert.match((await write({ action: 'create_page', notebook_id: '', title: 'x' })).body.error, /Notebook not found/, 'a bad id never becomes an unfiled page');
  store.trashNode({ id: notebook.id });
  assert.match((await write({ action: 'create_page', notebook_id: notebook.id, title: 'x' })).body.error, /Notebook not found/);
});

test('notebooks, pages and decks can be created from nothing, and their ids work at once', async () => {
  const { dataDir, store, sibling, changes, call, read, write } = await setup();

  const book = (await write({ action: 'create_notebook', title: 'Databases', course_code: 'IT6012' })).body;
  assert.deepEqual(Object.keys(book.notebook).sort(), ['id', 'title']);
  assert.equal(store.context({ id: book.notebook.id }).node.courseCode, 'IT6012');
  assert.deepEqual(changes.at(-1), { kind: 'tree', id: book.notebook.id });
  assert.equal(readActivity(dataDir).at(-1).text, 'A new notebook "Databases" was added.');

  const inside = (await write({ action: 'create_page', notebook_id: book.notebook.id, title: 'Keys' })).body.page;
  assert.equal(inside.notebook_id, book.notebook.id);

  const loose = await write({ action: 'create_page', title: 'Scratch', markdown: 'PK :: primary key' });
  assert.equal(loose.body.page.notebook_id, null, loose.text);
  assert.equal(store.readPage({ id: loose.body.page.id }).parentId, null);
  assert.equal(loose.body.cards.created, 1);
  assert.doesNotMatch(loose.text, /deck_/, 'card sync must not hand out a deck id');
  const appended = await write({ action: 'append', page_id: loose.body.page.id, markdown: 'FK :: foreign key', expected_revision: loose.body.page.revision });
  assert.equal(appended.body.success, true, appended.text);
  assert.doesNotMatch(appended.text + (await read(loose.body.page.id)).text, new RegExp(`deck_|${sibling.id}`));

  const deck = (await call('polykit_study_decks', { action: 'create', title: 'Fresh', cards: [{ prompt: 'Q', answer_text: 'A' }] })).body.deck;
  assert.ok(deck.id && deck.title === 'Fresh');
  const added = await call('polykit_study_decks', { action: 'add_cards', deck_id: deck.id, cards: [{ prompt: 'Q2', answer_text: 'B' }] });
  assert.equal(added.body.success, true, added.text);
});

test('every deck action on an unknown id gives the same not found', async () => {
  const { call } = await setup();
  const card = { prompt: 'Q', answer_text: 'A' };
  const args = {
    get: {}, add_cards: { cards: [card] }, update_card: { card_id: 'c', card }, remove_cards: { card_ids: ['c'] },
    rename: { title: 'x' }, deduplicate: {}, delete_deck: {},
  };
  const errors = new Set();
  for (const [action, extra] of Object.entries(args)) {
    const res = await call('polykit_study_decks', { action, deck_id: 'deck_unknown', ...extra });
    assert.equal(res.isError, true, action);
    errors.add(res.body.error);
  }
  assert.equal(errors.size, 1, [...errors].join(' | '));
  assert.match([...errors][0], /^Deck not found\./);
  assert.doesNotMatch([...errors][0], /deck_unknown/);
});

test('the schema guide covers notes, cards and widgets', async () => {
  const { call } = await setup();
  for (const topic of ['polynotes', 'study_cards']) {
    assert.match((await call('polykit_schema_guide', { topic })).body.guide, /create freely, edit by id/, topic);
  }
  for (const [topic, expected] of [['polynotes', /\^b-xxxxxx/], ['study_cards', /correct_indices/], ['widgets', /pk\.fetch/]]) {
    const res = await call('polykit_schema_guide', { topic });
    assert.match(res.body.guide, expected, topic);
  }
});

test('an addon tool can call PolyKit\'s own tools (opts.polykit) and write its own data', async () => {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'addon-'));
  const mDir = path.join(dataDir, 'addons', 'notes-addon');
  fs.mkdirSync(mDir, { recursive: true });
  fs.writeFileSync(path.join(mDir, 'mcp.js'), `
    exports.register = ({ server, z, polykit, data, registerTool, annotations }) => {
      registerTool(server, {
        name: 'notes_addon_make',
        description: 'Makes a notebook and a page through PolyKit.',
        shape: { title: z.string() },
        annotations: annotations.WRITE_ANNOTATIONS,
        run: async ({ title }) => {
          const nb = await polykit.call('polykit_notes_write', { action: 'create_notebook', title });
          const pg = await polykit.call('polykit_notes_write', { action: 'create_page', notebook_id: nb.notebook.id, title: 'First', markdown: 'Hi' });
          data.writeJson('made.json', { page: pg.page.id });
          let refused = '';
          try { await polykit.call('polykit_notes_read', { page_id: 'pg_missing' }); } catch (err) { refused = err.message; }
          let unknown = '';
          try { await polykit.call('notes_addon_make', {}); } catch (err) { unknown = err.message; }
          let badArgs = '';
          try { await polykit.call('polykit_notes_write', { action: 'create_page', nope: 1 }); } catch (err) { badArgs = err.message; }
          const saved = data.readJson('made.json');
          data.deleteFile('made.json');
          return { page: pg.page.id, saved, refused, unknown, badArgs, tools: polykit.list(), left: data.readJson('made.json', 'gone') };
        },
      });
    };
  `);
  const server = createPolykitMcpServer({
    client: {},
    dataDir,
    turboMode: false,
    addonMcpModules: () => [{ id: 'notes-addon', name: 'Notes addon', file: path.join(mDir, 'mcp.js') }],
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm53-addon', version: '0.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const res = await client.callTool({ name: 'notes_addon_make', arguments: { title: 'From an addon' } });
  const body = JSON.parse(res.content[0].text);
  assert.ok(!res.isError, res.content[0].text);
  assert.match(body.page, /^pg_/);
  assert.deepEqual(body.saved, { page: body.page }, 'data.writeJson saved into the addon folder');
  assert.equal(body.left, 'gone', 'data.deleteFile removed it');
  assert.ok(body.refused.length > 0, "a core tool's error reaches the addon as a thrown Error");
  assert.match(body.unknown, /PolyKit has no tool "notes_addon_make"/, 'only PolyKit\'s own tools, not addon tools');
  assert.match(body.badArgs, /nope|Unknown parameter/i, 'arguments are checked like a client call');
  assert.ok(body.tools.includes('polykit_notes_write') && body.tools.includes('polykit_study_decks'));
  const store = new NotebookStore({ dataDir });
  assert.equal(store.readPage({ id: body.page }).markdown, 'Hi', 'the page really exists');
});
