const test = require('node:test');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const Scene = require('../../src/renderer/kip/scene');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

test('Kip\'s drawing: idPrefix avoids SVG defs ID collision, phosphor tint & accessories render cleanly', () => {
  const defaultSvg = Scene.buildCompanionSceneSvg({
    mood: 'pomodoro_focus',
    vibe: 'study',
    lampOn: true,
    weather: 'rain',
    level: 18,
    phosphorTheme: 'mint',
    accessories: { glasses: true, headphones: true, grad_cap: true },
  });
  const zoomSvg = Scene.buildCompanionSceneSvg({
    mood: 'pomodoro_done',
    vibe: 'lofi',
    lampOn: true,
    weather: 'shooting_stars',
    level: 18,
    phosphorTheme: 'mint',
    accessories: { glasses: true, headphones: true, grad_cap: true },
    idPrefix: 'zoom_',
  });

  // Extract all id="..." from <defs> in zoomSvg and ensure EVERY id starts with zoom_
  const zoomIds = Array.from(zoomSvg.matchAll(/\sid="([^"]+)"/g)).map((m) => m[1]);
  assert.ok(zoomIds.length >= 8);
  for (const id of zoomIds) {
    assert.equal(id.startsWith('zoom_'), true, `Zoom SVG gradient ID must be prefixed with zoom_: got ${id}`);
  }
  const zoomUrls = Array.from(zoomSvg.matchAll(/url\(#([^)]+)\)/g)).map((m) => m[1]);
  assert.ok(zoomUrls.length >= 6);
  for (const ref of zoomUrls) {
    assert.equal(ref.startsWith('zoom_'), true, `Zoom SVG url(#...) reference must be prefixed with zoom_: got ${ref}`);
    assert.equal(zoomIds.includes(ref), true, `Missing defs id for ${ref}`);
  }

  // Ensure zero ID overlap between dashboard SVG and launch zoom SVG
  const defaultIds = new Set(Array.from(defaultSvg.matchAll(/\sid="([^"]+)"/g)).map((m) => m[1]));
  for (const zid of zoomIds) {
    assert.equal(defaultIds.has(zid), false, `Colliding SVG ID ${zid}`);
  }

  // Evolving props & accessories appear at high level
  assert.equal(defaultSvg.includes('crt-succulent is-stage-3'), true);
  assert.equal(defaultSvg.includes('crt-prop-desk-keys'), true);
  assert.equal(defaultSvg.includes('crt-string-lights'), true);
  assert.equal(defaultSvg.includes('assets/kip/mug_gold.png'), true);
  assert.equal(defaultSvg.includes('crt-prop-polaroids'), true);
  assert.equal(defaultSvg.includes('crt-prop-shelf-trophy'), true);
  assert.equal(defaultSvg.includes('crt-acc-glasses'), true);
  assert.equal(defaultSvg.includes('crt-acc-headphones'), true);
  assert.equal(defaultSvg.includes('crt-acc-gradcap'), true);
  assert.equal(zoomSvg.includes('crt-shooting-star'), true);

  // In-place screen face builder applies mint phosphor tint
  const mintFace = Scene.buildScreenFaceContent('due_study', { phosphorTheme: 'mint' });
  assert.equal(mintFace.includes('#7CF2B8'), true);
});

test('the wardrobe and exam sheets are on the page; no built-in arcade', () => {
  const html = readSourceGroup('html');
  const css = readSourceGroup('styles');
  const appJs = readSourceGroup('renderer');

  // 1. His wardrobe, and the Exam History / Confirm modals
  for (const id of ['btn-kip-customize', 'kip-customize-sheet', 'btn-kip-custom-reset', 'btn-kw-surprise', 'kip-customize-body']) assert.equal(html.includes(`id="${id}"`), true, id);
  assert.equal(html.includes('id="study-exam-history-sheet"'), true);
  assert.equal(html.includes('id="study-exam-confirm-sheet"'), true);
  assert.equal(html.includes('id="btn-study-exam-history"'), true);
  assert.equal(html.includes('id="btn-exam-focus-history"'), true);
  assert.equal(appJs.includes('openExamHistoryModal'), true);
  assert.equal(appJs.includes('openExamConfirmModal'), true);

  // 2. The arcade lives in the Kip's Break Arcade addon
  assert.equal(html.includes('arcade-sheet'), false);
  assert.equal(css.includes('.arcade-'), false);
});

test('Strict Study Hub MCP schemas (no silent drops)', async () => {
  // Study Hub MCP strict schema & round-trip checks
  const { createPolykitMcpServer } = require(path.join(REPO_ROOT, 'src', 'mcp', 'mcpServer.js'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-mcp-strict-'));
  try {
    const srv = createPolykitMcpServer({ client: { isAuthenticated: true, reloadConfig: () => {} }, dataDir: tmp });
    const tools = srv._registeredTools;

    // 1) Reject misnamed/camelCase fields instead of silently stripping them
    const badRes = await tools.polykit_study_decks.handler(
      { action: 'create',
        title: 'Strict Reject Test',
        course_code: 'IT6011',
        cards: [
          {
            type: 'cloze',
            prompt: 'Fill blank',
            template_text: 'Use {{1}} here',
            blanks: [{ index: 1, kind: 'shortanswer', answer: 'TLS' }],
          },
        ],
      },
      {}
    );
    const badJson = JSON.parse(badRes.content[0].text);
    assert.ok(badJson.error && /template_text/i.test(badJson.error) && /template/i.test(badJson.error));

    const camelRes = await tools.polykit_study_decks.handler(
      { action: 'create',
        title: 'CamelCase Reject Test',
        course_code: 'IT6011',
        cards: [{ type: 'flashcard', prompt: 'Q?', answerText: 'A!' }],
      },
      {}
    );
    const camelJson = JSON.parse(camelRes.content[0].text);
    assert.ok(camelJson.error && /answerText/i.test(camelJson.error) && /answer_text/i.test(camelJson.error));

    // 2) Valid truefalse populates options + correctIndices cleanly
    const okRes = await tools.polykit_study_decks.handler(
      { action: 'create',
        title: 'Valid Cloze & TF',
        course_code: 'IT6011',
        cards: [
          { type: 'truefalse', prompt: 'HTTPS encrypts payloads.', answer_text: 'True' },
          {
            type: 'cloze',
            prompt: 'Ports',
            template: 'HTTPS uses {{1}}.',
            blanks: [{ index: 1, kind: 'numerical', answer: '443' }],
          },
        ],
      },
      {}
    );
    const okJson = JSON.parse(okRes.content[0].text);
    assert.equal(okJson.success, true);

    const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'study_decks.json'), 'utf8'));
    const deck = saved.decks.find((d) => d.id === okJson.deck.id);
    assert.deepEqual(deck.cards[0].options, ['True', 'False']);
    assert.deepEqual(deck.cards[0].correctIndices, [0]);
    assert.equal(deck.cards[1].template, 'HTTPS uses {{1}}.');
    assert.equal(deck.cards[1].blanks[0].answer, '443');

    // 3) update_card with bad field is rejected too
    const badUpd = await tools.polykit_study_decks.handler(
      {
        deck_id: deck.id,
        action: 'update_card',
        card_id: deck.cards[1].id,
        card: { type: 'mcq', prompt: 'Pick one', options: ['A', 'B'], correctIndices: [0] },
      },
      {}
    );
    const badUpdJson = JSON.parse(badUpd.content[0].text);
    assert.ok(badUpdJson.error && /correctIndices/i.test(badUpdJson.error));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
