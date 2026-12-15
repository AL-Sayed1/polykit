'use strict';
// Stage K6: arcade tuning tables, runner fairness and Kip-level game locks.
const test = require('node:test');
const assert = require('node:assert/strict');

const arcade = require('../../src/renderer/kipArcade');
const companion = require('../../src/renderer/deskCompanion');

const T = arcade.LATE_TUNING;
const ACTIONS = [{}, { jumpPressed: true }, { jumpReleased: true }, { down: true }];

// Depth-first search over every frame-by-frame input: true when some sequence clears all obstacles.
function canClear(obstacles, speed) {
  const dead = new Set();
  const walk = (kip, frame) => {
    const live = obstacles.map((o) => ({ ...o, x: o.x - (speed + o.speedOffset) * frame }));
    if (live.every((o) => o.x + o.width < arcade.KIP_BOX.x)) return true;
    const key = `${frame}|${kip.rise}|${kip.vy.toFixed(2)}|${kip.jumping}|${kip.speedDrop}|${kip.reachedMin}|${kip.buffered}`;
    if (dead.has(key)) return false;
    const next = obstacles.map((o) => ({ ...o, x: o.x - (speed + o.speedOffset) * (frame + 1) }));
    for (const input of ACTIONS) {
      const k = { ...kip };
      arcade.stepLateKip(k, input, speed);
      if (next.some((o) => arcade.lateKipHits(k, o))) continue;
      if (walk(k, frame + 1)) return true;
    }
    dead.add(key);
    return false;
  };
  return walk(arcade.createLateKip(), 0);
}

function variantsAt(speed) {
  const out = [];
  for (const [kind, spec] of Object.entries(arcade.OBSTACLE_TYPES)) {
    if (speed < spec.minSpeed || kind === 'warn_sign') continue;
    for (let size = 1; size <= 3; size++) {
      if (size > 1 && !(speed > spec.multipleSpeed)) continue;
      for (const base of spec.bases || [0]) {
        for (const speedOffset of spec.speedOffset ? [-spec.speedOffset, spec.speedOffset] : [0]) {
          out.push({ kind, type: spec.type, size, width: spec.w * size, height: spec.h, base, speedOffset });
        }
      }
    }
  }
  return out;
}

test('Late to Lecture uses the endless-runner pace table', () => {
  assert.deepEqual({ ...T.speeds.normal }, { start: 6, max: 13, accel: 0.001 });
  assert.equal(T.GRAVITY, 0.6);
  assert.equal(T.JUMP_VELOCITY, 10);
  assert.equal(T.GAP_COEFFICIENT, 0.6);
  assert.equal(T.MAX_GAP_COEFFICIENT, 1.5);
  assert.equal(T.CLEAR_FRAMES, 180);
  assert.equal(T.SCORE_COEFFICIENT, 0.025);
  assert.equal(T.WORLD_W, 600);
  assert.equal(arcade.computeLateLectureMinFairGap(6, 'books'), Math.round(17 * 6 + 72));
  assert.equal(arcade.computeLateLectureMinFairGap(13, 'tall_stack', 3), Math.round(75 * 13 + 72));
});

test('Late to Lecture jump arc: full hold is higher than a tap, and landing is exact', () => {
  const peak = (releaseAt) => {
    const k = arcade.createLateKip();
    let top = 0;
    for (let f = 0; f < 80; f++) {
      arcade.stepLateKip(k, { jumpPressed: f === 0, jumpReleased: f === releaseAt }, 6);
      top = Math.max(top, k.rise);
    }
    assert.equal(k.jumping, false);
    assert.equal(k.rise, 0);
    return top;
  };
  assert.ok(peak(-1) > 75 && peak(-1) < 100);
  assert.ok(peak(4) < peak(-1));
});

test('Late to Lecture director: no third repeat, flyers only at speed, groups only when fast enough', () => {
  let i = 0;
  const rng = () => ((i += 1) * 0.6180339887) % 1;
  const history = [];
  for (let n = 0; n < 600; n++) {
    const speed = 6 + (n % 8);
    const item = arcade.generateLateLecturePattern({ speed, rng, history }).items[0];
    assert.ok(!(history[0] === item.type && history[1] === item.type), 'same obstacle type three times in a row');
    if (item.type === 'flyer') assert.ok(speed >= 8.5);
    if (item.size > 1) assert.ok(speed > arcade.OBSTACLE_TYPES[item.kind].multipleSpeed);
    const min = arcade.computeLateLectureMinFairGap(speed, item.kind, item.size);
    assert.ok(item.gapAfter >= min && item.gapAfter <= Math.round(min * 1.5));
    history.unshift(item.type);
    history.length = Math.min(history.length, 2);
  }
});

test('Late to Lecture fairness: every obstacle pair at minimum gap is clearable up to top speed', () => {
  for (const speed of [6, 8.5, 13]) {
    for (const a of variantsAt(speed)) {
      for (const b of variantsAt(speed)) {
        const first = { ...a, x: 260 };
        const gap = arcade.computeLateLectureMinFairGap(speed, a.kind, a.size);
        const second = { ...b, x: first.x + first.width + gap };
        assert.ok(canClear([first, second], speed), `unclearable at ${speed}: ${a.kind}x${a.size}@${a.base} then ${b.kind}x${b.size}@${b.base}`);
      }
    }
  }
});

test('Cup, signal, coffee and lo-fi tuning curves', () => {
  for (const diff of arcade.DIFFICULTIES) {
    let prev = arcade.getCupShuffleRoundPlan(1, diff);
    for (let r = 2; r <= 30; r++) {
      const plan = arcade.getCupShuffleRoundPlan(r, diff);
      assert.ok(plan.swaps >= prev.swaps && plan.swapMs <= prev.swapMs && plan.cups >= prev.cups);
      assert.ok(plan.swapMs >= arcade.CUP_TUNING[diff].floorMs && plan.swaps <= arcade.CUP_TUNING[diff].maxSwaps);
      prev = plan;
    }
    assert.ok(arcade.getSignalTimeBonus(5, diff) > arcade.getSignalTimeBonus(3, diff));
    const chart = arcade.generateLofiChart(diff);
    assert.ok(chart.notes.every((n) => n.hitMs % 325 === 0 && n.holdMs % 325 === 0), `${diff} notes off the beat grid`);
    for (let n = 1; n < chart.notes.length; n++) {
      assert.ok(chart.notes[n].hitMs > chart.notes[n - 1].hitMs + chart.notes[n - 1].holdMs);
    }
  }
  assert.equal(arcade.pickCoffeeSpawnTier(0, () => 0.99), 0);
  assert.equal(arcade.pickCoffeeSpawnTier(3, () => 0.99), 1);
  assert.equal(arcade.pickCoffeeSpawnTier(20, () => 0.999), 3);
  assert.equal(arcade.COFFEE_TUNING.physics.normal.overflowFrames, 150);
});

test('Lo-Fi songs vary bar to bar and between runs, and stay playable', () => {
  const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const HALF = arcade.LOFI_TUNING.BEAT_MS / 2;
  for (const cells of Object.values(arcade.LOFI_CELLS)) {
    for (const cell of [...cells.tap, ...cells.hold]) {
      assert.match(cell, /^(?:x|o=+|\.)*\.$/, `${cell} is eight slots ending on a rest`);
      assert.equal(cell.length, 8, cell);
    }
  }
  const perSecond = {};
  for (const [diff, mode] of [['easy', 'timed'], ['normal', 'timed'], ['hard', 'timed'], ['normal', 'strikes'], ['normal', 'hardcore']]) {
    for (let seed = 1; seed <= 40; seed++) {
      const chart = arcade.generateLofiChart(diff, { playMode: mode, rng: seeded(seed * 97) });
      const { notes, lanes } = chart;
      const bars = new Map();
      for (const n of notes) {
        const bar = Math.floor((n.hitMs - 1300) / (HALF * 8));
        bars.set(bar, `${bars.get(bar) || ''}${(n.hitMs - 1300) / HALF - bar * 8}:${n.lane}/${n.holdMs} `);
      }
      assert.ok(new Set(bars.values()).size >= bars.size * 0.8, `${diff} ${mode} seed ${seed} repeats bars`);
      for (let i = 1; i < notes.length; i++) {
        const gap = (notes[i].hitMs - notes[i - 1].hitMs) / HALF;
        assert.ok(gap >= (diff === 'easy' ? 2 : 1), `${diff} notes too close`);
        if (gap === 1) assert.ok(Math.abs(notes[i].lane - notes[i - 1].lane) <= 1, 'quick notes stay on neighbouring lanes');
        if (i > 1) assert.ok(!(notes[i].lane === notes[i - 1].lane && notes[i].lane === notes[i - 2].lane), 'one lane three times running');
      }
      for (let lane = 0; lane < lanes; lane++) {
        const share = notes.filter((n) => n.lane === lane).length / notes.length;
        assert.ok(share >= 0.6 / lanes && share <= 1.5 / lanes, `${diff} lane ${lane} carries ${Math.round(share * 100)}%`);
      }
      if (mode === 'timed') {
        assert.ok(notes.every((n) => n.hitMs + n.holdMs <= 43800));
        perSecond[diff] = (perSecond[diff] || 0) + notes.length / 42 / 40;
      }
    }
  }
  assert.ok(perSecond.easy < perSecond.normal && perSecond.normal < perSecond.hard, JSON.stringify(perSecond));
  assert.ok(perSecond.easy <= 1.4 && perSecond.hard <= 2.4, JSON.stringify(perSecond));
  const song = (seed) => arcade.generateLofiChart('normal', { rng: seeded(seed) }).notes.map((n) => `${n.hitMs}:${n.lane}`).join();
  assert.notEqual(song(5), song(6));
});

test('Signal puzzle keeps getting harder and the clock stays tight', () => {
  const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const diff of arcade.DIFFICULTIES) {
    let prevCells = 0;
    let prevPath = 0;
    for (let board = 0; board < 12; board++) {
      const { rows, cols } = arcade.getCircuitGridSizeForBoard(board, diff);
      const path = arcade.getCircuitMinPath(board, diff);
      assert.ok(rows * cols >= prevCells && path >= prevPath, `${diff} board ${board} got easier`);
      prevCells = rows * cols;
      prevPath = path;
      assert.ok(arcade.getSignalTimeBonus(cols, diff, board + 2) <= arcade.getSignalTimeBonus(cols, diff, board));
      assert.ok(arcade.getSignalTimeBonus(cols, diff, board) < arcade.SIGNAL_TUNING[diff].startSec * 0.5);
      for (let seed = 1; seed <= 15; seed++) {
        const grid = arcade.generateCircuitPuzzle(rows, cols, seeded(seed * 53 + board), path);
        assert.equal(arcade.evaluateCircuitPower(grid).solved, false);
        const solved = grid.map((row) => row.map((t) => ({ ...t, rot: t.onPath ? t.solvedRot : t.rot })));
        assert.equal(arcade.evaluateCircuitPower(solved).solved, true);
        const used = grid.flat().filter((t) => t.onPath).length;
        assert.ok(used >= path - 4, `${diff} board ${board}: path ${used}, wanted about ${path}`);
      }
    }
    assert.ok(prevPath >= arcade.getCircuitMinPath(0, diff) + 6, `${diff} paths barely grow`);
  }
  assert.ok(arcade.SIGNAL_TUNING.normal.startSec <= 35);
});

test('Lo-Fi endless runs speed up gradually; timed runs stay steady', () => {
  const { ramp } = arcade.LOFI_TUNING;
  assert.deepEqual(arcade.getLofiClock(90000, null), { songMs: 90000, rate: 1 });
  for (const [diff, profile] of Object.entries(ramp)) {
    let prev = arcade.getLofiClock(0, profile);
    for (let t = 250; t <= 420000; t += 250) {
      const now = arcade.getLofiClock(t, profile);
      assert.ok(now.rate >= prev.rate && now.rate - prev.rate < 0.002, `${diff} jumps at ${t}`);
      assert.ok(Math.abs(now.songMs - prev.songMs - 250 * (now.rate + prev.rate) / 2) < 1.5, `${diff} song position jumps at ${t}`);
      prev = now;
    }
    assert.equal(prev.rate, profile.max);
    assert.equal(arcade.getLofiClock(profile.graceMs, profile).rate, 1);
  }
  assert.ok(ramp.easy.max < ramp.normal.max && ramp.normal.max < ramp.hard.max && ramp.hard.max < ramp.hardcore.max);
  assert.ok(ramp.hardcore.graceMs < ramp.hard.graceMs);

  // later bars of an endless chart are busier than the opening ones; a timed chart does not escalate
  const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const diff of ['easy', 'normal', 'hard', 'hardcore']) {
    let early = 0;
    let late = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const chart = arcade.generateLofiChart(diff, { playMode: 'strikes', rng: seeded(seed * 71) });
      const notes = [...chart.notes];
      arcade.extendLofiNotes(notes, chart.cursor.nextStep, chart.cursor.nextMs, 230000, chart.lanes, chart.effDiff, chart.cursor.state);
      early += notes.filter((n) => n.hitMs >= 20000 && n.hitMs < 60000).length / 40;
      late += notes.filter((n) => n.hitMs >= 180000 && n.hitMs < 220000).length / 40;
    }
    assert.ok(late > early * 1.05, `${diff}: ${late.toFixed(1)} vs ${early.toFixed(1)}`);
  }

  assert.deepEqual(Object.keys(arcade.GAME_CONFIGS.lofi_tapper.difficulties), ['easy', 'normal', 'hard', 'hardcore']);
  assert.equal(arcade.getScoreKeyForPrefs('lofi_tapper', { difficulty: 'hardcore' }), 'hardcore');
  assert.equal(arcade.getScoreKeyForPrefs('lofi_tapper', { difficulty: 'normal', playMode: 'strikes' }), 'normal_strikes');
  assert.equal(arcade.getScoreKeyForPrefs('late_lecture', { difficulty: 'hardcore' }), 'normal');
  assert.equal(arcade.generateLofiChart('hardcore').maxLives, 1);
  assert.deepEqual(Object.values(arcade.LOFI_KEY_LAYOUTS).map((k) => k.join('')), ['ASDF', 'DFJK']);
});

test('Game locks: level table, random break pick and level-up dialogue agree', () => {
  const ids = arcade.GAMES.map((g) => g.id);
  const openAt = (lv) => ids.filter((id) => arcade.isGameUnlocked(id, lv));
  assert.deepEqual(openAt(1), ['coffee_drop', 'cup_shuffle', 'late_lecture']);
  assert.deepEqual(openAt(4), ['coffee_drop', 'cup_shuffle', 'late_lecture', 'lofi_tapper']);
  assert.deepEqual(openAt(7), ids);
  for (let r = 0; r < 1; r += 0.05) assert.ok(openAt(1).includes(arcade.pickRandomGameId(() => r, 1)));

  const gameRewards = companion.LEVEL_UNLOCKS.filter((u) => u.category === 'game');
  assert.deepEqual(Object.fromEntries(gameRewards.map((u) => [u.id, u.level])), { ...arcade.GAME_UNLOCK_LEVELS });
  for (const reward of gameRewards) {
    const line = companion.buildLevelUpDialogue(reward.level, companion.getNewlyUnlockedPerks(reward.level - 1, reward.level), () => 0.4);
    assert.ok(line.includes(reward.name), line);
    assert.equal(/[\u2014\u2013]/.test(line), false);
  }
});

function fakeHost() {
  return { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
}

test('free-play menu shows ??? for locked games and cannot launch them', () => {
  const host = fakeHost();
  let level = 1;
  const ctl = arcade.createArcadeController({ hostEl: host, getCompanionContext: () => ({ level, custom: {} }) });

  ctl.openMenu();
  assert.equal(host.innerHTML.match(/\?\?\?/g).length, 2);
  for (const hidden of ['Lo-Fi', 'Untangle', 'data-arcade-pick="lofi_tapper"', 'data-arcade-pick="signal_untangle"']) {
    assert.equal(host.innerHTML.includes(hidden), false, `locked menu leaks ${hidden}`);
  }
  ctl.launchGame('lofi_tapper', { mode: 'free', skipIntro: true });
  assert.ok(host.innerHTML.includes('???'), 'locked free-play launch falls back to the menu');
  ctl.launchGame('signal_untangle', { mode: 'pomodoro', skipIntro: true });
  assert.notEqual(ctl.getCurrentState().currentGameId, 'signal_untangle');

  level = 7;
  ctl.openMenu();
  assert.equal(host.innerHTML.includes('???'), false);
  assert.ok(host.innerHTML.includes('data-arcade-pick="signal_untangle"'));
  ctl.destroy();
});
