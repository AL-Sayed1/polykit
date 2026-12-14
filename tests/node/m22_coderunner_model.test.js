'use strict';
// Stage K2: CodeRunner question type — store normalization, dedup, .polydeck round-trip, MCP create/edit validation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m22-'));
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
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { VALID_TYPES, normalizeQuestionType } = require('../../src/services/study/questionTypes');
const { cardFingerprint } = require('../../src/services/study/questionTypes/dedup');
const CR = require('../../src/services/study/questionTypes/coderunner');
const langs = require('../../src/shared/codeLanguages');

const SAMPLE = {
  type: 'coderunner',
  prompt: 'Write add(a, b) that returns the sum of two integers.',
  language: 'python',
  answer_preload: 'def add(a, b):\n    pass',
  sample_answer: 'def add(a, b):\n    return a + b',
  test_cases: [
    { code: 'print(add(2, 3))', expected: '5', use_as_example: true },
    { code: 'print(add(-1, 1))', expected: '0', hidden: true },
  ],
};

function freshStore() {
  return new StudyDeckStore({ dataDir: fs.mkdtempSync(path.join(TMP, 'store-')) });
}

test('coderunner is a valid type with aliases', () => {
  assert.ok(VALID_TYPES.has('coderunner'));
  assert.equal(normalizeQuestionType('coderunner'), 'coderunner');
  assert.equal(normalizeQuestionType('programming'), 'coderunner');
});

test('language vocabulary normalizes aliases and Moodle coderunner types', () => {
  assert.equal(langs.normalizeLanguageId('Python'), 'python3');
  assert.equal(langs.normalizeLanguageId('c++'), 'cpp');
  assert.equal(langs.normalizeLanguageId('JavaScript'), 'nodejs');
  assert.equal(langs.normalizeLanguageId('java_method'), 'java');
  assert.equal(langs.normalizeLanguageId('my-lang'), 'my-lang');
  assert.equal(langs.normalizeLanguageId('../evil'), '');
  assert.deepEqual(langs.parseCoderunnerType('cpp_function'), { language: 'cpp', codeTemplate: 'function' });
  assert.deepEqual(langs.parseCoderunnerType('java_method'), { language: 'java', codeTemplate: 'function' });
  assert.deepEqual(langs.parseCoderunnerType('c_program'), { language: 'c', codeTemplate: 'program' });
  assert.deepEqual(langs.parseCoderunnerType('python3'), { language: 'python3', codeTemplate: '' });
});

test('normalizeCoderunnerFields applies defaults, caps and template inference', () => {
  const f = CR.normalizeCoderunnerFields(SAMPLE);
  assert.equal(f.language, 'python3');
  assert.equal(f.codeTemplate, 'function');
  assert.equal(f.timeLimitSec, 5);
  assert.equal(f.compareMode, 'trim');
  assert.equal(f.testCases.length, 2);
  assert.equal(f.testCases[1].hidden, true);
  assert.equal(f.testCases[0].useAsExample, true);
  assert.ok(f.testCases.every((t) => /^[A-Za-z0-9_-]+$/.test(t.id)));

  const prog = CR.normalizeCoderunnerFields({ language: 'cpp', test_cases: [{ stdin: '3 4', expected: '7' }], time_limit_sec: 99 });
  assert.equal(prog.codeTemplate, 'program');
  assert.equal(prog.timeLimitSec, 20);

  const many = CR.normalizeCoderunnerFields({ test_cases: Array.from({ length: 80 }, () => ({ expected: 'x' })) });
  assert.equal(many.testCases.length, CR.MAX_TEST_CASES);

  const moodle = CR.normalizeCoderunnerFields({ moodleCoderunnerType: 'java_method', testCases: [{ code: 'x', expected: '1' }] });
  assert.equal(moodle.language, 'java');
  assert.equal(moodle.codeTemplate, 'function');
});

test('store keeps coderunner fields, answerText fallback, and edits preserve test ids', () => {
  const store = freshStore();
  const deck = store.createDeck({ title: 'Code', courseCode: 'IT1000', cards: [SAMPLE] });
  const card = store.getDeck(deck.id).cards[0];
  assert.equal(card.type, 'coderunner');
  assert.equal(card.language, 'python3');
  assert.equal(card.answerPreload, SAMPLE.answer_preload);
  assert.equal(card.answerText, SAMPLE.sample_answer);
  assert.equal(card.testCases.length, 2);

  const ids = card.testCases.map((t) => t.id);
  store.editDeck(deck.id, { action: 'update_card', cardId: card.id, card: { ...card, prompt: card.prompt + ' (v2)' } });
  const after = store.getDeck(deck.id).cards[0];
  assert.deepEqual(after.testCases.map((t) => t.id), ids);
});

test('dedup fingerprint distinguishes languages and test inputs', () => {
  const a = { type: 'coderunner', prompt: 'Sum', ...CR.normalizeCoderunnerFields(SAMPLE) };
  const b = { ...a, language: 'nodejs' };
  const c = { ...a, testCases: [{ code: 'print(add(9, 9))', stdin: '', expected: '18' }] };
  assert.notEqual(cardFingerprint(a), cardFingerprint(b));
  assert.notEqual(cardFingerprint(a), cardFingerprint(c));
  assert.equal(cardFingerprint(a), cardFingerprint({ ...a }));
});

test('.polydeck export/import round-trips every coderunner field', () => {
  const store = freshStore();
  const deck = store.createDeck({ title: 'RT', courseCode: 'IT1000', cards: [{ ...SAMPLE, time_limit_sec: 7, compare_mode: 'exact' }] });
  const exported = store.exportDeck(deck.id);
  const ex = exported.cards[0];
  for (const k of ['language', 'codeTemplate', 'answerPreload', 'sampleAnswer', 'testCases', 'timeLimitSec', 'compareMode']) {
    assert.ok(ex[k] !== undefined, `exported card keeps ${k}`);
  }
  const imported = store.importDeck(JSON.parse(JSON.stringify(exported)));
  const card = store.getDeck(imported.id || imported.deck?.id).cards[0];
  assert.equal(card.timeLimitSec, 7);
  assert.equal(card.compareMode, 'exact');
  assert.deepEqual(card.testCases.map((t) => t.expected), ['5', '0']);
});

async function withServer(fn) {
  const server = createPolykitMcpServer({
    client: { isAuthenticated: false, reloadConfig() {} },
    dataDir: fs.mkdtempSync(path.join(TMP, 'mcp-')),
    turboMode: false,
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm22', version: '0.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  try {
    return await fn(client);
  } finally {
    await client.close();
    await server.close();
  }
}
const textOf = (res) => (res.content || []).map((c) => c.text || '').join('\n');

test('MCP create accepts a coderunner card and edit validates it', async () => {
  await withServer(async (client) => {
    const res = await client.callTool({ name: 'polykit_study_decks', arguments: { action: 'create', title: 'MCP code', cards: [SAMPLE] } });
    assert.ok(!res.isError, textOf(res));
    const deckId = JSON.parse(textOf(res)).deck.id;
    const bad = await client.callTool({
      name: 'polykit_study_decks',
      arguments: { action: 'add_cards', deck_id: deckId, cards: [{ ...SAMPLE, language: 'klingon' }] },
    });
    assert.ok(bad.isError);
    assert.match(textOf(bad), /language/);
    assert.match(textOf(bad), /python3/);
  });
});

test('MCP rejects coderunner without test_cases, with camelCase keys, and with empty expected', async () => {
  await withServer(async (client) => {
    const noTests = await client.callTool({
      name: 'polykit_study_decks',
      arguments: { action: 'create', title: 'x', cards: [{ type: 'coderunner', prompt: 'p', language: 'python3' }] },
    });
    assert.ok(noTests.isError);
    assert.match(textOf(noTests), /test_cases/);
    assert.match(textOf(noTests), /required \[prompt, language, test_cases\]/);

    const camel = await client.callTool({
      name: 'polykit_study_decks',
      arguments: { action: 'create', title: 'x', cards: [{ type: 'coderunner', prompt: 'p', language: 'python3', testCases: [{ expected: '1' }] }] },
    });
    assert.ok(camel.isError);
    assert.match(textOf(camel), /testCases/);
    assert.match(textOf(camel), /test_cases/);

    const empty = await client.callTool({
      name: 'polykit_study_decks',
      arguments: { action: 'create', title: 'x', cards: [{ type: 'coderunner', prompt: 'p', language: 'python3', test_cases: [{ code: 'print(1)', expected: '' }] }] },
    });
    assert.ok(empty.isError);
    assert.match(textOf(empty), /expected/);
  });
});

test('no MCP tool can execute code', async () => {
  await withServer(async (client) => {
    const { tools } = await client.listTools();
    for (const t of tools) {
      assert.doesNotMatch(t.name, /_run|exec|compile|coderunner|check_code|grade_code/i, `${t.name} must not be an execution tool`);
    }
  });
  const mcpDir = path.join(__dirname, '../../src/mcp');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(mcpDir).filter((f) => f.endsWith('.js'))) {
    // Only the read-only settings store (custom language ids) may be loaded; never the runner, PATH probing or installers.
    assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /services\/codeRunner(?!\/settingsStore['"])|child_process/, `${f} must not reach the code runner`);
  }
});
