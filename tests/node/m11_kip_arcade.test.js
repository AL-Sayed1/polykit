const test = require('node:test');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('node:fs');
const path = require('node:path');

const kipArcade = require('../../src/renderer/kipArcade');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

test('PolyKitArcade exposes 5 curated games, Coffee Drop tiers, and zero em/en dashes', () => {
  assert.equal(kipArcade.GAMES.length, 5);
  assert.deepEqual(
    kipArcade.GAMES.map((g) => g.id),
    ['coffee_drop', 'cup_shuffle', 'signal_untangle', 'late_lecture', 'lofi_tapper']
  );

  assert.equal(kipArcade.COFFEE_TIERS.length, 8);
  assert.equal(kipArcade.COFFEE_TIERS[0].name, 'Coffee Bean');
  assert.equal(kipArcade.COFFEE_TIERS[kipArcade.COFFEE_TIERS.length - 1].name, 'Golden Grad Cap');
  assert.equal(typeof kipArcade.drawCoffeeObject, 'function');
  assert.deepEqual(kipArcade.DIFFICULTIES, ['easy', 'normal', 'hard']);
  for (const g of kipArcade.GAMES) {
    assert.ok(kipArcade.COFFEE_TIERS.every((t) => typeof t.asset === 'string' && t.asset.endsWith('.png')));
    const cfg = kipArcade.GAME_CONFIGS[g.id];
    assert.ok(cfg, `Missing GAME_CONFIGS entry for ${g.id}`);
    assert.ok(cfg.difficulties.easy && cfg.difficulties.normal && cfg.difficulties.hard);
    assert.equal(cfg.options.length >= 2, true, `Expected at least 2 customization options for ${g.id}`);
    const breakQuips = kipArcade.BREAK_OVER_QUIPS[g.id];
    assert.ok(Array.isArray(breakQuips) && breakQuips.length >= 5, `Expected >= 5 break-over dialogues for ${g.id}`);
  }
  for (const t of kipArcade.COFFEE_TIERS) {
    const assetAbs = path.resolve(REPO_ROOT, 'src', 'renderer', t.asset);
    assert.equal(fs.existsSync(assetAbs), true, `Missing Coffee Drop PNG sprite: ${assetAbs}`);
    const hdr = fs.readFileSync(assetAbs).subarray(0, 4);
    assert.deepEqual([...hdr], [0x89, 0x50, 0x4e, 0x47], `Expected valid PNG header for ${assetAbs}`);
  }

  const audit = kipArcade.getArcadeTextAudit();
  assert.equal(audit.totalTexts >= 95, true);
  assert.equal(audit.emDashCount, 0, 'Arcade titles, menus, hints, and Kip dialogues must contain zero em/en dashes');

  const picked = new Set([0, 0.21, 0.45, 0.65, 0.95].map((r) => kipArcade.pickRandomGameId(() => r)));
  assert.equal(picked.size, 5);
});

test('PolyKitArcade progressive difficulty scaling across Cup Shuffle, Signal Puzzle, and Lo-Fi Tapper', () => {
  // 1. Espresso Cup Shuffle scales cup counts 3 -> 4 -> 5
  assert.equal(kipArcade.getCupCountForRound(1), 3);
  assert.equal(kipArcade.getCupCountForRound(2), 3);
  assert.equal(kipArcade.getCupCountForRound(3), 4);
  assert.equal(kipArcade.getCupCountForRound(5), 4);
  assert.equal(kipArcade.getCupCountForRound(6), 5);

  // 2. Untangle Kip's Signal scales 3x3 -> 4x4 -> 5x5 and every board is solvable
  assert.deepEqual(kipArcade.getCircuitGridSizeForBoard(0), { rows: 3, cols: 3 });
  assert.deepEqual(kipArcade.getCircuitGridSizeForBoard(1), { rows: 4, cols: 4 });
  assert.deepEqual(kipArcade.getCircuitGridSizeForBoard(2), { rows: 5, cols: 5 });

  for (const dim of [3, 4, 5]) {
    for (let i = 0; i < 5; i++) {
      const grid = kipArcade.generateCircuitPuzzle(dim, dim);
      assert.equal(grid.length, dim);
      assert.equal(grid[0].length, dim);
      assert.equal(kipArcade.evaluateCircuitPower(grid).solved, false);
      for (let r = 0; r < dim; r++) {
        for (let c = 0; c < dim; c++) {
          if (grid[r][c].onPath) grid[r][c].rot = grid[r][c].solvedRot;
        }
      }
      const solvedEval = kipArcade.evaluateCircuitPower(grid);
      assert.equal(solvedEval.solved, true, `Failed solvability for ${dim}x${dim}`);
      const midR = Math.floor(dim / 2);
      assert.equal(solvedEval.poweredCells.has(`${midR},0`), true);
      assert.equal(solvedEval.poweredCells.has(`${midR},${dim - 1}`), true);
    }
  }

  // 3. Lo-Fi Beat Tapper fixes single-lane bug (uses all 3 lanes), graceful timing, plus 3-Strike & Hardcore 4-lane 1-life
  const chart = kipArcade.generateLofiChart();
  assert.equal(chart.lanes, 3);
  assert.ok(chart.durationMs >= 40000);
  assert.ok(chart.approachMs >= 1300);
  assert.ok(chart.goodMs >= 135 && chart.goodMs <= 180, 'Lo-Fi windows sit in the usual rhythm-game range');
  assert.equal(new Set(chart.notes.map((n) => n.lane)).size, 3, '3-lane Lo-Fi chart must spread notes across all 3 lanes');
  const earlyNotes = chart.notes.filter((n) => n.hitMs < 13000);
  const holdNotes = chart.notes.filter((n) => n.holdMs > 0);
  assert.ok(earlyNotes.length >= 10);
  assert.equal(earlyNotes.every((n) => n.holdMs === 0), true, 'Early warm-up should contain only gentle single taps');
  assert.ok(holdNotes.length >= 8, 'Lo-Fi chart must include Hold Notes');

  const strikeChart = kipArcade.generateLofiChart('normal', { playMode: 'strikes' });
  assert.equal(strikeChart.endless, true);
  assert.equal(strikeChart.maxLives, 3);
  assert.equal(strikeChart.lanes, 3);

  const hardcoreChart = kipArcade.generateLofiChart('normal', { playMode: 'hardcore' });
  assert.equal(hardcoreChart.endless, true);
  assert.equal(hardcoreChart.maxLives, 1);
  assert.equal(hardcoreChart.lanes, 4);
  assert.equal(new Set(hardcoreChart.notes.map((n) => n.lane)).size, 4, 'Hardcore Lo-Fi chart must spread notes across all 4 lanes');

  const hardChart = kipArcade.generateLofiChart('hard', { noteSpeed: 'brisk' });
  assert.equal(hardChart.lanes, 4);
  assert.equal(hardChart.notes.some((n) => n.lane === 3), true, 'Hard Lo-Fi chart must utilize 4th lane');
  assert.ok(hardChart.perfectMs < chart.perfectMs, 'Hard difficulty should have tighter hit timing');
  assert.equal(kipArcade.getCupCountForRound(1, 'easy'), 3);
  assert.equal(kipArcade.getCupCountForRound(1, 'hard'), 4);
  assert.deepEqual(kipArcade.getCircuitGridSizeForBoard(0, 'hard'), { rows: 4, cols: 4 });
});

test('PolyKitArcade tracks per-difficulty high scores, game prefs, and awards Kip XP bonuses', () => {
  const store = new Map();
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  try {
    const first = kipArcade.recordGameResult('cup_shuffle', 120, 'normal');
    assert.equal(first.highScore, 120);
    assert.equal(first.isNewBest, true);
    assert.equal(first.xpAwarded >= 20, true);

    const lower = kipArcade.recordGameResult('cup_shuffle', 60, 'normal');
    assert.equal(lower.highScore, 120);
    assert.equal(lower.isNewBest, false);
    assert.equal(lower.xpAwarded >= 12, true);

    const higher = kipArcade.recordGameResult('cup_shuffle', 240, 'normal');
    assert.equal(higher.highScore, 240);
    assert.equal(higher.isNewBest, true);

    const hardRes = kipArcade.recordGameResult('cup_shuffle', 95, 'hard');
    assert.equal(hardRes.highScore, 95);
    assert.equal(hardRes.isNewBest, true);
    assert.equal(kipArcade.getHighScoreForDifficulty('cup_shuffle', 'normal'), 240);
    assert.equal(kipArcade.getHighScoreForDifficulty('cup_shuffle', 'hard'), 95);

    kipArcade.saveGamePrefs('lofi_tapper', { difficulty: 'hard', noteSpeed: 'brisk' });
    const lofiPrefs = kipArcade.getGamePrefs('lofi_tapper');
    assert.equal(lofiPrefs.difficulty, 'hard');
    assert.equal(lofiPrefs.noteSpeed, 'brisk');

    const loaded = kipArcade.loadArcadeStats();
    assert.equal(loaded.highScores.cup_shuffle, 240);
    assert.equal(loaded.plays.cup_shuffle, 4);
    assert.equal(loaded.totalXpEarned, first.xpAwarded + lower.xpAwarded + higher.xpAwarded + hardRes.xpAwarded);
  } finally {
    if (prevLS === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevLS;
  }
});

test('Renderer contracts: Pomodoro UX redesign, Kip CRT zoom-in, break lock, and free-play arcade menu', () => {
  const html = readSourceGroup('html');
  const css = readSourceGroup('styles');
  const appJs = readSourceGroup('renderer');
  const arcadeJs = readSourceGroup('arcade');

  // 1. Redesigned Pomodoro modal: clear Start Focus + Cancel (no confusing Done button), Start Focus at top
  assert.equal(html.includes('id="btn-pomo-save-close"'), false);
  assert.equal(html.includes('id="btn-pomo-cancel"'), true);
  assert.equal(html.includes('id="btn-pomo-footer-start"'), true);
  const heroControlsMatch = html.match(/class="pomo-hero-controls"[\s\S]*?<\/div>\s*<\/div>/);
  assert.ok(heroControlsMatch);
  assert.ok(
    heroControlsMatch[0].indexOf('id="btn-pomo-start"') < heroControlsMatch[0].indexOf('id="pomo-session-label"'),
    'Start Focus button should appear at the top of Pomodoro hero controls'
  );
  assert.equal(appJs.includes('startAndClosePomodoro'), true);

  // 2. HTML script & DOM hooks + Fullscreen slower Kip CRT Zoom-In + Auto-split Break Button
  assert.equal(html.includes('./kipArcade.js'), true);
  assert.equal(html.includes('id="btn-kip-play-break-game"'), true);
  assert.equal(html.includes('id="pomo-break-arcade-banner"'), true);
  assert.equal(html.includes('id="btn-pomo-play-break-game"'), true);
  assert.equal(html.includes('id="toolbar-pomo-group"'), true);
  assert.equal(html.includes('id="btn-topbar-break-game"'), true);
  assert.equal(html.includes('id="arcade-sheet"'), true);
  assert.equal(html.includes('id="arcade-cabinet-host"'), true);
  assert.equal(arcadeJs.includes('arcade-kip-zoom-overlay'), true);
  assert.equal(arcadeJs.includes('buildCompanionSceneSvg'), true);
  assert.equal(arcadeJs.includes('arcade-game-menu'), true);
  assert.equal(css.includes('@keyframes kip-screen-zoom'), true);
  assert.equal(css.includes('1550ms'), true);
  assert.equal(css.includes('.toolbar-pomo-group.is-split'), true);

  // 2b. Study Hub AI Populate prompt button replaces redundant + Pull Quizzes button
  assert.equal(html.includes('id="btn-study-deck-pull-quizzes"'), false);
  assert.equal(html.includes('id="btn-study-ai-prompt"'), true);
  assert.equal(appJs.includes('buildStudyDeckAiPrompt'), true);
  assert.equal(appJs.includes('polykit_study_decks'), true);

  // 3. Pomodoro lock & no switching in pomodoro mode + topbar split trigger
  assert.equal(appJs.includes('breakGameUnlocked'), true);
  assert.equal(appJs.includes('assignedBreakGameId'), true);
  assert.equal(appJs.includes('openPomodoroBreakGame'), true);
  assert.equal(appJs.includes('btn-topbar-break-game'), true);
  assert.equal(appJs.includes("ctrl.launchGame(p.assignedBreakGameId, { mode: 'pomodoro' })"), true);
  assert.equal(arcadeJs.includes("currentMode === 'free' ? '<button type=\"button\" class=\"btn btn-sm\" id=\"btn-arcade-menu\">Arcade Menu</button>' : ''"), true);

  // 4. Free-play arcade menu (opened from Kip's utilities or an addon) + Kip XP integration
  assert.equal(appJs.includes('openArcadeMenu'), true);
  assert.equal(appJs.includes('totalXpEarned'), true);
  assert.equal(css.includes('.arcade-crt-shell'), true);
  assert.equal(css.includes('.arcade-circuit-board'), true);

  // 5. Fullscreen mode, pause overlay, bespoke start heroes, mystery Coffee Drop, Runner rebalance & Break-Over dialogue
  assert.equal(appJs.includes('setArcadeFullscreen'), true);
  assert.equal(appJs.includes('notifyBreakOver'), true);
  assert.equal(css.includes('body.arcade-fullscreen'), true);
  assert.equal(arcadeJs.includes('id="arcade-pause-overlay"'), true);
  assert.equal(arcadeJs.includes('id="btn-arcade-pause"'), true);
  assert.equal(arcadeJs.includes('id="btn-arcade-resume"'), true);
  assert.equal(arcadeJs.includes('buildGameMenuHero'), true);
  assert.equal(arcadeJs.includes('is-theme-${meta.id}'), true);
  assert.equal(arcadeJs.includes('arcade-coffee-discoveries'), true);
  assert.equal(arcadeJs.includes('MERGE CHAIN'), false, 'Coffee Drop must not spoil the full merge chain upfront');
  assert.equal(arcadeJs.includes('tall_stack'), true);
  assert.equal(arcadeJs.includes('paper_plane'), true);
  assert.equal(arcadeJs.includes('pickNextSpawnTier'), true);
  assert.ok(kipArcade.COFFEE_TIERS[0].radius >= 15 && kipArcade.COFFEE_TIERS[7].radius >= 70, 'Coffee Drop sprites must fill the narrower tank so spamming cannot win effortlessly');
});
