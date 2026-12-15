// Kip Break Arcade: Late to Lecture (endless runner).
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});
  const { GAME_CONFIGS, GAME_QUIPS, LATE_LECTURE_BOUNDS, normalizeDifficulty } = inNode ? require('../catalog') : parts.catalog;
  const { registerGame } = inNode ? require('../registry') : parts.registry;
  const { drawMiniKipCanvas, drawDuckingKipCanvas } = inNode ? require('../kipSprites') : parts.kipSprites;
  const { drawArt } = inNode ? require('../art') : parts.art;

  // =========================================================================
  // TUNING: Chrome's offline Dino runner, in its own 600-unit-wide world at 60 fps.
  // "normal" is the Chrome table unchanged; easy and hard only move speed and acceleration.
  //
  //   start speed 6   top speed 13    acceleration 0.001 per frame
  //   gravity 0.6     jump velocity 10 + speed / 10      release cut to 5     fast drop x3
  //   gap = width x speed + type min gap x 0.6, up to 1.5x that
  //   first obstacle after 3 s        flyers from speed 8.5    score = distance x 0.025
  // =========================================================================
  const LATE_TUNING = Object.freeze({
    WORLD_W: 600,
    FRAME_MS: 1000 / 60,
    speeds: Object.freeze({
      easy: Object.freeze({ start: 6, max: 11, accel: 0.0007 }),
      normal: Object.freeze({ start: 6, max: 13, accel: 0.001 }),
      hard: Object.freeze({ start: 7, max: 13, accel: 0.0013 }),
    }),
    GRAVITY: 0.6,
    JUMP_VELOCITY: 10,
    DROP_VELOCITY: 5,
    MIN_JUMP_RISE: 30,
    MAX_JUMP_RISE: 63,
    SPEED_DROP: 3,
    GAP_COEFFICIENT: 0.6,
    MAX_GAP_COEFFICIENT: 1.5,
    CLEAR_FRAMES: 180,
    MAX_GROUP: 3,
    MAX_DUPLICATION: 2,
    SCORE_COEFFICIENT: 0.025,
    NIGHT_EVERY: 700,
    NIGHT_FRAMES: 720,
    JUMP_BUFFER_FRAMES: 6,
  });

  // Kip's sprite box and hitboxes (world units, measured from the sprite's left edge and the ground).
  const KIP_BOX = Object.freeze({ x: 40, w: 44, h: 47, duckW: 59 });
  const KIP_HIT = Object.freeze({
    run: Object.freeze({ left: 6, right: 38, bottom: 4, top: 43 }),
    duck: Object.freeze({ left: 4, right: 54, bottom: 4, top: 29 }),
  });

  // Obstacle types mirror the Dino's small cactus, large cactus and pterodactyl.
  const OBSTACLE_TYPES = Object.freeze({
    books: Object.freeze({ type: 'small', w: 17, h: 35, minGap: 120, minSpeed: 0, multipleSpeed: 4 }),
    tall_stack: Object.freeze({ type: 'large', w: 25, h: 50, minGap: 120, minSpeed: 0, multipleSpeed: 7 }),
    warn_sign: Object.freeze({ type: 'large', w: 25, h: 50, minGap: 120, minSpeed: 0, multipleSpeed: 7 }),
    paper_plane: Object.freeze({
      type: 'flyer', w: 46, h: 40, minGap: 150, minSpeed: 8.5, multipleSpeed: Infinity, speedOffset: 0.8,
      bases: Object.freeze([0, 25, 50]),
    }),
  });

  function computeLateLectureMinFairGap(speed = 6, kind = 'books', size = 1) {
    const spec = OBSTACLE_TYPES[kind] || OBSTACLE_TYPES.books;
    const s = Math.max(1, Number(speed) || 6);
    return Math.round(spec.w * size * s + spec.minGap * LATE_TUNING.GAP_COEFFICIENT);
  }

  // One obstacle, chosen the way the Dino's horizon does it: uniform type, no third repeat in a row,
  // flyers only once fast enough, groups of 2 or 3 only above the type's speed.
  function generateLateLecturePattern({ speed = 6, rng = Math.random, history = [] } = {}) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const randInt = (min, max) => Math.min(max, Math.floor(rand() * (max - min + 1)) + min);
    const types = ['small'];
    types.push('large');
    if (speed >= OBSTACLE_TYPES.paper_plane.minSpeed) types.push('flyer');
    const recent = history.slice(0, LATE_TUNING.MAX_DUPLICATION);
    const allowed = types.filter(
      (t) => !(recent.length === LATE_TUNING.MAX_DUPLICATION && recent.every((h) => h === t))
    );
    const type = allowed[randInt(0, allowed.length - 1)];
    const kind = type === 'small' ? 'books' : type === 'flyer' ? 'paper_plane' : rand() < 0.5 ? 'tall_stack' : 'warn_sign';
    const spec = OBSTACLE_TYPES[kind];
    let size = randInt(1, LATE_TUNING.MAX_GROUP);
    if (size > 1 && !(speed > spec.multipleSpeed)) size = 1;
    const minGap = computeLateLectureMinFairGap(speed, kind, size);
    const gapAfter = randInt(minGap, Math.round(minGap * LATE_TUNING.MAX_GAP_COEFFICIENT));
    const base = spec.bases ? spec.bases[randInt(0, spec.bases.length - 1)] : 0;
    const speedOffset = spec.speedOffset ? (rand() > 0.5 ? spec.speedOffset : -spec.speedOffset) : 0;
    const item = { kind, type, size, width: spec.w * size, height: spec.h, base, speedOffset, gapAfter };
    return { patternType: `${kind}x${size}`, items: [item] };
  }

  function createLateKip() {
    return { rise: 0, vy: 0, jumping: false, ducking: false, speedDrop: false, reachedMin: false, buffered: 0 };
  }

  function startLateJump(kip, speed) {
    kip.jumping = true;
    kip.ducking = false;
    kip.speedDrop = false;
    kip.reachedMin = false;
    kip.buffered = 0;
    kip.vy = LATE_TUNING.JUMP_VELOCITY + speed / 10;
  }

  function endLateJump(kip) {
    if (kip.reachedMin && kip.vy > LATE_TUNING.DROP_VELOCITY) kip.vy = LATE_TUNING.DROP_VELOCITY;
  }

  // Advances Kip one 60 fps frame. input: { jumpPressed, jumpReleased, down }.
  function stepLateKip(kip, input = {}, speed = 6) {
    let jumped = false;
    if (input.jumpPressed) {
      if (!kip.jumping && !input.down) {
        startLateJump(kip, speed);
        jumped = true;
      } else if (kip.jumping) {
        kip.buffered = LATE_TUNING.JUMP_BUFFER_FRAMES;
      }
    }
    if (input.jumpReleased) endLateJump(kip);
    if (kip.jumping) {
      if (input.down && !kip.speedDrop) {
        kip.speedDrop = true;
        kip.vy = -1;
      }
      kip.rise += Math.round(kip.speedDrop ? kip.vy * LATE_TUNING.SPEED_DROP : kip.vy);
      kip.vy -= LATE_TUNING.GRAVITY;
      if (kip.rise > LATE_TUNING.MIN_JUMP_RISE || kip.speedDrop) kip.reachedMin = true;
      if (kip.rise > LATE_TUNING.MAX_JUMP_RISE || kip.speedDrop) endLateJump(kip);
      if (kip.rise <= 0 && kip.vy < 0) {
        kip.rise = 0;
        kip.vy = 0;
        kip.jumping = false;
        kip.speedDrop = false;
        if (kip.buffered > 0 && !input.down) {
          startLateJump(kip, speed);
          jumped = true;
        }
      }
    }
    if (kip.buffered > 0) kip.buffered -= 1;
    kip.ducking = !kip.jumping && Boolean(input.down);
    return jumped;
  }

  function lateObstacleHitbox(ob) {
    if (ob.type === 'flyer') {
      return { left: ob.x + 6, right: ob.x + ob.width - 6, bottom: ob.base + 10, top: ob.base + 30 };
    }
    return { left: ob.x + 2, right: ob.x + ob.width - 2, bottom: 0, top: ob.height - 3 };
  }

  function lateKipHits(kip, ob) {
    const hit = kip.ducking ? KIP_HIT.duck : KIP_HIT.run;
    const box = lateObstacleHitbox(ob);
    return (
      KIP_BOX.x + hit.left < box.right &&
      KIP_BOX.x + hit.right > box.left &&
      kip.rise + hit.bottom < box.top &&
      kip.rise + hit.top > box.bottom
    );
  }

  function mountLateLecture({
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
    const backdrop = prefs.backdrop || 'sunset';
    const allowShields = prefs.shields === 'on';
    const pace = LATE_TUNING.speeds[diff];
    const { W, H, GROUND_Y } = LATE_LECTURE_BOUNDS;
    // The canvas shows exactly the Dino's 600 units across, so reaction time matches at every speed.
    const scale = W / LATE_TUNING.WORLD_W;
    const ground = GROUND_Y / scale;

    stageEl.innerHTML = `<canvas class="arcade-crt-canvas is-wide-runner" width="${W}" height="${H}" id="arcade-runner-canvas"></canvas>`;
    const canvas = stageEl.querySelector('#arcade-runner-canvas');
    const ctx = canvas.getContext('2d');

    const kip = createLateKip();
    const input = { jumpPressed: false, jumpReleased: false, down: false };
    const obstacles = [];
    const history = [];
    let speed = pace.start;
    let distance = 0;
    let scroll = 0;
    let score = 0;
    let frames = 0;
    let milestone = 0;
    let flashFrames = 0;
    let nightFrames = 0;
    let nightMark = 0;
    let shield = false;
    let shieldAt = 1100;
    let shieldPickup = null;
    let invuln = 0;
    let kipFace = '>_';
    let paused = false;
    let gameOver = false;
    let rafId = null;
    let lastNow = performance.now();
    let accumulator = 0;

    function pressJump() {
      if (gameOver || paused) return;
      input.jumpPressed = true;
    }
    function releaseJump() {
      input.jumpReleased = true;
    }

    const isJumpKey = (e) => e.key === ' ' || e.key === 'ArrowUp' || e.key.toLowerCase() === 'w';
    const isDownKey = (e) => e.key === 'ArrowDown' || e.key.toLowerCase() === 's';
    const onKeyDown = (e) => {
      if (paused) return;
      if (isJumpKey(e)) {
        e.preventDefault();
        if (!e.repeat) pressJump();
      } else if (isDownKey(e)) {
        e.preventDefault();
        input.down = true;
      }
    };
    const onKeyUp = (e) => {
      if (isJumpKey(e)) releaseJump();
      else if (isDownKey(e)) input.down = false;
    };
    const onCanvasPointerDown = (e) => {
      if (e.button && e.button !== 0) return;
      e.preventDefault();
      pressJump();
    };

    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointerup', releaseJump);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    function spawnObstacle() {
      const item = generateLateLecturePattern({ speed, history }).items[0];
      history.unshift(item.type);
      history.length = Math.min(history.length, LATE_TUNING.MAX_DUPLICATION);
      obstacles.push({ ...item, x: LATE_TUNING.WORLD_W + item.width, followed: false });
    }

    function stepFrame() {
      frames += 1;
      if (stepLateKip(kip, input, speed)) audio.jump();
      input.jumpPressed = false;
      input.jumpReleased = false;

      distance += speed;
      scroll += speed;
      if (speed < pace.max) speed = Math.min(pace.max, speed + pace.accel);
      score = Math.round(Math.ceil(distance) * LATE_TUNING.SCORE_COEFFICIENT);
      if (frames % 4 === 0) onScore(score);

      const hundred = Math.floor(score / 100);
      if (hundred > milestone) {
        milestone = hundred;
        flashFrames = 90;
        audio.coin();
        const pool = GAME_QUIPS.late_lecture.milestone;
        onQuip(pool[Math.floor(Math.random() * pool.length)]);
      }
      const night = Math.floor(score / LATE_TUNING.NIGHT_EVERY);
      if (night > nightMark) {
        nightMark = night;
        nightFrames = LATE_TUNING.NIGHT_FRAMES;
      }
      if (nightFrames > 0) nightFrames -= 1;
      if (flashFrames > 0) flashFrames -= 1;
      if (invuln > 0) invuln -= 1;

      if (frames > LATE_TUNING.CLEAR_FRAMES) {
        const last = obstacles[obstacles.length - 1];
        if (!last) spawnObstacle();
        else if (!last.followed && last.x + last.width > 0 && last.x + last.width + last.gapAfter < LATE_TUNING.WORLD_W) {
          last.followed = true;
          spawnObstacle();
        }
      }

      if (allowShields && !shield && !shieldPickup && score >= shieldAt) {
        shieldPickup = { x: LATE_TUNING.WORLD_W + 20, rise: 66 };
        shieldAt = score + 900;
      }
      if (shieldPickup) {
        shieldPickup.x -= speed;
        const dx = shieldPickup.x - (KIP_BOX.x + KIP_BOX.w / 2);
        const dy = shieldPickup.rise - (kip.rise + KIP_BOX.h / 2);
        if (dx * dx + dy * dy < 28 * 28) {
          shield = true;
          shieldPickup = null;
          audio.shield();
          onQuip('Espresso Shield ready: it absorbs one hit!');
        } else if (shieldPickup.x < -24) {
          shieldPickup = null;
        }
      }

      kipFace = kip.jumping ? 'O_O' : speed > 11 ? '>_<' : '>_';

      for (let i = obstacles.length - 1; i >= 0; i--) {
        const ob = obstacles[i];
        ob.x -= speed + ob.speedOffset;
        if (invuln <= 0 && lateKipHits(kip, ob)) {
          if (shield) {
            shield = false;
            invuln = 40;
            audio.miss();
          } else {
            gameOver = true;
            kipFace = 'X_X';
            onScore(score);
            audio.lose();
            onFinish(score);
            return;
          }
        }
        if (ob.x + ob.width < -20) obstacles.splice(i, 1);
      }
    }

    const SKIES = {
      sunset: { top: '#2B1A12', bot: '#120C08' },
      midnight: { top: '#101A2C', bot: '#0A0F18' },
      dawn: { top: '#3A2028', bot: '#160C10' },
    };

    function drawObstacle(ob) {
      const y = ground - ob.base - ob.height;
      if (ob.type === 'flyer') {
        drawArt(ctx, 'obstacles', 3 + (Math.floor(frames / 10) % 2), ob.x - 1, y - 11, 48, 52);
        return;
      }
      const spec = OBSTACLE_TYPES[ob.kind];
      const cell = ob.kind === 'warn_sign' ? 2 : ob.type === 'large' ? 1 : 0;
      for (let n = 0; n < ob.size; n++) {
        drawArt(ctx, 'obstacles', cell, ob.x + n * spec.w - (48 - spec.w) / 2, y - (51 - spec.h), 48, 52);
      }
    }

    function render() {
      const sky = nightFrames > 0 ? SKIES.midnight : SKIES[backdrop] || SKIES.sunset;
      const worldH = H / scale;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const grad = ctx.createLinearGradient(0, 0, 0, worldH);
      grad.addColorStop(0, sky.top);
      grad.addColorStop(1, sky.bot);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, LATE_TUNING.WORLD_W, worldH);

      if (backdrop === 'midnight' || nightFrames > 0) {
        ctx.fillStyle = 'rgba(255, 232, 180, 0.7)';
        for (let i = 0; i < 18; i++) ctx.fillRect((i * 47 + 23) % 600, 10 + ((i * 31) % 78), 1.6, 1.6);
      }

      const drift = (scroll * 0.2) % 660;
      // Held back so obstacles stay the highest-contrast thing on screen.
      ctx.globalAlpha = backdrop === 'midnight' || nightFrames > 0 ? 0.38 : 0.5;
      drawArt(ctx, 'skyline', 0, -drift, ground - 92, 660, 92);
      drawArt(ctx, 'skyline', 0, 660 - drift, ground - 92, 660, 92);
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#E09132';
      ctx.fillRect(0, ground, LATE_TUNING.WORLD_W, 1.4);
      ctx.fillStyle = 'rgba(224, 145, 50, 0.4)';
      for (let i = 0; i < 16; i++) {
        const tx = (((i * 43 - scroll) % 660) + 660) % 660 - 30;
        ctx.fillRect(tx, ground + 5 + (i % 3) * 5, 6 + (i % 4) * 3, 1.4);
      }

      for (const ob of obstacles) drawObstacle(ob);

      if (shieldPickup) {
        drawArt(ctx, 'obstacles', 5, shieldPickup.x - 24, ground - shieldPickup.rise - 40, 48, 52);
      }

      // Shell plus legs fill the 47-unit Dino box; the crouch has its own art to slip under planes.
      const pose = kip.jumping || gameOver ? 'jump' : `run${(Math.floor(frames / 5) % 4) + 1}`;
      if (invuln <= 0 || Math.floor(frames / 4) % 2 === 0) {
        if (kip.ducking) drawDuckingKipCanvas(ctx, KIP_BOX.x, ground - kip.rise, { frame: gameOver ? 0 : Math.floor(frames / 6), hurt: gameOver, shield });
        else drawMiniKipCanvas(ctx, KIP_BOX.x, ground - kip.rise - 47, 45.6, 35.4, kipFace, 0, shield, { pose });
      }

      ctx.fillStyle = '#F6F1EA';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      if (flashFrames <= 0 || Math.floor(flashFrames / 15) % 2 === 0) {
        const shown = flashFrames > 0 ? milestone * 100 : score;
        ctx.fillText(String(shown).padStart(5, '0'), LATE_TUNING.WORLD_W - 10, 16);
      }
      if (frames < LATE_TUNING.CLEAR_FRAMES && !gameOver) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFBE55';
        ctx.fillText('SPACE TO JUMP (HOLD FOR HEIGHT) · DOWN TO DUCK', LATE_TUNING.WORLD_W / 2, 36);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }

    function loop(now) {
      if (!paused) {
        accumulator += Math.min(100, Math.max(0, now - lastNow));
        while (accumulator >= LATE_TUNING.FRAME_MS && !gameOver) {
          stepFrame();
          accumulator -= LATE_TUNING.FRAME_MS;
        }
      }
      lastNow = now;
      render();
      if (!gameOver) rafId = requestAnimationFrame(loop);
    }

    rafId = requestAnimationFrame(loop);

    registerPauseHandler?.((p) => {
      paused = Boolean(p);
      input.down = false;
      if (!paused) lastNow = performance.now();
    });

    registerCleanup(() => {
      if (rafId) cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('pointerup', releaseJump);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    });
  }

  const api = {
    LATE_TUNING,
    KIP_BOX,
    OBSTACLE_TYPES,
    computeLateLectureMinFairGap,
    generateLateLecturePattern,
    createLateKip,
    stepLateKip,
    lateObstacleHitbox,
    lateKipHits,
    mountLateLecture,
  };
  parts.lateLecture = api;
  registerGame({ id: 'late_lecture', config: GAME_CONFIGS.late_lecture, create: (stageEl, opts) => mountLateLecture({ ...opts, stageEl }) });
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
