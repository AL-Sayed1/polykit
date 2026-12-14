// Kip Break Arcade: Lo-Fi Beat Tapper (rhythm).
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});
  const { GAME_CONFIGS, GAME_QUIPS, normalizeDifficulty, getLofiKeys } = inNode ? require('../catalog') : parts.catalog;
  const { registerGame } = inNode ? require('../registry') : parts.registry;
  const { drawMiniKipCanvas } = inNode ? require('../kipSprites') : parts.kipSprites;
  const { drawArt } = inNode ? require('../art') : parts.art;
  const { createLofiSong, createLofiMusic } = inNode ? require('../lofiMusic') : parts.lofiMusic;

  // TUNING (rhythm windows, in ms either side of the beat). Every note sits on the half-beat grid of
  // the 92 BPM backing pulse, so what you hear is what you tap.
  const LOFI_TUNING = Object.freeze({
    BEAT_MS: 650,
    windows: Object.freeze({
      easy: Object.freeze({ perfect: 90, good: 180 }),
      normal: Object.freeze({ perfect: 70, good: 160 }),
      hard: Object.freeze({ perfect: 50, good: 135 }),
      hardcore: Object.freeze({ perfect: 45, good: 135 }),
    }),
    approachMs: Object.freeze({ easy: 1650, normal: 1480, hard: 1350, hardcore: 1300 }),
    // Endless runs (3-Strike and Hardcore) speed up after a warm-up: the song, scroll and notes together,
    // evenly over `rampMs`, then hold at the cap. Hit windows stay the same in real milliseconds.
    ramp: Object.freeze({
      easy: Object.freeze({ graceMs: 45000, rampMs: 200000, max: 1.25 }),
      normal: Object.freeze({ graceMs: 40000, rampMs: 200000, max: 1.35 }),
      hard: Object.freeze({ graceMs: 35000, rampMs: 200000, max: 1.4 }),
      hardcore: Object.freeze({ graceMs: 25000, rampMs: 180000, max: 1.55 }),
    }),
    tierBars: Object.freeze([24, 56]), // endless charts also get busier from these bars on
  });

  /** Where the song is after `elapsedMs` of play, and how fast it is running. No profile = steady. */
  function getLofiClock(elapsedMs, profile = null) {
    if (!profile || elapsedMs <= profile.graceMs) return { songMs: elapsedMs, rate: 1 };
    const boost = profile.max - 1;
    const t = elapsedMs - profile.graceMs;
    const rising = Math.min(t, profile.rampMs);
    const rate = 1 + (boost * rising) / profile.rampMs;
    const songMs = profile.graceMs + rising + (boost * rising * rising) / (2 * profile.rampMs) + (t - rising) * profile.max;
    return { songMs, rate };
  }

  // A song is a run of one-bar rhythm cells, eight half-beats each: x = tap, o = hold start,
  // = = hold continues, . = rest. Every cell ends on a rest, so bars never collide where they join.
  const LOFI_CELLS = Object.freeze({
    easy1: { tap: ['x...x...', 'x...x.x.', 'x.x...x.', 'x.....x.', '..x.x...', 'x.x.x...'], hold: ['o==...x.', 'x...o=..', 'o=..x...'] },
    easy2: { tap: ['x.x.x.x.', 'x.x...x.', 'x...x.x.', '..x.x.x.', 'x.x.x...'], hold: ['o=..x.x.', 'x.x.o=..', 'o==...x.', 'x...o=..'] },
    easy3: { tap: ['x.x.x.x.', 'x.x.x...', 'x.x...x.', '..x.x.x.'], hold: ['o=..x.x.', 'x.x.o=..', 'o=..x.x.'] },
    mid1: { tap: ['x...x...', 'x...x.x.', 'x.x...x.', '..x.x.x.', 'x..x..x.', 'x.x.x...'], hold: ['o===..x.', 'x...o==.', 'o=..x.x.'] },
    mid2: { tap: ['x.x.x.x.', 'x..x..x.', 'x...xxx.', 'xx..x.x.', 'x.x..xx.', '.x.x.xx.', 'x..xx...'], hold: ['o==.x.x.', 'x.x.o==.', 'o=..xx..', 'x..o===.'] },
    mid3: { tap: ['x.xxx.x.', 'xx.xx.x.', 'x..x.xx.', 'xxx.x.x.', '.xx.x.x.', 'x.x.xxx.', 'xx..xxx.'], hold: ['o=.xx.x.', 'x.x.o=..', 'o==.xxx.', 'xx.o==..'] },
    hard4: { tap: ['xxxx.xx.', 'x.xxxxx.', 'xx.xx.x.', 'xxx.xxx.', 'x.xx.xx.', 'xxxxx.x.'], hold: ['o=.xxxx.', 'xxx.o=..', 'o==.xxx.', 'xx.o=.x.'] },
  });

  // Intensity per bar: warm up, build, breathe, push, breathe, finale. Endless repeats from bar 8.
  const LOFI_ARC = Object.freeze([1, 1, 1, 2, 2, 2, 3, 2, 1, 3, 3, 2, 3, 3, 1, 3, 3]);
  const LOFI_POOLS = Object.freeze({
    easy: Object.freeze(['easy1', 'easy2', 'easy2']),
    normal: Object.freeze(['mid1', 'mid2', 'mid3']),
    hard: Object.freeze(['mid2', 'mid3', 'hard4']),
    hardcore: Object.freeze(['mid2', 'mid3', 'hard4']),
  });
  // Rhythm pools an endless run moves to at each tier.
  const LOFI_TIER_POOLS = Object.freeze({
    easy: Object.freeze([['easy2', 'easy3', 'easy3'], ['easy3', 'easy3', 'easy3']]),
    normal: Object.freeze([['mid2', 'mid2', 'mid3'], ['mid2', 'mid3', 'mid3']]),
    hard: Object.freeze([['mid2', 'mid3', 'hard4'], ['mid3', 'hard4', 'hard4']]),
    hardcore: Object.freeze([['mid3', 'hard4', 'hard4'], ['mid3', 'hard4', 'hard4']]),
  });
  const LOFI_SHAPES = Object.freeze(['up', 'down', 'pingpong', 'anchor', 'free', 'free']);

  function createLofiComposer(rng = Math.random) {
    return { rng, recent: [], counts: [0, 0, 0, 0], lanes: [], shape: 'free', shapeStep: 0 };
  }

  const pickFrom = (list, rng) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

  function pickLofiCell(pool, state) {
    const fresh = pool.filter((cell) => !state.recent.includes(cell));
    const cell = pickFrom(fresh.length ? fresh : pool, state.rng);
    state.recent = [...state.recent, cell].slice(-3);
    return cell;
  }

  // Lanes follow a per-bar hand shape, kept playable: quick notes only move to a neighbouring lane,
  // no lane three times running, and the least-used lanes are favoured.
  function pickLofiLane(lanes, state, quick) {
    const [prev, before] = [state.lanes[state.lanes.length - 1], state.lanes[state.lanes.length - 2]];
    const allowed = (lane) =>
      !(lane === prev && lane === before) && !(quick && prev !== undefined && Math.abs(lane - prev) > 1);
    const step = state.shapeStep++;
    const wave = step % (2 * lanes - 2);
    const zig = wave < lanes ? wave : 2 * lanes - 2 - wave;
    const wanted =
      state.shape === 'up' ? zig
        : state.shape === 'down' ? lanes - 1 - zig
          : state.shape === 'pingpong' ? (step % 2 ? 1 : Math.min(lanes - 1, 2))
            : state.shape === 'anchor' ? (step % 2 ? 0 : 1 + ((step >> 1) % (lanes - 1)))
              : null;
    const least = Math.min(...state.counts.slice(0, lanes));
    const shaped = wanted === null || !state.mirror ? wanted : lanes - 1 - wanted;
    // A shape is dropped when it would pile onto an already busy lane.
    if (shaped !== null && allowed(shaped) && state.counts[shaped] - least < 5) return shaped;
    const options = Array.from({ length: lanes }, (_, lane) => lane).filter(allowed);
    const weights = options.map((lane) => (lane === prev ? 0.35 : 1) / (1 + state.counts[lane] - least) ** 2);
    let roll = state.rng() * weights.reduce((sum, w) => sum + w, 0);
    const at = weights.findIndex((w) => (roll -= w) <= 0);
    return options[at < 0 ? options.length - 1 : at];
  }

  /** Appends whole bars from `fromMs` until `untilMs`. Returns the cursor for the next call. */
  function extendLofiNotes(notes, fromStep, fromMs, untilMs, lanes = 3, diff = 'normal', composer = createLofiComposer()) {
    const half = LOFI_TUNING.BEAT_MS / 2;
    const barMs = half * 8;
    const firstBarMs = LOFI_TUNING.BEAT_MS * 2;
    let bar = Math.max(0, Math.round((fromMs - firstBarMs) / barMs));
    let step = fromStep;
    for (; firstBarMs + bar * barMs < untilMs; bar++) {
      const barStart = firstBarMs + bar * barMs;
      const intensity = LOFI_ARC[bar < LOFI_ARC.length ? bar : 8 + ((bar - 8) % (LOFI_ARC.length - 8))];
      const tier = composer.endless ? LOFI_TUNING.tierBars.filter((from) => bar >= from).length : 0;
      const pools = tier ? LOFI_TIER_POOLS[diff][tier - 1] : LOFI_POOLS[diff];
      const pool = LOFI_CELLS[pools[intensity - 1]];
      const wantsHold = bar >= 5 && (bar - 5) % 3 !== 2;
      const cell = pickLofiCell(wantsHold ? pool.hold : pool.tap, composer);
      composer.shape = pickFrom(LOFI_SHAPES, composer.rng);
      composer.shapeStep = 0;
      composer.mirror = composer.rng() < 0.5;
      let lastSlot = -8;
      for (let slot = 0; slot < 8; slot++) {
        if (cell[slot] !== 'x' && cell[slot] !== 'o') continue;
        let held = 0;
        while (cell[slot + 1 + held] === '=') held += 1;
        const lane = pickLofiLane(lanes, composer, slot - lastSlot === 1);
        composer.lanes = [...composer.lanes, lane].slice(-2);
        composer.counts[lane] += 1;
        lastSlot = slot;
        notes.push({ id: step++, lane, hitMs: barStart + slot * half, holdMs: held * half, judged: false, holding: false, heldTicks: 0 });
      }
    }
    return { nextStep: step, nextMs: firstBarMs + bar * barMs, state: composer };
  }

  function generateLofiChart(difficulty = 'normal', options = {}) {
    const diff = normalizeDifficulty(difficulty, 'lofi_tapper');
    const isHardcore = diff === 'hardcore' || options?.playMode === 'hardcore';
    const playMode = isHardcore ? 'hardcore' : options?.playMode || 'timed';
    const isStrikes = playMode === 'strikes';
    const endless = isHardcore || isStrikes;
    const maxLives = isHardcore ? 1 : isStrikes ? 3 : 0;
    const speedChoice = options?.noteSpeed || 'standard';
    const effDiff = isHardcore ? 'hardcore' : diff;
    const lanes = isHardcore || diff === 'hard' ? 4 : 3;

    const { perfect: perfectMs, good: goodMs } = LOFI_TUNING.windows[effDiff];
    let baseApproach = LOFI_TUNING.approachMs[effDiff];
    if (speedChoice === 'relaxed') baseApproach = Math.round(baseApproach * 1.18);
    else if (speedChoice === 'brisk') baseApproach = Math.round(baseApproach * 0.86);

    let notes = [];
    const startT = LOFI_TUNING.BEAT_MS * 2;
    const cursor = extendLofiNotes(notes, 0, startT, endless ? 48000 : 43500, lanes, effDiff, { ...createLofiComposer(options?.rng), endless });
    // A timed song stops cleanly before the clock does.
    if (!endless) notes = notes.filter((n) => n.hitMs + n.holdMs <= 43800);

    return {
      durationMs: 45000,
      endless,
      playMode,
      maxLives,
      approachMs: baseApproach,
      lanes,
      perfectMs,
      goodMs,
      notes,
      cursor,
      effDiff,
    };
  }

  // =========================================================================
  // GAME 5: LO-FI BEAT TAPPER (Multi-Lane Fixed, Graceful Timing, 3-Strike & Hardcore)
  // =========================================================================
  function mountLofiTapper({
    stageEl,
    prefs = {},
    onScore,
    onQuip,
    onFinish,
    audio,
    registerCleanup,
    registerPauseHandler,
  }) {
    const diff = normalizeDifficulty(prefs.difficulty, 'lofi_tapper');
    const playMode = diff === 'hardcore' ? 'hardcore' : prefs.playMode || 'timed';
    audio.setSynthMode?.(prefs.synthTone || 'chime');
    // A new backing track every round; "Visual Only" keeps the game silent. Tap tones follow its key.
    const context = prefs.synthTone === 'muted' ? null : audio.getContext?.();
    const song = createLofiSong();
    audio.setKey?.(song.transpose);
    const music = context ? createLofiMusic({ context, song, beatMs: LOFI_TUNING.BEAT_MS, offsetMs: LOFI_TUNING.BEAT_MS * 2 }) : null;

    const W = 440;
    const H = 310;
    const START_Y = 56;
    const HIT_Y = 256;
    const chart = generateLofiChart(diff, {
      noteSpeed: prefs.noteSpeed || 'standard',
      playMode,
    });
    const numLanes = chart.lanes || 3;
    const pxPerMs = (HIT_Y - START_Y) / chart.approachMs;
    const ramp = chart.endless ? LOFI_TUNING.ramp[chart.effDiff] : null;
    const laneKeys = getLofiKeys(prefs.laneKeys);
    let rate = 1; // current speed of an endless run
    let announced = 0; // speed steps of 10% already called out

    const padSpecs =
      numLanes === 4
        ? ['←', '↓', '↑', '→'].map((arrow, lane) => ({ lane, label: `${laneKeys[lane]} / ${arrow}` }))
        : [
            { lane: 0, label: 'A / ← (Tap/Hold)' },
            { lane: 1, label: 'S / ↓ (Tap/Hold)' },
            { lane: 2, label: 'D / → (Tap/Hold)' },
          ];

    stageEl.innerHTML = `
      <div class="arcade-lofi-wrap">
        <canvas class="arcade-crt-canvas" width="${W}" height="${H}" id="arcade-lofi-canvas"></canvas>
        <div class="arcade-lofi-pads ${numLanes === 4 ? 'is-lanes-4' : ''}">
          ${padSpecs.map((p) => `<button type="button" class="arcade-lofi-pad" data-lane="${p.lane}">${p.label}</button>`).join('')}
        </div>
      </div>
    `;

    const canvas = stageEl.querySelector('#arcade-lofi-canvas');
    const ctx = canvas.getContext('2d');
    const padBtns = Array.from(stageEl.querySelectorAll('.arcade-lofi-pad'));
    const laneX = numLanes === 4 ? [82, 174, 266, 358] : [100, 220, 340];
    const laneColors = ['#E09132', '#58B2BA', '#6FB07F', '#C978A8'];

    let score = 0;
    let combo = 0;
    let hitsCount = 0;
    let totalJudged = 0;
    let lives = chart.maxLives || 0;
    let feedbackText = chart.playMode === 'hardcore' ? 'HARDCORE · 1 LIFE' : chart.playMode === 'strikes' ? '3-STRIKE ENDLESS' : 'WARM-UP GROOVE';
    let feedbackAlpha = 1;
    let finished = false;
    let paused = false;
    let pausedAt = 0;
    let pausedTotalMs = 0;
    const laneDown = Array.from({ length: numLanes }, () => false);
    const activeHolds = Array.from({ length: numLanes }, () => null);
    const padFlash = Array.from({ length: numLanes }, () => 0);
    const songStart = performance.now();
    let lastHoldTickAt = 0;
    let lastFrame = 0;
    let rafId = null;

    const getClock = (nowTs = performance.now()) =>
      getLofiClock(Math.max(0, (paused ? pausedAt : nowTs) - songStart - pausedTotalMs), ramp);
    const getSongMs = (nowTs) => getClock(nowTs).songMs;

    function handleMistake(reasonText) {
      combo = 0;
      totalJudged += 1;
      audio.miss();
      feedbackText = reasonText;
      feedbackAlpha = 0.9;
      if (chart.endless) {
        lives -= 1;
        if (lives <= 0) {
          lives = 0;
          finished = true;
          music?.stop();
          audio.lose();
          onFinish(score);
        }
      }
    }

    function pressLane(lane) {
      if (finished || paused || lane < 0 || lane >= numLanes || laneDown[lane]) return;
      laneDown[lane] = true;
      padFlash[lane] = 10;
      padBtns[lane]?.classList.add('is-pressed');

      const songMs = getSongMs();
      let hitNote = null;
      let bestDiff = Infinity;
      for (const n of chart.notes) {
        if (n.judged || n.lane !== lane) continue;
        const diffMs = Math.abs(n.hitMs - songMs) / rate; // real milliseconds
        if (diffMs <= chart.goodMs && diffMs < bestDiff) {
          bestDiff = diffMs;
          hitNote = n;
        }
      }

      if (hitNote) {
        hitNote.judged = true;
        combo += 1;
        hitsCount += 1;
        totalJudged += 1;
        const mult = Math.min(4, 1 + Math.floor(combo / 6));
        const isPerfect = bestDiff <= chart.perfectMs;
        const pts = (isPerfect ? 100 : 65) * mult;
        score += pts;
        onScore(score);
        audio.hit(lane);

        if (hitNote.holdMs > 0) {
          hitNote.holding = true;
          activeHolds[lane] = hitNote;
          feedbackText = `HOLD! x${mult}`;
        } else {
          feedbackText = isPerfect ? `PERFECT x${mult}` : `GOOD x${mult}`;
        }
        feedbackAlpha = 1;

        if (combo > 0 && combo % 8 === 0) {
          const pool = GAME_QUIPS.lofi_tapper.milestone;
          onQuip(pool[Math.floor(Math.random() * pool.length)]);
        }
      } else if (chart.notes.some((n) => !n.judged && n.lane === lane && Math.abs(n.hitMs - songMs) <= chart.goodMs * 2 * rate)) {
        // Only a badly timed tap near a note counts; stray taps on an empty lane are ignored.
        handleMistake('EARLY / LATE');
      }
    }

    function releaseLane(lane) {
      if (lane < 0 || lane >= numLanes) return;
      laneDown[lane] = false;
      padBtns[lane]?.classList.remove('is-pressed');
      const held = activeHolds[lane];
      if (held) {
        const songMs = getSongMs();
        const endMs = held.hitMs + held.holdMs;
        if (songMs >= endMs - 220) {
          score += 50;
          onScore(score);
          feedbackText = 'HOLD COMPLETE +50';
          feedbackAlpha = 1;
        }
        held.holding = false;
        activeHolds[lane] = null;
      }
    }

    padBtns.forEach((b) => {
      const lane = Number(b.dataset.lane);
      b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        pressLane(lane);
      });
      b.addEventListener('mouseup', () => releaseLane(lane));
      b.addEventListener('mouseleave', () => {
        if (laneDown[lane]) releaseLane(lane);
      });
      b.addEventListener('touchstart', (e) => {
        e.preventDefault();
        pressLane(lane);
      });
      b.addEventListener('touchend', () => releaseLane(lane));
    });

    const laneForKey = (e) => {
      const letters = numLanes === 4 ? laneKeys : ['A', 'S', 'D'];
      const arrows = numLanes === 4 ? ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'] : ['ArrowLeft', 'ArrowDown', 'ArrowRight'];
      const arrow = arrows.indexOf(e.key);
      return arrow >= 0 ? arrow : letters.indexOf(e.key.toUpperCase());
    };

    const onKeyDown = (e) => {
      if (finished || paused || e.repeat) return;
      const lane = laneForKey(e);
      if (lane >= 0) {
        e.preventDefault();
        pressLane(lane);
      }
    };
    const onKeyUp = (e) => {
      if (paused) return;
      const lane = laneForKey(e);
      if (lane >= 0) {
        e.preventDefault();
        releaseLane(lane);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    function render(now) {
      if (finished) return;
      const dt = paused || !lastFrame ? 0 : Math.min(50, now - lastFrame) / (1000 / 60);
      lastFrame = now;
      const clock = getClock(now);
      const songMs = clock.songMs;
      rate = clock.rate;
      const timeLeft = Math.max(0, Math.ceil((chart.durationMs - songMs) / 1000));

      if (!paused) {
        if (chart.endless && chart.cursor && songMs > chart.cursor.nextMs - 12000) {
          chart.cursor = extendLofiNotes(
            chart.notes,
            chart.cursor.nextStep,
            chart.cursor.nextMs,
            chart.cursor.nextMs + 22000,
            numLanes,
            chart.effDiff,
            chart.cursor.state
          );
        }

        music?.update(songMs, rate);
        if (Math.floor((rate - 1) * 10 + 1e-6) > announced) {
          announced += 1;
          feedbackText = `SPEED UP +${announced * 10}%`;
          feedbackAlpha = 1;
        }

        // Sustained hold ticks every 140ms while holding an active note
        if (now - lastHoldTickAt > 140) {
          lastHoldTickAt = now;
          for (let l = 0; l < numLanes; l++) {
            const hn = activeHolds[l];
            if (!hn || !laneDown[l]) continue;
            const endMs = hn.hitMs + hn.holdMs;
            if (songMs <= endMs) {
              score += 15;
              hn.heldTicks += 1;
              onScore(score);
              audio.holdTick(l);
            } else {
              score += 50;
              onScore(score);
              feedbackText = 'HOLD COMPLETE +50';
              feedbackAlpha = 1;
              hn.holding = false;
              activeHolds[l] = null;
            }
          }
        }

        // Check missed notes past forgiving hit window
        for (const n of chart.notes) {
          if (finished) break;
          if (!n.judged && songMs - n.hitMs > chart.goodMs * rate) {
            n.judged = true;
            handleMistake('MISS');
          }
        }
        if (finished) return;

        if (!chart.endless && songMs >= chart.durationMs) {
          finished = true;
          music?.stop();
          audio.win();
          onFinish(score);
          return;
        }
      }

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#130E0A';
      ctx.fillRect(0, 0, W, H);

      // Top bar: progress for timed, lives indicator for strikes/hardcore
      if (chart.endless) {
        ctx.fillStyle = chart.playMode === 'hardcore' ? 'rgba(223, 100, 73, 0.25)' : 'rgba(88, 178, 186, 0.22)';
        ctx.fillRect(0, 0, W, 4);
      } else {
        const progPct = Math.min(1, songMs / chart.durationMs);
        ctx.fillStyle = 'rgba(255, 190, 85, 0.16)';
        ctx.fillRect(0, 0, W, 4);
        ctx.fillStyle = '#E09132';
        ctx.fillRect(0, 0, W * progPct, 4);
      }

      const bob = paused ? 0 : Math.sin(songMs * 0.008) * 2.8;
      drawMiniKipCanvas(ctx, W / 2 - 26, 10, 52, 36, combo >= 6 ? '^_^' : '>_', bob);

      const accPct = totalJudged > 0 ? Math.round((hitsCount / totalJudged) * 100) : 100;
      ctx.fillStyle = chart.playMode === 'hardcore' ? '#F2985D' : '#B8ACA0';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      if (chart.endless) {
        const hearts = chart.maxLives === 1 ? '1 LIFE' : `LIVES: ${lives}/${chart.maxLives}`;
        ctx.fillText(`${hearts} · ACC: ${accPct}%${rate > 1.005 ? ` · x${rate.toFixed(2)}` : ''}`, 14, 28);
      } else {
        ctx.fillText(`TIME: ${timeLeft}s · ACC: ${accPct}%`, 14, 28);
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FFBE55';
      ctx.fillText(`COMBO: ${combo}`, W - 14, 28);

      // Lanes & Hit Rings
      for (let i = 0; i < numLanes; i++) {
        ctx.strokeStyle = laneDown[i] ? laneColors[i] : 'rgba(255, 224, 180, 0.14)';
        ctx.lineWidth = laneDown[i] ? 3 : 2;
        ctx.beginPath();
        ctx.moveTo(laneX[i], START_Y);
        ctx.lineTo(laneX[i], HIT_Y + 22);
        ctx.stroke();

        if (padFlash[i] > 0) padFlash[i] -= dt;
        const pressed = laneDown[i] || padFlash[i] > 0;
        drawArt(ctx, 'notes', (pressed ? 8 : 4) + i, laneX[i] - 26, HIT_Y - 26, 52, 52);
      }

      // Draw Tap & Hold Notes synced strictly to songMs
      for (const n of chart.notes) {
        const tailMs = n.hitMs + (n.holdMs || 0);
        if (tailMs < songMs - 240 || n.hitMs > songMs + chart.approachMs + 120) continue;
        if (n.judged && !n.holding) continue;

        const headY = n.holding ? HIT_Y : HIT_Y - (n.hitMs - songMs) * pxPerMs;
        const tailY = HIT_Y - (tailMs - songMs) * pxPerMs;
        const color = laneColors[n.lane];

        if (n.holdMs > 0) {
          const barTop = Math.max(START_Y, Math.min(headY, tailY));
          const barBot = Math.min(HIT_Y + 6, Math.max(headY, tailY));
          if (barBot > barTop) {
            ctx.save();
            ctx.fillStyle = color;
            ctx.globalAlpha = n.holding ? 0.85 : 0.45;
            ctx.beginPath();
            ctx.roundRect(laneX[n.lane] - 7, barTop, 14, barBot - barTop, 7);
            ctx.fill();
            ctx.strokeStyle = '#FFF3D1';
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.restore();
          }
        }

        if (headY >= START_Y - 12 && headY <= HIT_Y + 28) {
          drawArt(ctx, 'notes', n.lane, laneX[n.lane] - 26, headY - 26, 52, 52);
          if (n.holdMs > 0) {
            ctx.fillStyle = '#FFF3D1';
            ctx.beginPath();
            ctx.arc(laneX[n.lane], headY, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#140F0B';
            ctx.font = '700 9px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('H', laneX[n.lane], headY + 0.5);
          }
        }
      }

      if (feedbackAlpha > 0) {
        ctx.save();
        ctx.globalAlpha = feedbackAlpha;
        ctx.fillStyle = /MISS|EARLY/.test(feedbackText) ? '#DF6449' : '#FFBE55';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(feedbackText, W / 2, HIT_Y - 34);
        ctx.restore();
        feedbackAlpha = Math.max(0, feedbackAlpha - 0.024 * dt);
      }

      rafId = requestAnimationFrame(render);
    }

    rafId = requestAnimationFrame(render);

    registerPauseHandler?.((p) => {
      const next = Boolean(p);
      if (next === paused) return;
      if (next) {
        pausedAt = performance.now();
        paused = true;
        music?.pause();
      } else {
        pausedTotalMs += Math.max(0, performance.now() - pausedAt);
        paused = false;
      }
    });

    registerCleanup(() => {
      finished = true;
      music?.stop();
      audio.setKey?.(0);
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    });
  }

  const api = {
    LOFI_TUNING,
    LOFI_CELLS,
    getLofiClock,
    extendLofiNotes,
    generateLofiChart,
    mountLofiTapper,
  };
  parts.lofiTapper = api;
  registerGame({ id: 'lofi_tapper', config: GAME_CONFIGS.lofi_tapper, create: (stageEl, opts) => mountLofiTapper({ ...opts, stageEl }) });
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
