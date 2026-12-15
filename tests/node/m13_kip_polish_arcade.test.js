const test = require('node:test');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const deskCompanion = require('../../src/renderer/deskCompanion');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

test('Kip companion: idPrefix avoids SVG defs ID collision, phosphor tint & accessories render cleanly', () => {
  const defaultSvg = deskCompanion.buildCompanionSceneSvg({
    mood: 'pomodoro_focus',
    vibe: 'study',
    lampOn: true,
    weather: 'rain',
    level: 18,
    phosphorTheme: 'mint',
    accessories: { glasses: true, headphones: true, grad_cap: true },
  });
  const zoomSvg = deskCompanion.buildCompanionSceneSvg({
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
  const mintFace = deskCompanion.buildScreenFaceContent('due_study', { phosphorTheme: 'mint' });
  assert.equal(mintFace.includes('#7CF2B8'), true);
});

test('Kip companion level-up unlocks, zero-em-dash level-up dialogue, customization & celebration pool', () => {
  const stats = deskCompanion.getMessageCatalogStats();
  assert.equal(stats.emDashCount, 0, 'All Kip templates must contain zero em/en dashes');
  assert.equal(deskCompanion.CELEBRATION_ANIMATIONS.length >= 4, true);
  assert.equal(deskCompanion.LEVEL_UNLOCKS.length >= 15, true);
  assert.equal(Object.keys(deskCompanion.PHOSPHOR_THEMES).length, 5);
  assert.equal(Object.keys(deskCompanion.KIP_ACCESSORIES).length, 3);

  // Level-up dialogue mentions newly unlocked perks, spaces unlocks across Lv 2-18, and contains zero em/en dashes
  for (let lv = 2; lv <= 18; lv += 1) {
    const newly = deskCompanion.getNewlyUnlockedPerks(lv - 1, lv);
    assert.equal(newly.length >= 1 && newly.length <= 2, true, `Expected 1-2 spaced unlocks at level ${lv}, got ${newly.length}`);
    const line = deskCompanion.buildLevelUpDialogue(lv, newly, () => 0.3);
    assert.equal(/[\u2014\u2013]/.test(line), false, `Em/en dash in level-up line: ${line}`);
    assert.equal(line.includes(String(lv)), true);
    assert.equal(line.includes(newly[0].name), true, `Expected level-up line to name unlock ${newly[0].name}`);
  }

  // Special dressing & customize dialogues
  for (const [ev, det] of [
    ['welcome', { level: 5 }],
    ['theme', { id: 'mint', level: 5 }],
    ['accessory_on', { id: 'glasses', level: 5 }],
    ['accessory_off', { id: 'headphones', level: 10 }],
    ['scene', { id: 'shooting_stars', level: 8 }],
    ['poke', { level: 9 }],
    ['reset', { level: 6 }],
  ]) {
    const d = deskCompanion.buildCustomizeDialogue(ev, det, () => 0.25);
    assert.equal(typeof d === 'string' && d.length > 10, true, `Missing customize dialogue for ${ev}`);
    assert.equal(/[\u2014\u2013]/.test(d), false, `Em/en dash in customize line: ${d}`);
  }

  // Celebrations rotate across entire pool
  const celPicks = new Set([0.05, 0.3, 0.6, 0.9].map((r) => deskCompanion.pickRandomCelebration(() => r)));
  assert.equal(celPicks.size, deskCompanion.CELEBRATION_ANIMATIONS.length);

  // Customization persistence gates locked items by level
  const store = new Map();
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  try {
    const lv2 = deskCompanion.saveKipCustomization(
      { phosphorTheme: 'ice', accessories: { glasses: true, grad_cap: true } },
      2
    );
    assert.equal(lv2.phosphorTheme, 'amber', 'Ice phosphor (Lv 11) must not equip at Lv 2');
    assert.equal(lv2.accessories.glasses, false, 'Glasses (Lv 4) must not equip at Lv 2');
    assert.equal('arcadeFlair' in lv2, false, 'no arcade frame setting left in Kip customization');

    const lv18 = deskCompanion.saveKipCustomization(
      { phosphorTheme: 'ice', accessories: { glasses: true, grad_cap: true } },
      18
    );
    assert.equal(lv18.phosphorTheme, 'ice');
    assert.equal(lv18.accessories.glasses, true);
    assert.equal(lv18.accessories.grad_cap, true);

    // Fields Kip's customization does not know (an older PolyKit's arcade frame) are kept on save.
    const companionStorage = require('../../src/renderer/core/companionStorage.js');
    companionStorage.set('custom', { ...companionStorage.get('custom'), arcadeFlair: 'starlight' });
    deskCompanion.saveKipCustomization({ windowScene: 'auto' }, 18);
    assert.equal(companionStorage.get('custom').arcadeFlair, 'starlight');
    assert.equal(companionStorage.get('custom').phosphorTheme, 'ice');
  } finally {
    if (prevLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLS;
  }
});

test('Renderer & CSS contracts for ambient animation stability and celebrations; no built-in arcade', () => {
  const html = readSourceGroup('html');
  const css = readSourceGroup('styles');
  const appJs = readSourceGroup('renderer');

  // 1. Ambient animations decoupled from 1s Pomodoro / speech updates
  assert.equal(appJs.includes('companionSceneKey'), true);
  assert.equal(appJs.includes("existingSvg.querySelector('.crt-screen-content')"), true);
  assert.equal(appJs.includes('IntersectionObserver'), true);
  assert.equal(appJs.includes('triggerKipLevelUpCelebration'), true);

  // 2. Kip customizer & celebration layer + Exam History / Confirm modals
  assert.equal(html.includes('id="kip-celebration-layer"'), true);
  assert.equal(html.includes('id="btn-kip-customize"'), true);
  assert.equal(html.includes('id="kip-customize-sheet"'), true);
  assert.equal(html.includes('id="btn-kip-custom-reset"'), true);
  assert.equal(html.includes('id="study-exam-history-sheet"'), true);
  assert.equal(html.includes('id="study-exam-confirm-sheet"'), true);
  assert.equal(html.includes('id="btn-study-exam-history"'), true);
  assert.equal(html.includes('id="btn-exam-focus-history"'), true);
  assert.equal(css.includes('.kip-celebration-layer'), true);
  assert.equal(css.includes('.kip-customize-body'), true);
  assert.equal(css.includes('.kip-custom-preview-pane'), true);
  assert.equal(css.includes('.kip-custom-controls-pane'), true);
  assert.equal(css.includes('.kip-custom-chip'), true);
  assert.equal(appJs.includes('kip-custom-speech-bubble'), true);
  assert.equal(appJs.includes('openExamHistoryModal'), true);
  assert.equal(appJs.includes('openExamConfirmModal'), true);

  // 3. Kip card Customize placement; the arcade now lives in the Kip's Break Arcade addon
  assert.equal(html.includes('arcade-sheet'), false);
  assert.equal(css.includes('.arcade-'), false);
  assert.equal(html.includes('<div class="companion-xp-row">'), true);
  assert.equal(html.includes('companion-customize-btn'), true);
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
