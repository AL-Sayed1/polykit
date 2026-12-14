// Kip Break Arcade: Espresso Cup Shuffle (shell game).
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});
  const { GAME_CONFIGS, GAME_QUIPS, formatQuip, normalizeDifficulty } = inNode ? require('../catalog') : parts.catalog;
  const { registerGame } = inNode ? require('../registry') : parts.registry;
  const { drawMiniKipCanvas } = inNode ? require('../kipSprites') : parts.kipSprites;
  const { drawArt } = inNode ? require('../art') : parts.art;

  // TUNING (shell-game ramp): every round adds a little speed and a swap or so, down to a floor that
  // a focused player can still track.
  const CUP_TUNING = Object.freeze({
    easy: Object.freeze({ revealMs: 1400, swapMs: 700, floorMs: 320, firstSwaps: 3, perRound: 0.8, maxSwaps: 12 }),
    normal: Object.freeze({ revealMs: 1200, swapMs: 620, floorMs: 240, firstSwaps: 3, perRound: 1, maxSwaps: 15 }),
    hard: Object.freeze({ revealMs: 1000, swapMs: 520, floorMs: 190, firstSwaps: 4, perRound: 1.25, maxSwaps: 18 }),
    DECAY: 0.9,
  });

  function getCupShuffleRoundPlan(round, difficulty = 'normal') {
    const r = Math.max(1, Number(round) || 1);
    const diff = normalizeDifficulty(difficulty);
    const t = CUP_TUNING[diff];
    return {
      cups: getCupCountForRound(r, diff),
      revealMs: t.revealMs,
      swaps: Math.min(t.maxSwaps, t.firstSwaps + Math.floor((r - 1) * t.perRound)),
      swapMs: Math.max(t.floorMs, Math.round(t.swapMs * Math.pow(CUP_TUNING.DECAY, r - 1))),
    };
  }

  function getCupCountForRound(round, difficulty = 'normal') {
    const r = Math.max(1, Number(round) || 1);
    const diff = normalizeDifficulty(difficulty);
    if (diff === 'easy') {
      if (r <= 3) return 3;
      if (r <= 6) return 4;
      return 5;
    }
    if (diff === 'hard') {
      if (r <= 2) return 4;
      if (r <= 6) return 5;
      return 6;
    }
    if (r <= 2) return 3;
    if (r <= 5) return 4;
    if (r <= 9) return 5;
    return 6;
  }

  // =========================================================================
  // GAME 2: ESPRESSO CUP SHUFFLE (Scales Cup Count 3 -> 4 -> 5, Fair Speed)
  // =========================================================================
  function mountCupShuffle({
    stageEl,
    prefs = {},
    onScore,
    onQuip,
    onFinish,
    audio,
    registerCleanup,
    registerPauseHandler,
  }) {
    const diff = normalizeDifficulty(prefs.difficulty);
    const cupStyle = prefs.cupStyle || 'terracotta';
    const swapMotion = prefs.swapMotion || 'arc';

    const W = 500;
    const H = 295;
    stageEl.innerHTML = `<canvas class="arcade-crt-canvas" width="${W}" height="${H}" id="arcade-shuffle-canvas"></canvas>`;
    const canvas = stageEl.querySelector('#arcade-shuffle-canvas');
    const ctx = canvas.getContext('2d');

    const baseY = 192;
    let cupCount = getCupCountForRound(1, diff);
    let slotX = [];
    let cups = [];
    let beanCupId = 0;
    let round = 1;
    let score = 0;
    let phase = 'reveal';
    let statusText = 'Watch the Golden Bean!';
    let kipFace = '>_';
    let swapsLeft = [];
    let activeSwap = null;
    let timerId = null;
    let rafId = null;
    let destroyed = false;
    let paused = false;
    let pausedAt = 0;
    let pendingAction = null;
    const sparkles = [];
    let lastFrame = 0;

    function scheduleStageTimer(delay, fn) {
      if (timerId) clearTimeout(timerId);
      const dueAt = performance.now() + delay;
      pendingAction = { fn, dueAt, remaining: delay };
      if (!paused) {
        timerId = setTimeout(() => {
          pendingAction = null;
          fn();
        }, delay);
      }
    }

    function setupCupsForRound() {
      cupCount = getCupCountForRound(round, diff);
      const margin = cupCount >= 6 ? 48 : cupCount === 5 ? 64 : cupCount === 4 ? 76 : 102;
      const span = W - margin * 2;
      slotX = Array.from({ length: cupCount }, (_, i) => margin + (span * i) / Math.max(1, cupCount - 1));
      cups = Array.from({ length: cupCount }, (_, i) => ({
        id: i,
        slot: i,
        x: slotX[i],
        y: baseY,
        lift: 0,
      }));
      beanCupId = Math.floor(Math.random() * cupCount);
    }

    function startRound() {
      if (destroyed) return;
      setupCupsForRound();
      phase = 'reveal';
      kipFace = '>_';
      statusText = `Round ${round} (${cupCount} cups): Watch the Golden Bean!`;
      for (const c of cups) c.lift = c.id === beanCupId ? 44 : 0;

      scheduleStageTimer(getCupShuffleRoundPlan(round, diff).revealMs, () => {
        if (destroyed) return;
        for (const c of cups) c.lift = 0;
        const swapCount = getCupShuffleRoundPlan(round, diff).swaps;
        swapsLeft = [];
        let lastPair = '';
        for (let i = 0; i < swapCount; i++) {
          let a = Math.floor(Math.random() * cupCount);
          let b = (a + 1 + Math.floor(Math.random() * (cupCount - 1))) % cupCount;
          const pairKey = `${Math.min(a, b)}-${Math.max(a, b)}`;
          if (pairKey === lastPair && cupCount > 2) {
            b = (b + 1) % cupCount;
            if (b === a) b = (a + 1) % cupCount;
          }
          lastPair = `${Math.min(a, b)}-${Math.max(a, b)}`;
          swapsLeft.push([a, b]);
        }
        phase = 'shuffling';
        statusText = `Round ${round}: Shuffling ${cupCount} cups...`;
        nextSwap();
      });
    }

    function nextSwap() {
      if (destroyed) return;
      if (!swapsLeft.length) {
        activeSwap = null;
        phase = 'guess';
        kipFace = 'O_O';
        statusText = `Pick the cup! Click or press 1 to ${cupCount}.`;
        return;
      }
      const [sA, sB] = swapsLeft.shift();
      const cupA = cups.find((c) => c.slot === sA);
      const cupB = cups.find((c) => c.slot === sB);
      const dur = getCupShuffleRoundPlan(round, diff).swapMs;
      activeSwap = { cupA, cupB, fromA: sA, fromB: sB, t0: performance.now(), dur };
      audio.click();
    }

    function pickSlot(slotIdx) {
      if (phase !== 'guess' || destroyed || slotIdx < 0 || slotIdx >= cupCount) return;
      const pickedCup = cups.find((c) => c.slot === slotIdx);
      if (!pickedCup) return;
      phase = 'result';
      for (const c of cups) {
        if (c.id === beanCupId || c === pickedCup) c.lift = 46;
      }
      if (pickedCup.id === beanCupId) {
        const pts = 25 + round * 15;
        score += pts;
        round += 1;
        onScore(score);
        kipFace = '^_^';
        statusText = `Spot on! +${pts} pts!`;
        audio.coin();
        for (let i = 0; i < 10; i++) {
          sparkles.push({
            x: pickedCup.x,
            y: baseY + 6,
            vx: (Math.random() - 0.5) * 3.5,
            vy: -1.5 - Math.random() * 2.5,
            alpha: 1,
          });
        }
        const pool = GAME_QUIPS.cup_shuffle.milestone;
        onQuip(formatQuip(pool[Math.floor(Math.random() * pool.length)], { score: round - 1 }));
        scheduleStageTimer(1050, () => startRound());
      } else {
        kipFace = 'X_X';
        statusText = `Not there! Final Score: ${score}`;
        audio.lose();
        phase = 'done';
        scheduleStageTimer(950, () => onFinish(score));
      }
    }

    const onClick = (e) => {
      if (paused || phase !== 'guess') return;
      const rect = canvas.getBoundingClientRect();
      const mx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
      let bestSlot = 0;
      let bestDist = Infinity;
      for (let i = 0; i < cupCount; i++) {
        const d = Math.abs(mx - slotX[i]);
        if (d < bestDist) {
          bestDist = d;
          bestSlot = i;
        }
      }
      if (bestDist < 54) pickSlot(bestSlot);
    };

    const onKeyDown = (e) => {
      if (paused || phase !== 'guess') return;
      const num = Number(e.key);
      if (num >= 1 && num <= cupCount) {
        e.preventDefault();
        pickSlot(num - 1);
      }
    };

    canvas.addEventListener('click', onClick);
    window.addEventListener('keydown', onKeyDown);

    function render(now) {
      if (destroyed) return;
      if (!paused && activeSwap) {
        const p = Math.min(1, (now - activeSwap.t0) / activeSwap.dur);
        const ease = 0.5 - 0.5 * Math.cos(Math.PI * p);
        const xA0 = slotX[activeSwap.fromA];
        const xB0 = slotX[activeSwap.fromB];
        activeSwap.cupA.x = xA0 + (xB0 - xA0) * ease;
        activeSwap.cupB.x = xB0 + (xA0 - xB0) * ease;
        const ampUp = swapMotion === 'slide' ? 9 : 28;
        const ampDn = swapMotion === 'slide' ? 7 : 22;
        activeSwap.cupA.y = baseY - Math.sin(Math.PI * p) * ampUp;
        activeSwap.cupB.y = baseY + Math.sin(Math.PI * p) * ampDn;
        if (p >= 1) {
          activeSwap.cupA.slot = activeSwap.fromB;
          activeSwap.cupB.slot = activeSwap.fromA;
          activeSwap.cupA.x = slotX[activeSwap.cupA.slot];
          activeSwap.cupB.x = slotX[activeSwap.cupB.slot];
          activeSwap.cupA.y = baseY;
          activeSwap.cupB.y = baseY;
          nextSwap();
        }
      }

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#140F0B';
      ctx.fillRect(0, 0, W, H);

      // Desk surface
      ctx.fillStyle = '#261A13';
      ctx.fillRect(0, 206, W, H - 206);
      ctx.strokeStyle = 'rgba(255, 190, 85, 0.25)';
      ctx.beginPath();
      ctx.moveTo(0, 206);
      ctx.lineTo(W, 206);
      ctx.stroke();

      drawMiniKipCanvas(ctx, W / 2 - 34, 46, 68, 52, kipFace);

      ctx.fillStyle = '#F6F1EA';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(statusText, W / 2, 26);

      const beanCup = cups.find((c) => c.id === beanCupId);
      if (beanCup && beanCup.lift > 8) {
        drawArt(ctx, 'cups', 3, beanCup.x - 40, baseY + 14 - 59, 80, 72);
      }

      const cupScale = cupCount === 5 ? 0.84 : cupCount === 4 ? 0.92 : 1;
      const sorted = [...cups].sort((a, b) => a.y - b.y);
      for (const c of sorted) {
        const cy = c.y - c.lift;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(c.x, baseY + 19, 32 * cupScale, 7, 0, 0, Math.PI * 2);
        ctx.fill();

        const cupCell = cupStyle === 'ceramic' ? 1 : cupStyle === 'brass' ? 2 : 0;
        drawArt(ctx, 'cups', cupCell, c.x - 40 * cupScale, cy + 17 - 68 * cupScale, 80 * cupScale, 72 * cupScale);

        if (phase === 'guess') {
          ctx.fillStyle = '#FFBE55';
          ctx.font = '700 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(String(c.slot + 1), c.x, cy + 38);
        }
        ctx.restore();
      }

      const dt = paused || !lastFrame ? 0 : Math.min(50, now - lastFrame) / (1000 / 60);
      lastFrame = now;
      for (let i = sparkles.length - 1; i >= 0; i--) {
        const s = sparkles[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.alpha -= 0.03 * dt;
        ctx.save();
        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.fillStyle = '#FFBE55';
        ctx.beginPath();
        ctx.arc(s.x, s.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (s.alpha <= 0) sparkles.splice(i, 1);
      }

      rafId = requestAnimationFrame(render);
    }

    startRound();
    rafId = requestAnimationFrame(render);

    registerPauseHandler?.((p) => {
      const next = Boolean(p);
      if (next === paused) return;
      paused = next;
      if (paused) {
        pausedAt = performance.now();
        if (timerId) {
          clearTimeout(timerId);
          timerId = null;
        }
        if (pendingAction) {
          pendingAction.remaining = Math.max(10, pendingAction.dueAt - pausedAt);
        }
      } else {
        const delta = performance.now() - pausedAt;
        if (activeSwap) activeSwap.t0 += delta;
        if (pendingAction) {
          const act = pendingAction;
          pendingAction.dueAt = performance.now() + act.remaining;
          timerId = setTimeout(() => {
            pendingAction = null;
            act.fn();
          }, act.remaining);
        }
      }
    });

    registerCleanup(() => {
      destroyed = true;
      if (timerId) clearTimeout(timerId);
      if (rafId) cancelAnimationFrame(rafId);
      canvas.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKeyDown);
    });
  }

  const api = {
    CUP_TUNING,
    getCupCountForRound,
    getCupShuffleRoundPlan,
    mountCupShuffle,
  };
  parts.cupShuffle = api;
  registerGame({ id: 'cup_shuffle', config: GAME_CONFIGS.cup_shuffle, create: (stageEl, opts) => mountCupShuffle({ ...opts, stageEl }) });
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
