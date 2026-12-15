'use strict';
// Stage K1: MCP schema/description/validation contracts (study tools + course_code filters).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m21-'));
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
const { CARD_TYPES, CARD_TYPE_REFERENCE } = require('../../src/mcp/schemas/studyCards');
const { VALID_TYPES } = require('../../src/services/study/questionTypes');

const COURSES = [
  { id: 11, shortname: 'IT6011', fullname: 'Networks', is_active: true },
  { id: 22, shortname: 'IT6012', fullname: 'Databases', is_active: true },
];

function makeClient() {
  const calls = { assignments: [], quizzes: [] };
  return {
    calls,
    isAuthenticated: true,
    reloadConfig() {},
    async getCourses() {
      return COURSES;
    },
    async getAssignments(opts = {}) {
      calls.assignments.push(opts.courseIds || null);
      return [];
    },
    async getQuizzes(courseIds) {
      calls.quizzes.push(courseIds || null);
      return [];
    },
  };
}

async function withServer(fn) {
  const fake = makeClient();
  const server = createPolykitMcpServer({ client: fake, dataDir: fs.mkdtempSync(path.join(TMP, 'd-')), turboMode: false });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm21', version: '0.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  try {
    return await fn(client, fake);
  } finally {
    await client.close();
    await server.close();
  }
}

const textOf = (res) => (res.content || []).map((c) => c.text || '').join('\n');

test('card type reference covers every VALID_TYPES entry and nothing else', () => {
  assert.deepEqual([...CARD_TYPES].sort(), [...VALID_TYPES].sort());
  for (const t of CARD_TYPES) assert.ok(CARD_TYPE_REFERENCE[t].required.includes('prompt'), `${t} requires prompt`);
});

test('the study deck description names every card type, the snake_case rule and each action', async () => {
  await withServer(async (client) => {
    const { tools } = await client.listTools();
    const decks = tools.find((t) => t.name === 'polykit_study_decks');
    for (const t of CARD_TYPES) assert.ok(decks.description.includes(`"${t}"`), `description lists ${t}`);
    assert.match(decks.description, /cloze.*blanks/);
    assert.match(decks.description, /gapselect.*ddwtos.*gaps.*choices/s);
    assert.match(decks.description, /camelCase/);
    assert.ok(!decks.inputSchema.properties.action.enum.includes('list'), 'decks cannot be listed');
    assert.match(decks.description, /create.*needs no id.*no way to list or search decks/s);
    for (const action of ['get', 'create', 'add_cards', 'update_card', 'remove_cards', 'rename', 'deduplicate', 'delete_deck']) {
      assert.ok(decks.description.includes(`\`${action}\``), `description documents ${action}`);
    }
  });
});

test('every action tool documents its actions and rejects unknown parameters by name', async () => {
  await withServer(async (client) => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      assert.equal(tool.inputSchema.additionalProperties, false, `${tool.name} input is strict`);
      for (const action of tool.inputSchema.properties.action?.enum || []) {
        assert.ok(tool.description.includes(`\`${action}\``), `${tool.name} documents ${action}`);
      }
    }
    const typo = await client.callTool({ name: 'polykit_moodle_assessments', arguments: { action: 'quizzes', courseCode: 'IT6011' } });
    assert.equal(typo.isError, true);
    assert.match(textOf(typo), /courseCode/);
    assert.match(textOf(typo), /course_code/);
    const missing = await client.callTool({ name: 'polykit_moodle_assignments', arguments: { action: 'get' } });
    assert.match(textOf(missing), /missing required: `assignment_id`/);
  });
});

test('assignment and quiz listing accept course_code and resolve it to a course id', async () => {
  await withServer(async (client, fake) => {
    const { tools } = await client.listTools();
    for (const name of ['polykit_moodle_assignments', 'polykit_moodle_assessments']) {
      const tool = tools.find((t) => t.name === name);
      assert.ok(tool.inputSchema.properties.course_code, `${name} schema has course_code`);
      assert.ok(tool.description.includes('course_id') && tool.description.includes('course_code'), `${name} description`);
    }
    const quizzes = (args) => client.callTool({ name: 'polykit_moodle_assessments', arguments: { action: 'quizzes', ...args } });
    await client.callTool({ name: 'polykit_moodle_assignments', arguments: { action: 'list', course_code: 'IT6012' } });
    await quizzes({ course_code: 'it6011' });
    assert.deepEqual(fake.calls.assignments.at(-1), [22]);
    assert.deepEqual(fake.calls.quizzes.at(-1), [11]);
    assert.match(textOf(await quizzes({ course_code: 'NOPE9999' })), /No Moodle course matched/);
    await quizzes({});
    assert.equal(fake.calls.quizzes.at(-1), null, 'no filter keeps the all-courses behavior');
  });
});

test('rejections list the expected fields: camelCase key, blanks on gapselect, remove_cards without card_ids', async () => {
  await withServer(async (client) => {
    const decks = (args) => client.callTool({ name: 'polykit_study_decks', arguments: args });
    const camel = await decks({ action: 'create', title: 'T', cards: [{ prompt: 'Q', answerText: 'A' }] });
    assert.match(textOf(camel), /answerText/);
    assert.match(textOf(camel), /answer_text/);

    const gap = await decks({
      action: 'create',
      title: 'T',
      cards: [{ type: 'gapselect', prompt: 'Q', template: 'x {{1}}', blanks: [{ index: 1, answer: 'a' }] }],
    });
    const gapText = textOf(gap);
    assert.match(gapText, /gaps/);
    assert.match(gapText, /choices/);
    assert.match(gapText, /blanks/);

    const created = await decks({ action: 'create', title: 'Deck', cards: [{ prompt: 'Q', answer_text: 'A' }] });
    const deckId = JSON.parse(textOf(created)).deck.id;
    const rmText = textOf(await decks({ action: 'remove_cards', deck_id: deckId }));
    assert.match(rmText, /card_ids/);
    assert.match(rmText, /remove_cards/);

    const stray = await decks({ action: 'deduplicate', deck_id: deckId, title: 'x' });
    assert.match(textOf(stray), /not valid for this action: `title`/);

    const ok = await decks({ action: 'deduplicate', deck_id: deckId });
    assert.equal(JSON.parse(textOf(ok)).success, true);

    const got = JSON.parse(textOf(await decks({ action: 'get', deck_id: deckId })));
    assert.equal(got.deck.cardCount, 1);
    assert.equal(got.deck.cards[0].prompt, 'Q');
    assert.equal('fsrs' in got.deck.cards[0], false);
  });
});

test('the AI Integration page renders every MCP tool and the right count from mcpCatalog.js', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { EXPECTED_MCP_TOOL_NAMES, EXPECTED_MCP_TOOL_COUNT } = require('../shared/contracts');
  const mcpCatalog = require('../../src/shared/mcpCatalog');
  const { ALL_TOOL_NAMES } = require('../../src/mcp/toolManifest');
  assert.deepEqual([...ALL_TOOL_NAMES].sort(), [...EXPECTED_MCP_TOOL_NAMES].sort());
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'renderer', 'index.html'), 'utf8');
  for (const tier of mcpCatalog.MCP_TIERS) {
    assert.ok(html.includes(`data-mcp-tier="${tier.id}"`), `index.html has container for tier "${tier.id}"`);
  }
  assert.ok(html.includes('id="mcp-tools-heading"'), 'index.html has #mcp-tools-heading');
  const workspace = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'renderer', 'features', 'mcp', 'workspace.js'), 'utf8');
  assert.ok(workspace.includes('renderBuiltInTools()'), 'workspace.js renders built-in MCP tool tiles dynamically');
  assert.equal(mcpCatalog.MCP_TOOLS.length, EXPECTED_MCP_TOOL_COUNT);
});

test('create freely, edit by id: only creating actions work without an existing id', async () => {
  await withServer(async (client) => {
    const call = async (name, args) => textOf(await client.callTool({ name, arguments: args }));
    for (const action of ['get', 'add_cards', 'update_card', 'remove_cards', 'rename', 'deduplicate', 'delete_deck']) {
      assert.match(await call('polykit_study_decks', { action }), /missing required: [^.]*`deck_id`/, action);
    }
    for (const action of ['update_page', 'append']) {
      assert.match(await call('polykit_notes_write', { action }), /missing required: `page_id`, `markdown`, `expected_revision`/, action);
    }
    for (const action of ['create_notebook', 'create_page']) {
      assert.match(await call('polykit_notes_write', { action }), /missing required: `title`\./, action);
    }
    assert.match(await call('polykit_study_decks', { action: 'list' }), /Invalid|enum/i);
  });
});
