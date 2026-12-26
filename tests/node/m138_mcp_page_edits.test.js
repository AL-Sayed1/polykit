'use strict';

// An AI app changes parts of a page in place (polykit_notes_write edit_page), as a coding agent edits a file.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { createPolykitMcpServer } = require('../../src/mcp/createServer');
const { NotebookStore } = require('../../src/services/notebookStore');
const blocks = require('../../src/shared/notebookBlocks');
const { applyEdits } = require('../../src/services/notes/textEdits');

const BODY = '# Transport\n\nIntro line.\n\nTCP :: reliable transport\nUDP :: fast transport\n\n## Ports\n\n- one\n- two\n- one';

async function setup(t, markdown = BODY) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m138-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const server = createPolykitMcpServer({ client: {}, dataDir, turboMode: false });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm138', version: '0.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name, args) => JSON.parse((await client.callTool({ name, arguments: args })).content[0].text);
  const { page } = await call('polykit_notes_write', { action: 'create_page', title: 'Layers', markdown });
  const store = new NotebookStore({ dataDir });
  return {
    page,
    store,
    body: () => store.readPage({ id: page.id }).markdown,
    read: (args = {}) => call('polykit_notes_read', { page_id: page.id, ...args }),
    edit: (edits, more = {}) => call('polykit_notes_write', { action: 'edit_page', page_id: page.id, edits, ...more }),
  };
}
const idOf = (markdown, front) => blocks.parse(markdown).blocks.find((b) => b.front === front)?.id;

test('replaces, inserts and removes parts and leaves the rest as it was', async (t) => {
  const { page, store, body, edit } = await setup(t);
  const before = body();
  const res = await edit([
    { old_text: 'Intro line.', new_text: 'A better intro.' },
    { old_text: '## Ports\n', new_text: '## Ports\n\nHTTPS uses 443.\n' },
    { old_text: '- two', new_text: '' },
  ]);
  assert.equal(res.success, true, JSON.stringify(res));
  assert.equal(body(), before.replace('Intro line.', 'A better intro.').replace('## Ports\n', '## Ports\n\nHTTPS uses 443.\n').replace('- two\n', ''));
  assert.match(res.changed.markdown, /A better intro\.[\s\S]*443/);
  assert.equal(res.page.revision.length, 40);
  assert.equal(store._versions(page.id)[0].reason, 'ai', 'the text before the edit is in the page history');
});

test('all edits apply or none, and an error says what to do', async (t) => {
  const { body, edit } = await setup(t);
  const before = body();
  const twice = await edit([{ old_text: 'Intro line.', new_text: 'x' }, { old_text: '- one', new_text: '- 1' }]);
  assert.match(twice.error, /^Edit 2 of 2: old_text is on the page 2 times \(line 10, 12\)\..*replace_all.*Nothing was written/);
  assert.match((await edit([{ old_text: 'intro  LINE.', new_text: 'x' }])).error, /not on the page.*Line 3 is close: "Intro line\."/);
  assert.match((await edit([{ old_text: 'Intro', new_text: 'Intro' }])).error, /the same/);
  assert.equal(body(), before);
  assert.equal((await edit([{ old_text: '- one', new_text: '- 1', replace_all: true }])).success, true);
  assert.equal(body().match(/- 1/g).length, 2);
});

test('cards keep their review history when the anchor is left out', async (t) => {
  const { body, edit } = await setup(t);
  const [tcp, udp] = ['TCP', 'UDP'].map((f) => idOf(body(), f));
  assert.ok(tcp && udp);
  // Two card lines as the AI wrote them, without anchors, with a new card between and one reworded.
  const res = await edit([{ old_text: 'TCP :: reliable transport\nUDP :: fast transport', new_text: 'TCP :: reliable, ordered transport\nQUIC :: runs over UDP\nUDP :: fast transport' }]);
  assert.equal(res.success, true, JSON.stringify(res));
  assert.deepEqual([idOf(body(), 'TCP'), idOf(body(), 'UDP')], [tcp, udp]);
  assert.equal(res.cards.created, 1);
  assert.equal(res.cards.archived || 0, 0);
  // Adding a line after a card must not hand that card's anchor to the new line.
  await edit([{ old_text: 'UDP :: fast transport', new_text: 'UDP :: fast transport\nSCTP :: message streams' }]);
  assert.equal(idOf(body(), 'UDP'), udp);
  assert.notEqual(idOf(body(), 'SCTP'), udp);
  assert.equal(applyEdits('A :: first thing ^b-aaaaaa', [{ old_text: 'A :: first thing', new_text: 'Mitochondria :: powerhouse' }]), 'Mitochondria :: powerhouse', 'another card starts fresh');
});

test('typing elsewhere does not block an edit, and expected_revision still can', async (t) => {
  const { page, store, body, edit } = await setup(t);
  store.writePage({ id: page.id, markdown: `${body()}\n\nTyped by the person.`, expectedRevision: store.readPage({ id: page.id }).revision });
  const stale = await edit([{ old_text: 'Intro line.', new_text: 'x' }], { expected_revision: page.revision });
  assert.equal(stale.code, 'REVISION_CONFLICT');
  assert.equal((await edit([{ old_text: 'Intro line.', new_text: 'New intro.' }])).success, true);
  assert.match(body(), /New intro\.[\s\S]*Typed by the person\.$/);
});

test('a long page can be read in parts', async (t) => {
  const { read } = await setup(t);
  const part = (await read({ start_line: 5, end_line: 6 })).page;
  assert.equal(part.totalLines, 12);
  assert.match(part.markdown, /^TCP [^\n]*\nUDP [^\n]*$/);
  assert.deepEqual(part.cards.map((c) => c.line), [5, 6]);
  const found = (await read({ find: 'PORT' })).page;
  assert.deepEqual(found.matches.map((m) => m.line), [1, 5, 6, 8]);
  assert.equal(found.markdown, undefined);
  assert.match((await read({ start_line: 40 })).error, /the page has 12/);
});

test('an open page merges a change made elsewhere on it', () => {
  const base = 'one\ntwo\nthree\nfour\nfive';
  assert.equal(blocks.mergeChanges(base, 'one!\ntwo\nthree\nfour\nfive', 'one\ntwo\nthree\nFOUR\nnew\nfive'), 'one!\ntwo\nthree\nFOUR\nnew\nfive');
  assert.equal(blocks.mergeChanges(base, 'one\ntwo\nthree\nfour\nfive typed', 'one\nthree\nfour\nfive'), 'one\nthree\nfour\nfive typed');
  assert.equal(blocks.mergeChanges(base, 'one\nmine\nthree\nfour\nfive', 'one\ntheirs\nthree\nfour\nfive'), null);
  assert.equal(blocks.mergeChanges(base, `${base} typed`, `${base}\nadded`), `${base} typed\nadded`, 'an addition to the end still merges');
});
