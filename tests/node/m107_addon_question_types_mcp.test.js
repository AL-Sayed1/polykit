'use strict';
// End-to-end tests for native MCP support of addon-defined Study Hub question types
// (`manifest.questionTypes`, disk discovery, polykit_study_decks validation, polykit_schema_guide,
// and pkaddon check PK029/PK033 + pkaddon test harness integration).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');

const ROOT = path.resolve(__dirname, '..', '..');
const PKADDON = path.join(ROOT, 'ai-skill', 'skills', 'polykit-addon', 'scripts', 'pkaddon.js');
const { normalizeManifest, validateAddonCardData } = require('../../src/services/addonPackage');
const { listAddonQuestionTypes } = require('../../src/main/addonHost');
const { createPolykitMcpServer } = require('../../src/mcp/createServer');

const TMP_DIRS = [];
function makeTmp(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  TMP_DIRS.push(dir);
  return dir;
}
process.on('exit', () => {
  for (const d of TMP_DIRS) {
    try {
      fs.rmSync(d, { recursive: true, force: true });
    } catch {
      // best effort
    }
  }
});

const textOf = (res) => (res.content || []).map((c) => c.text || '').join('\n');

const PIANO_MANIFEST = {
  id: 'music-trainer',
  name: 'Music Trainer',
  version: '1.0.0',
  polykit: '>=3.0.4',
  renderer: { scripts: ['app/app.js'] },
  questionTypes: [
    {
      name: 'piano',
      label: 'MIDI Piano',
      description: 'Play a target chord or melody on a connected MIDI keyboard or virtual keys.',
      fields: {
        notes: { type: 'array', items: 'string', required: true, description: 'Expected MIDI note names like ["C4", "E4", "G4"].' },
        mode: { type: 'enum', values: ['chord', 'melody'], required: true, description: 'Play simultaneously ("chord") or in sequence ("melody").' },
        tempo_bpm: { type: 'number', required: false, description: 'Suggested tempo in BPM for melody exercises.' },
      },
      example: {
        prompt: 'Play a C major triad',
        data: { notes: ['C4', 'E4', 'G4'], mode: 'chord', tempo_bpm: 90 },
      },
    },
  ],
};

test('normalizeManifest and validateAddonCardData validate declarative addon questionTypes', () => {
  const norm = normalizeManifest(PIANO_MANIFEST);
  assert.equal(norm.questionTypes.length, 1);
  assert.equal(norm.questionTypes[0].type, 'music-trainer:piano');
  assert.deepEqual(validateAddonCardData(norm.questionTypes[0], { notes: ['C4', 'E4'], mode: 'chord', tempo_bpm: 100 }), []);

  const missingReq = validateAddonCardData(norm.questionTypes[0], { notes: ['C4'] });
  assert.match(missingReq[0].message, /Missing required field "data\.mode"/);

  const badEnum = validateAddonCardData(norm.questionTypes[0], { notes: ['C4'], mode: 'arpeggio' });
  assert.match(badEnum[0].message, /"data\.mode" must be one of/);

  const badArray = validateAddonCardData(norm.questionTypes[0], { notes: [60], mode: 'chord' });
  assert.match(badArray[0].message, /Every item in "data\.notes" must be of type string/);

  const unknownKey = validateAddonCardData(norm.questionTypes[0], { notes: ['C4'], mode: 'chord', bogus: true });
  assert.match(unknownKey[0].message, /Unknown field "data\.bogus"/);

  assert.throws(() => normalizeManifest({
    ...PIANO_MANIFEST,
    questionTypes: [{ ...PIANO_MANIFEST.questionTypes[0], example: { prompt: 'Bad', data: { notes: ['C4'] } } }],
  }), /example\.data is invalid/);
});

test('listAddonQuestionTypes discovers active and dev-linked addons and excludes disabled ones', () => {
  const userDataDir = makeTmp('pk-qt-disk-');
  const addonsDir = path.join(userDataDir, 'addons');
  const installedDir = path.join(addonsDir, 'music-trainer');
  fs.mkdirSync(path.join(installedDir, 'app'), { recursive: true });
  fs.writeFileSync(path.join(installedDir, 'addon.json'), JSON.stringify(PIANO_MANIFEST, null, 2));
  fs.writeFileSync(path.join(installedDir, 'app', 'app.js'), 'PolyKitAddons.register("music-trainer", () => {});');

  assert.equal(listAddonQuestionTypes(userDataDir).length, 1);
  assert.equal(listAddonQuestionTypes(userDataDir)[0].type, 'music-trainer:piano');

  // Disabled addons are omitted cleanly.
  fs.writeFileSync(path.join(addonsDir, '.disabled.json'), JSON.stringify(['music-trainer']));
  assert.equal(listAddonQuestionTypes(userDataDir).length, 0);
  fs.unlinkSync(path.join(addonsDir, '.disabled.json'));

  // Dev link overrides same addon id.
  const devDir = makeTmp('pk-qt-dev-');
  fs.mkdirSync(path.join(devDir, 'app'), { recursive: true });
  fs.writeFileSync(path.join(devDir, 'app', 'app.js'), 'PolyKitAddons.register("music-trainer", () => {});');
  fs.writeFileSync(path.join(devDir, 'addon.json'), JSON.stringify({
    ...PIANO_MANIFEST,
    questionTypes: [{ ...PIANO_MANIFEST.questionTypes[0], label: 'Dev MIDI Piano' }],
  }, null, 2));
  fs.writeFileSync(path.join(addonsDir, '.dev.json'), JSON.stringify({ links: [{ dir: devDir }] }));
  assert.equal(listAddonQuestionTypes(userDataDir)[0].label, 'Dev MIDI Piano');

  // Safe mode (POLYKIT_ADDONS=off) excludes everything.
  assert.equal(listAddonQuestionTypes(userDataDir, { env: { POLYKIT_ADDONS: 'off' } }).length, 0);
});

test('MCP server automatically exposes, documents, and validates addon questionTypes in polykit_study_decks and polykit_schema_guide', async () => {
  const userDataDir = makeTmp('pk-qt-mcp-');
  const addonsDir = path.join(userDataDir, 'addons', 'music-trainer');
  fs.mkdirSync(path.join(addonsDir, 'app'), { recursive: true });
  fs.writeFileSync(path.join(addonsDir, 'addon.json'), JSON.stringify(PIANO_MANIFEST, null, 2));
  fs.writeFileSync(path.join(addonsDir, 'app', 'app.js'), 'PolyKitAddons.register("music-trainer", () => {});');

  const server = createPolykitMcpServer({ dataDir: userDataDir, turboMode: false });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'm107', version: '0.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);

  try {
    const { tools } = await client.listTools();
    const decksTool = tools.find((t) => t.name === 'polykit_study_decks');
    assert.ok(decksTool.description.includes('"music-trainer:piano"'), 'tool description lists addon question type');
    assert.ok(decksTool.description.includes('notes (array<string>)'), 'tool description lists required data fields');
    const cardProps = decksTool.inputSchema.properties.cards.items.properties;
    assert.ok(cardProps.type.enum.includes('music-trainer:piano'), 'type enum accepts addon question type');
    assert.ok(cardProps.data, 'card schema includes data object for addon question types');

    const guideRes = await client.callTool({ name: 'polykit_schema_guide', arguments: { topic: 'study_cards' } });
    const guide = JSON.parse(textOf(guideRes)).guide;
    assert.ok(guide.includes('### `music-trainer:piano` — MIDI Piano'), 'schema guide includes addon question type heading');
    assert.ok(guide.includes('`data.notes` (array<string>, required)'), 'schema guide lists data field spec');
    assert.ok(guide.includes('Play a C major triad'), 'schema guide includes addon example');

    // Valid card creation succeeds and persists card.data identically to built-in cards.
    const createRes = await client.callTool({
      name: 'polykit_study_decks',
      arguments: {
        action: 'create',
        title: 'Piano Drills',
        course_code: 'MUS101',
        cards: [
          {
            type: 'music-trainer:piano',
            prompt: 'Play an A minor chord',
            data: { notes: ['A4', 'C5', 'E5'], mode: 'chord', tempo_bpm: 110 },
          },
        ],
      },
    });
    assert.equal(createRes.isError, undefined, textOf(createRes));
    const deckId = JSON.parse(textOf(createRes)).deck.id;

    const getRes = await client.callTool({ name: 'polykit_study_decks', arguments: { action: 'get', deck_id: deckId } });
    const fetched = JSON.parse(textOf(getRes)).deck.cards[0];
    assert.equal(fetched.type, 'music-trainer:piano');
    assert.deepEqual(fetched.data, { notes: ['A4', 'C5', 'E5'], mode: 'chord', tempo_bpm: 110 });

    // Missing required field in card.data is rejected with field-level details.
    const badMissing = await client.callTool({
      name: 'polykit_study_decks',
      arguments: {
        action: 'add_cards',
        deck_id: deckId,
        cards: [{ type: 'music-trainer:piano', prompt: 'Missing mode', data: { notes: ['C4'] } }],
      },
    });
    assert.equal(badMissing.isError, true);
    assert.match(textOf(badMissing), /Missing required field "data\.mode"/);

    // Unknown extra key inside card.data is rejected.
    const badExtra = await client.callTool({
      name: 'polykit_study_decks',
      arguments: {
        action: 'add_cards',
        deck_id: deckId,
        cards: [{ type: 'music-trainer:piano', prompt: 'Extra', data: { notes: ['C4'], mode: 'chord', typo: 1 } }],
      },
    });
    assert.equal(badExtra.isError, true);
    assert.match(textOf(badExtra), /Unknown field "data\.typo"/);

    // Passing `data` on a built-in flashcard is rejected.
    const badBuiltinData = await client.callTool({
      name: 'polykit_study_decks',
      arguments: {
        action: 'add_cards',
        deck_id: deckId,
        cards: [{ type: 'flashcard', prompt: 'Front', answer_text: 'Back', data: { notes: ['C4'] } }],
      },
    });
    assert.equal(badBuiltinData.isError, true);
    assert.match(textOf(badBuiltinData), /only allowed for installed addon question types/);
  } finally {
    await client.close();
    await server.close();
  }
});

test('pkaddon check enforces PK029 when registerQuestionType omits manifest.questionTypes, and passes when declared', () => {
  const work = makeTmp('pk-qt-cli-');
  const created = spawnSync(process.execPath, [PKADDON, 'new', 'piano-quiz', '--parts', 'question', '--dir', work, '--yes'], { encoding: 'utf8' });
  assert.equal(created.status, 0, created.stdout + created.stderr);

  const chkOk = JSON.parse(spawnSync(process.execPath, [PKADDON, 'check', work, '--json'], { encoding: 'utf8' }).stdout);
  assert.equal(chkOk.ok, true, JSON.stringify(chkOk.issues));

  const tstOk = spawnSync(process.execPath, [PKADDON, 'test', work, '--smoke-only'], { encoding: 'utf8' });
  assert.equal(tstOk.status, 0, tstOk.stdout + tstOk.stderr);

  // Removing questionTypes from addon.json triggers PK029 error.
  const manifestPath = path.join(work, 'addon.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  delete manifest.questionTypes;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  const chkFail = JSON.parse(spawnSync(process.execPath, [PKADDON, 'check', work, '--json'], { encoding: 'utf8' }).stdout);
  assert.equal(chkFail.ok, false);
  assert.ok(chkFail.issues.some((i) => i.code === 'PK029' && i.severity === 'error'), JSON.stringify(chkFail.issues));
});
