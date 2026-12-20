const test = require('node:test');
const { EXPECTED_MCP_TOOL_COUNT, EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const configStore = require('../../src/services/configStore');
const { StudyDeckStore, evaluateCalculatedFormula, Rating } = require('../../src/services/studyDeckStore');
const { createPolykitMcpServer } = require('../../src/mcp/mcpServer');

// Valid 1x1 transparent PNG (68 bytes)
const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_B64}`;

const MEDIA_ID_PATTERN = /^[a-f0-9]{16,40}\.(?:png|jpe?g|gif|webp|svg)$/i;
function makeTempDir(prefix = 'polykit-m7-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function buildAll14Cards(imgFilePath) {
  return [
    { type: 'flashcard', prompt: 'CPU stands for?', answer_text: 'Central Processing Unit' },
    {
      type: 'mcq',
      prompt: 'Select prime numbers',
      options: ['2', '3', '4', '6'],
      correct_indices: [0, 1],
      multi_select: true,
      prompt_image: TINY_PNG_DATA_URL,
      prompt_image_alt: 'Tiny PNG diagram',
    },
    { type: 'truefalse', prompt: 'HTTP is stateless.', answer_text: 'True' },
    { type: 'shortanswer', prompt: 'Exact case acronym?', accepted_answers: ['JSON'], case_sensitive: true },
    { type: 'numerical', prompt: 'Square root of 144', numeric_answer: 12, tolerance: 0.01, unit: 'units' },
    {
      type: 'calculated',
      prompt: 'Rectangle area for {w} by {h}',
      formula: '{w} * {h}',
      tolerance: 0.05,
      unit: 'm2',
      variables: [
        { name: 'w', min: 2, max: 5, decimals: 0 },
        { name: 'h', min: 3, max: 7, decimals: 0 },
      ],
    },
    {
      type: 'match',
      prompt: 'Match port numbers',
      pairs: [
        { prompt: 'HTTP', match: '80' },
        { prompt: 'HTTPS', match: '443' },
      ],
    },
    {
      type: 'cloze',
      prompt: 'JS Cloze',
      template: 'Convert string with {{1}}, warn via {{2}}, and 1+1={{3}}.',
      blanks: [
        { index: 1, kind: 'shortanswer', answer: 'parseInt' },
        { index: 2, kind: 'mcq', answer: 'alert()', options: ['alert()', 'print()'] },
        { index: 3, kind: 'numerical', answer: '2', tolerance: 0 },
      ],
    },
    {
      type: 'gapselect',
      prompt: 'HTML select tags',
      template: 'Use {{1}} with child {{2}} tags.',
      gaps: [
        { index: 1, group: 1, answer: '<select>' },
        { index: 2, group: 1, answer: '<option>' },
      ],
      choices: [
        { text: '<select>', group: 1 },
        { text: '<option>', group: 1 },
        { text: '<div>', group: 1 },
      ],
    },
    {
      type: 'ddwtos',
      prompt: 'Drag keywords into JS statement',
      template: 'Inside a handler, {{1}} refers to the element and {{2}} updates HTML.',
      gaps: [
        { index: 1, group: 1, answer: 'this' },
        { index: 2, group: 1, answer: 'innerHTML' },
      ],
      choices: [
        { text: 'this', group: 1 },
        { text: 'innerHTML', group: 1 },
        { text: 'localStorage', group: 1 },
      ],
    },
    {
      type: 'ordering',
      prompt: 'TCP 3-way handshake',
      items: ['SYN', 'SYN-ACK', 'ACK'],
      grading_mode: 'absolute',
    },
    {
      type: 'ddimageortext',
      prompt: 'Label OSI layers on diagram',
      background_image: TINY_PNG_DATA_URL,
      drag_items: [
        { id: 'item_1', text: 'Layer 7', group: 1, infinite: false, image: TINY_PNG_DATA_URL },
        { id: 'item_2', text: 'Layer 3', group: 1, infinite: true },
      ],
      dropzones: [
        { id: 'zone_1', label: 'Top', x: 25, y: 20, group: 1, correct_item_id: 'item_1' },
        { id: 'zone_2', label: 'Mid', x: 25, y: 60, group: 1, correct_item_id: 'item_2' },
      ],
    },
    {
      type: 'ddmarker',
      prompt: 'Drop pin on target region',
      background_image: TINY_PNG_DATA_URL,
      markers: [
        { id: 'm1', label: 'Router', count: 0 },
        { id: 'm2', label: 'Switch', count: 2 },
      ],
      dropzones: [
        { id: 'z1', label: 'Core', x: 40, y: 55, marker_id: 'm1', shape: 'circle', coords: '40,55;8' },
      ],
    },
    { type: 'essay', prompt: 'Explain CAP theorem.', answer_text: 'Consistency, Availability, Partition tolerance.' },
  ];
}

test('evaluateCalculatedFormula safely computes math expressions and rejects unsafe syntax', () => {
  assert.equal(evaluateCalculatedFormula('{a} + {b} * 2', { a: 3, b: 4 }), 11);
  assert.equal(evaluateCalculatedFormula('({w} + {h}) ^ 2 / sqrt(16)', { w: 1, h: 3 }), 4);
  assert.ok(Math.abs(evaluateCalculatedFormula('2 * pi', {}) - Math.PI * 2) < 1e-9);
  assert.ok(Number.isNaN(evaluateCalculatedFormula('10 / 0', {})));
  assert.ok(Number.isNaN(evaluateCalculatedFormula('process.exit(1)', {})));
  assert.ok(Number.isNaN(evaluateCalculatedFormula('(() => 1)()', {})));
});

test('StudyDeckStore supports all 14 Moodle question types, aliases, media store, .polydeck v2 export/import, and FSRS review', () => {
  const tmp1 = makeTempDir('polykit-s1-');
  const tmp2 = makeTempDir('polykit-s2-');
  const imgFile = path.join(tmp1, 'sample.png');
  fs.writeFileSync(imgFile, Buffer.from(TINY_PNG_B64, 'base64'));

  try {
    const cfg1 = configStore.createConfigStore({ dataDir: tmp1, safeStorage: null });
    const store1 = new StudyDeckStore({ dataDir: tmp1, configStore: cfg1 });

    // Create deck with all 14 canonical types + image attachments
    const deck = store1.createDeck({
      title: 'All 14 Types Deck',
      courseCode: 'IT7001',
      cards: buildAll14Cards(imgFile),
    });
    assert.equal(deck.cards.length, 14);
    assert.deepEqual(
      deck.cards.map((c) => c.type),
      [
        'flashcard',
        'mcq',
        'truefalse',
        'shortanswer',
        'numerical',
        'calculated',
        'match',
        'cloze',
        'gapselect',
        'ddwtos',
        'ordering',
        'ddimageortext',
        'ddmarker',
        'essay',
      ]
    );

    // Media files saved & dimensions extracted
    const mcqCard = deck.cards[1];
    assert.match(mcqCard.promptImage, MEDIA_ID_PATTERN);
    const loadedPrompt = store1.loadMediaDataUrl(mcqCard.promptImage);
    assert.equal(loadedPrompt.width, 1);
    assert.equal(loadedPrompt.height, 1);
    assert.ok(loadedPrompt.dataUrl.startsWith('data:image/png;base64,'));

    const ddImgCard = deck.cards[11];
    assert.match(ddImgCard.backgroundImage, MEDIA_ID_PATTERN);
    assert.match(ddImgCard.dragItems[0].image, MEDIA_ID_PATTERN);
    assert.equal(ddImgCard.dropzones[0].correctItemId, 'item_1');

    // Aliases normalize cleanly
    const aliasDeck = store1.createDeck({
      title: 'Aliases',
      cards: [
        { type: 'multianswer', prompt: 'C', template: '{{1}}', blanks: [{ index: 1, answer: 'x' }] },
        { type: 'calculatedsimple', prompt: 'CS', numeric_answer: 7, formula: '7' },
        { type: 'dragdrop_markers', prompt: 'DM', markers: [{ label: 'M' }] },
        { type: 'order', prompt: 'Ord', items: ['A', 'B'] },
        { type: 'multichoice', prompt: 'MC', options: ['A', 'B'], correct_indices: [0] },
      ],
    });
    assert.deepEqual(
      aliasDeck.cards.map((c) => c.type),
      ['cloze', 'calculated', 'ddmarker', 'ordering', 'mcq']
    );

    // FSRS review works on new types (e.g., ddimageortext & cloze)
    const rev = store1.reviewCard(deck.id, ddImgCard.id, Rating.Good);
    assert.equal(rev.card.fsrs.reps, 1);
    const q = store1.buildStudyQueue({ scope: 'decks', deckIds: [deck.id], mode: 'all' });
    assert.equal(q.items.length, 14);

    // Portable .polydeck v2 export embeds referenced media and imports into fresh store cleanly
    const exported = store1.exportDeck(deck.id);
    assert.equal(exported.version, 2);
    assert.ok(Object.keys(exported.media).length >= 1);

    const cfg2 = configStore.createConfigStore({ dataDir: tmp2, safeStorage: null });
    const store2 = new StudyDeckStore({ dataDir: tmp2, configStore: cfg2 });
    const imported = store2.importDeck(exported);
    assert.equal(imported.cards.length, 14);
    const impMcq = imported.cards[1];
    const impDd = imported.cards[11];
    assert.ok(store2.loadMediaDataUrl(impMcq.promptImage));
    assert.ok(store2.loadMediaDataUrl(impDd.backgroundImage));
    assert.ok(store2.loadMediaDataUrl(impDd.dragItems[0].image));
  } finally {
    fs.rmSync(tmp1, { recursive: true, force: true });
    fs.rmSync(tmp2, { recursive: true, force: true });
  }
});

test('MCP polykit_study_decks supports all 14 types + image ingestion while preserving the full tool surface', async () => {
  const tmp = makeTempDir('polykit-mcp14-');
  const imgFile = path.join(tmp, 'diagram.png');
  fs.writeFileSync(imgFile, Buffer.from(TINY_PNG_B64, 'base64'));

  try {
    const fakeClient = { isAuthenticated: true, reloadConfig: () => {} };
    const srv = createPolykitMcpServer({ client: fakeClient, dataDir: tmp });
    const tools = srv._registeredTools;
    assert.equal(Object.keys(tools).length, EXPECTED_MCP_TOOL_COUNT);

    const createRes = await tools.polykit_study_decks.handler(
      { action: 'create',
        title: 'MCP Complete 14 Types',
        course_code: 'IT6012',
        description: 'Created via MCP',
        cards: buildAll14Cards(imgFile),
      },
      {}
    );
    const created = JSON.parse(createRes.content[0].text);
    assert.equal(created.success, true);
    assert.equal(created.deck.cardCount, 14);

    const savedData = JSON.parse(fs.readFileSync(path.join(tmp, 'study_decks.json'), 'utf8'));
    const savedDeck = savedData.decks.find((d) => d.id === created.deck.id);
    assert.equal(savedDeck.cards.length, 14);
    assert.match(savedDeck.cards[1].promptImage, MEDIA_ID_PATTERN);
    assert.match(savedDeck.cards[11].backgroundImage, MEDIA_ID_PATTERN);

    // Edit deck: add_cards & update_card
    const addRes = await tools.polykit_study_decks.handler(
      {
        deck_id: created.deck.id,
        action: 'add_cards',
        cards: [{ type: 'numerical', prompt: 'Pi approx', numeric_answer: 3.14, tolerance: 0.01 }],
      },
      {}
    );
    assert.equal(JSON.parse(addRes.content[0].text).success, true);

    const updRes = await tools.polykit_study_decks.handler(
      {
        deck_id: created.deck.id,
        action: 'update_card',
        card_id: savedDeck.cards[0].id,
        card: { type: 'flashcard', prompt: 'CPU updated?', answer_text: 'Central Processing Unit', prompt_image: TINY_PNG_DATA_URL },
      },
      {}
    );
    const updJson = JSON.parse(updRes.content[0].text);
    assert.equal(updJson.success, true);
    assert.equal(updJson.result.cards.length, 15);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
