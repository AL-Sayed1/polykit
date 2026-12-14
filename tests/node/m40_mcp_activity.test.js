'use strict';

// MCP activity notes: what desktop Kip says after an MCP tool changed something.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-activity-'));
process.env.POLYKIT_DATA_DIR = dataDir;
const Activity = require('../../src/services/mcpActivity');
const { createMcpActivityWatch } = require('../../src/main/mcpActivityWatch');
const { createPolykitMcpServer } = require('../../src/mcp/createServer');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');

test.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

const result = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });

test('only real changes are announced, in plain words', () => {
  const say = (name, args, out) => Activity.describeToolResult(name, args, result(out));
  assert.deepEqual(say('polykit_study_decks', { action: 'create' }, { success: true, deck: { title: 'Week 1 \u2014 Review', cardCount: 1 } }),
    { text: 'Your new deck "Week 1, Review" is ready with 1 card.', open: 'study' });
  assert.match(say('polykit_study_decks', { action: 'add_cards', cards: [1, 2] }, { success: true, result: { title: 'Nets' } }).text, /Added 2 cards to your deck "Nets"/);
  assert.equal(say('polykit_study_decks', { action: 'create' }, { error: 'bad card' }), null);
  assert.equal(say('polykit_study_decks', { action: 'list' }, { success: true, decks: [] }), null);
  assert.equal(say('polykit_moodle_assignments', { action: 'list' }, { success: true }), null);
  assert.equal(say('polykit_moodle_materials', { action: 'job_status' }, { status: 'running', job_id: 'j' }), null);
  assert.match(say('polykit_moodle_materials', { action: 'download' }, { success: true, status: 'completed', filename: 'Week1.pdf' }).text, /Downloaded the file "Week1.pdf"/);
  assert.deepEqual(say('polykit_notes_write', { action: 'append' }, { success: true, page: { id: 'pg_1', title: 'Synthetic' } }),
    { text: 'Your note "Synthetic" was updated.', open: 'study', ref: 'pg_1' });
  assert.equal(say('polykit_notes_write', { action: 'update_page' }, { success: false, code: 'REVISION_CONFLICT' }), null);
});

test('a finished download job is announced once', () => {
  const dir = fs.mkdtempSync(path.join(dataDir, 'jobs-'));
  const note = { text: 'Your downloads are done.', key: 'job_1' };
  assert.equal(Activity.recordActivity(dir, note), true);
  assert.equal(Activity.recordActivity(dir, note), false);
  for (let i = 0; i < 30; i += 1) Activity.recordActivity(dir, { text: `n${i}` });
  assert.equal(Activity.readActivity(dir).length, Activity.MAX_EVENTS);
});

test('creating a deck over MCP reaches the watcher, and older notes stay quiet', async () => {
  Activity.recordActivity(dataDir, { text: 'from before the app started' });
  const heard = [];
  const watch = createMcpActivityWatch({ dataDir, onActivity: (e) => heard.push(e), debounceMs: 10 });
  watch.start();
  const server = createPolykitMcpServer({ dataDir });
  const client = new Client({ name: 'test', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  const called = await client.callTool({
    name: 'polykit_study_decks',
    arguments: { action: 'create', title: 'Synthetic deck', cards: [{ type: 'truefalse', prompt: 'Water is wet.', answer_text: 'True' }] },
  });
  watch.check();
  watch.stop();
  await client.close();
  assert.equal(heard.length, 1, called.content[0].text);
  assert.equal(heard[0].text, 'Your new deck "Synthetic deck" is ready with 1 card.');
  assert.deepEqual(heard[0].opens, ['study']);
});
