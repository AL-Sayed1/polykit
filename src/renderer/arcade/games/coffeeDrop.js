// Kip Break Arcade: Coffee Drop (merge drop) and its coffee object renderer.
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});
  const { COFFEE_TIERS, GAME_CONFIGS, GAME_QUIPS, normalizeDifficulty } = inNode ? require('../catalog') : parts.catalog;
  const { registerGame } = inNode ? require('../registry') : parts.registry;

  // TUNING (merge-drop pacing, per 60 fps frame)
  //   drop cooldown 0.5 s; only the 4 smallest of 8 tiers ever drop, small ones most often;
  //   an overflow must persist (easy 3.5 s, normal 2.5 s, hard 1.5 s) before the tank is lost.
  const COFFEE_TUNING = Object.freeze({
    DROP_COOLDOWN_FRAMES: 30,
    SPAWN_WEIGHTS: Object.freeze([0.34, 0.28, 0.22, 0.16]),
    physics: Object.freeze({
      easy: Object.freeze({ gravity: 0.34, bounce: 0.14, overflowFrames: 210 }),
      normal: Object.freeze({ gravity: 0.38, bounce: 0.18, overflowFrames: 150 }),
      hard: Object.freeze({ gravity: 0.44, bounce: 0.24, overflowFrames: 90 }),
    }),
  });

  // The first drops are tiny so the tank starts forgiving; after 5 drops the full spawn mix appears.
  function pickCoffeeSpawnTier(dropCount = 0, rng = Math.random) {
    const weights = COFFEE_TUNING.SPAWN_WEIGHTS;
    const open = dropCount < 2 ? 1 : dropCount < 5 ? 2 : weights.length;
    const total = weights.slice(0, open).reduce((a, b) => a + b, 0);
    let roll = rng() * total;
    for (let tier = 0; tier < open; tier++) {
      roll -= weights[tier];
      if (roll < 0) return tier;
    }
    return open - 1;
  }

  const coffeeSpriteCache = new Map();

  function preloadCoffeeSprites(onSpriteLoad = null) {
    if (typeof Image === 'undefined') return;
    COFFEE_TIERS.forEach((t, idx) => {
      if (!t.asset) return;
      let img = coffeeSpriteCache.get(idx);
      if (!img) {
        img = new Image();
        img.onload = () => {
          if (typeof onSpriteLoad === 'function') onSpriteLoad(idx);
        };
        img.src = t.asset;
        coffeeSpriteCache.set(idx, img);
      } else if (img.complete && img.naturalWidth > 0 && typeof onSpriteLoad === 'function') {
        onSpriteLoad(idx);
      }
    });
  }

  function drawCoffeeObject(ctx, x, y, tier, radius, angle = 0) {
    const t = COFFEE_TIERS[tier] || COFFEE_TIERS[0];
    const r = radius || t.radius;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Subtle warm glass container aura matching collision perimeter
    const grad = typeof ctx.createRadialGradient === 'function' ? ctx.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.1, 0, 0, r) : null;
    if (grad) {
      grad.addColorStop(0, 'rgba(255, 240, 210, 0.16)');
      grad.addColorStop(0.7, 'rgba(255, 200, 130, 0.06)');
      grad.addColorStop(1, 'rgba(20, 14, 9, 0.22)');
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = 'rgba(255, 224, 175, 0.08)';
    }
    ctx.strokeStyle = t.rim;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const cachedImg = coffeeSpriteCache.get(tier);
    if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0 && typeof ctx.drawImage === 'function') {
      const prevSmooth = ctx.imageSmoothingEnabled;
      const prevQual = ctx.imageSmoothingQuality;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const drawSize = r * 1.82;
      ctx.drawImage(cachedImg, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
      ctx.imageSmoothingEnabled = prevSmooth;
      if (prevQual) ctx.imageSmoothingQuality = prevQual;

      // Delicate upper-left specular highlight on the glass rim
      ctx.strokeStyle = 'rgba(255, 250, 235, 0.28)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, r - 2.2, Math.PI * 1.12, Math.PI * 1.42);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (tier === 0) {
      // 0: Roasted Coffee Bean
      ctx.fillStyle = '#6E381B';
      ctx.strokeStyle = '#D28757';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.84, r * 0.64, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#3B1B0A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.52, r * 0.14);
      ctx.bezierCurveTo(-r * 0.1, -r * 0.22, r * 0.1, r * 0.22, r * 0.52, -r * 0.14);
      ctx.stroke();
    } else if (tier === 1) {
      // 1: Cardamom Pod
      ctx.fillStyle = '#759B56';
      ctx.strokeStyle = '#C6E3A4';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.8, r * 0.54, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#4A6633';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.2);
      ctx.quadraticCurveTo(0, 0, r * 0.5, r * 0.2);
      ctx.moveTo(-r * 0.4, r * 0.25);
      ctx.quadraticCurveTo(0, r * 0.08, r * 0.45, -r * 0.12);
      ctx.stroke();
    } else if (tier === 2) {
      // 2: Espresso Shot (demitasse glass + crema)
      const gw = r * 0.62;
      const gh = r * 0.64;
      ctx.fillStyle = '#3D1E0E';
      ctx.strokeStyle = '#F2B880';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-gw, -gh * 0.55);
      ctx.lineTo(gw, -gh * 0.55);
      ctx.lineTo(gw * 0.72, gh * 0.85);
      ctx.lineTo(-gw * 0.72, gh * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Golden crema layer
      ctx.fillStyle = '#E09132';
      ctx.fillRect(-gw * 0.9, -gh * 0.5, gw * 1.8, gh * 0.34);
      // Little glass handle
      ctx.beginPath();
      ctx.arc(gw * 0.92, 0, r * 0.24, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
    } else if (tier === 3) {
      // 3: Karak Cup (striped terracotta cup + steam)
      const cw = r * 0.65;
      const ch = r * 0.68;
      ctx.fillStyle = '#EFE2CE';
      ctx.strokeStyle = '#C9552E';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-cw, -ch * 0.45);
      ctx.lineTo(cw, -ch * 0.45);
      ctx.lineTo(cw * 0.76, ch * 0.85);
      ctx.lineTo(-cw * 0.76, ch * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#C9552E';
      ctx.fillRect(-cw * 0.86, 0, cw * 1.72, ch * 0.28);
      ctx.fillStyle = '#D98932';
      ctx.beginPath();
      ctx.ellipse(0, -ch * 0.45, cw, ch * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFD180';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-4, -ch * 0.65);
      ctx.quadraticCurveTo(-7, -ch * 0.9, -2, -ch * 1.08);
      ctx.moveTo(5, -ch * 0.65);
      ctx.quadraticCurveTo(2, -ch * 0.9, 6, -ch * 1.08);
      ctx.stroke();
    } else if (tier === 4) {
      // 4: Ceramic Mug
      const mw = r * 0.58;
      const mh = r * 0.62;
      ctx.fillStyle = '#C94D33';
      ctx.strokeStyle = '#FFD0B5';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-mw, -mh * 0.6, mw * 2, mh * 1.35, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#EFE2CE';
      ctx.fillRect(-mw + 2, -2, mw * 2 - 4, mh * 0.36);
      ctx.strokeStyle = '#EFE2CE';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(mw + 1, mh * 0.05, r * 0.26, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
      ctx.fillStyle = '#4B2814';
      ctx.beginPath();
      ctx.ellipse(0, -mh * 0.56, mw * 0.88, mh * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (tier === 5) {
      // 5: Iced Latte (layered glass + ice + straw)
      const lw = r * 0.5;
      const lh = r * 0.68;
      // Teal straw
      ctx.strokeStyle = '#58B2BA';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(4, -lh * 0.45);
      ctx.lineTo(r * 0.32, -lh * 1.05);
      ctx.stroke();
      // Glass body
      ctx.fillStyle = '#D9C3A3';
      ctx.strokeStyle = '#9CE4EC';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-lw, -lh * 0.55);
      ctx.lineTo(lw, -lh * 0.55);
      ctx.lineTo(lw * 0.78, lh * 0.86);
      ctx.lineTo(-lw * 0.78, lh * 0.86);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Espresso swirl band
      ctx.fillStyle = '#6E381B';
      ctx.fillRect(-lw * 0.82, lh * 0.15, lw * 1.64, lh * 0.55);
      // Ice cubes
      ctx.fillStyle = 'rgba(235, 250, 255, 0.75)';
      ctx.fillRect(-lw * 0.5, -lh * 0.42, 8, 8);
      ctx.fillRect(2, -lh * 0.35, 8, 8);
    } else if (tier === 6) {
      // 6: Study Thermos Flask
      const fw = r * 0.46;
      const fh = r * 0.72;
      ctx.fillStyle = '#65498A';
      ctx.strokeStyle = '#D7C2F5';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-fw, -fh * 0.55, fw * 2, fh * 1.38, 7);
      ctx.fill();
      ctx.stroke();
      // Metallic brass cap + band
      ctx.fillStyle = '#E09132';
      ctx.beginPath();
      ctx.roundRect(-fw * 0.72, -fh * 0.9, fw * 1.44, fh * 0.38, 4);
      ctx.fill();
      ctx.fillStyle = '#D7C2F5';
      ctx.fillRect(-fw + 2, -2, fw * 2 - 4, 7);
    } else {
      // 7: Golden Grad Cap
      ctx.fillStyle = '#E09132';
      ctx.strokeStyle = '#FFF0B8';
      ctx.lineWidth = 2;
      // Mortarboard diamond
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.58);
      ctx.lineTo(r * 0.78, -r * 0.12);
      ctx.lineTo(0, r * 0.3);
      ctx.lineTo(-r * 0.78, -r * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Cap crown
      ctx.fillStyle = '#B06A14';
      ctx.beginPath();
      ctx.roundRect(-r * 0.42, r * 0.1, r * 0.84, r * 0.42, 4);
      ctx.fill();
      ctx.stroke();
      // Tassel
      ctx.strokeStyle = '#FFE08A';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.12);
      ctx.quadraticCurveTo(r * 0.56, r * 0.02, r * 0.56, r * 0.52);
      ctx.stroke();
      ctx.fillStyle = '#FFE08A';
      ctx.beginPath();
      ctx.arc(r * 0.56, r * 0.56, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // =========================================================================
  // GAME 1: COFFEE DROP (Mystery Discovery Merge + Drawn Sprites + Pause)
  // =========================================================================
  function mountCoffeeDrop({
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
    const showAimGuide = (prefs.aimGuide || 'on') !== 'off';
    const isBouncy = (prefs.physicsFeel || 'smooth') === 'bouncy';
    const { gravity, bounce, overflowFrames: dangerLimitFrames } = COFFEE_TUNING.physics[diff];
    const bounceRestitution = bounce + (isBouncy ? 0.14 : 0);

    const W = 360;
    const H = 410;
    const TANK_TOP = 68;
    const DANGER_Y = 104;
    const WALL_L = 50;
    const WALL_R = W - 50;
    const FLOOR_Y = H - 16;

    stageEl.innerHTML = `
      <div class="arcade-coffee-layout">
        <canvas class="arcade-crt-canvas" width="${W}" height="${H}" id="arcade-coffee-canvas"></canvas>
        <div class="arcade-coffee-side">
          <div class="arcade-next-box">
            <div class="arcade-mini-kicker mono">NEXT DROP</div>
            <div style="display:flex;align-items:center;gap:8px;">
              <canvas width="46" height="46" id="arcade-coffee-next-canvas"></canvas>
              <div class="arcade-next-pill" id="arcade-coffee-next">Coffee Bean</div>
            </div>
          </div>
          <div class="arcade-tier-chain" id="arcade-coffee-discoveries">
            <div class="arcade-mini-kicker mono" id="arcade-discoveries-title">DISCOVERIES</div>
            <div id="arcade-discoveries-list"></div>
          </div>
        </div>
      </div>
    `;

    const canvas = stageEl.querySelector('#arcade-coffee-canvas');
    const ctx = canvas.getContext('2d');
    const nextEl = stageEl.querySelector('#arcade-coffee-next');
    const nextCanvas = stageEl.querySelector('#arcade-coffee-next-canvas');
    const nextCtx = nextCanvas?.getContext('2d');
    const discTitleEl = stageEl.querySelector('#arcade-discoveries-title');
    const discListEl = stageEl.querySelector('#arcade-discoveries-list');

    let score = 0;
    let gameOver = false;
    let paused = false;
    let aimX = W / 2;
    let curTier = 0;
    let nextTier = pickCoffeeSpawnTier(1);
    const discoveredTiers = new Set([curTier, nextTier]);
    let dropCount = 0;
    let dropCooldown = 0;
    let dangerFrames = 0;
    let highestTierSeen = Math.max(curTier, nextTier);
    let comboChain = 0;
    let lastMergeAt = 0;
    const bodies = [];
    const bursts = [];
    let rafId = null;
    let lastTime = performance.now();
    let acc = 0;

    const redrawDiscoveries = () => {
      if (discTitleEl) {
        discTitleEl.textContent = `DISCOVERIES (${discoveredTiers.size}/${COFFEE_TIERS.length})`;
      }
      if (!discListEl) return;
      discListEl.innerHTML = COFFEE_TIERS.map((t, i) => {
        if (discoveredTiers.has(i)) {
          return `
            <div class="arcade-tier-row is-discovered">
              <canvas class="arcade-tier-icon-canvas" width="22" height="22" data-tier="${i}"></canvas>
              <span>${i + 1}. ${t.short}</span>
            </div>
          `;
        }
        return `
          <div class="arcade-tier-row is-mystery">
            <span class="arcade-tier-mystery mono">?</span>
            <span>Mystery #${i + 1}</span>
          </div>
        `;
      }).join('');
      discListEl.querySelectorAll('.arcade-tier-icon-canvas').forEach((c) => {
        const cctx = c.getContext('2d');
        const idx = Number(c.dataset.tier || 0);
        cctx.clearRect(0, 0, 22, 22);
        drawCoffeeObject(cctx, 11, 11, idx, 9.5, 0);
      });
    };

    const updateNextPreview = () => {
      if (nextEl) nextEl.textContent = COFFEE_TIERS[nextTier].name;
      if (nextCtx) {
        nextCtx.clearRect(0, 0, 46, 46);
        drawCoffeeObject(nextCtx, 23, 23, nextTier, 17, 0);
      }
    };

    redrawDiscoveries();
    updateNextPreview();
    preloadCoffeeSprites(() => {
      redrawDiscoveries();
      updateNextPreview();
    });

    function spawnBall(x, y, tier, isMerge = false) {
      const t = COFFEE_TIERS[tier];
      const clampedX = Math.max(WALL_L + t.radius + 2, Math.min(WALL_R - t.radius - 2, x));
      bodies.push({
        id: Math.random(),
        x: clampedX,
        y,
        vx: (Math.random() - 0.5) * 0.55,
        vy: isMerge ? 0.3 : 0.85,
        angle: (Math.random() - 0.5) * 0.25,
        va: (Math.random() - 0.5) * 0.02,
        r: t.radius,
        tier,
        grace: isMerge ? 4 : 26,
      });
    }

    function pickNextSpawnTier() {
      return pickCoffeeSpawnTier(dropCount + 1);
    }

    function dropCurrent() {
      if (gameOver || paused || dropCooldown > 0) return;
      dropCount += 1;
      spawnBall(aimX, 46, curTier, false);
      audio.drop();
      curTier = nextTier;
      nextTier = pickNextSpawnTier();
      let newlySeen = false;
      if (!discoveredTiers.has(nextTier)) {
        discoveredTiers.add(nextTier);
        newlySeen = true;
      }
      if (newlySeen) redrawDiscoveries();
      updateNextPreview();
      dropCooldown = COFFEE_TUNING.DROP_COOLDOWN_FRAMES;
    }

    const onMouseMove = (e) => {
      if (paused) return;
      const rect = canvas.getBoundingClientRect();
      const scaleX = W / Math.max(1, rect.width);
      aimX = Math.max(WALL_L + 20, Math.min(WALL_R - 20, (e.clientX - rect.left) * scaleX));
    };
    const onCanvasClick = () => dropCurrent();
    const onKeyDown = (e) => {
      if (paused || gameOver) return;
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        e.preventDefault();
        aimX = Math.max(WALL_L + 20, aimX - 18);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        e.preventDefault();
        aimX = Math.min(WALL_R - 20, aimX + 18);
      } else if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        dropCurrent();
      }
    };

    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('click', onCanvasClick);
    window.addEventListener('keydown', onKeyDown);

    function stepFixed() {
      if (dropCooldown > 0) dropCooldown -= 1;

      for (const b of bodies) {
        b.vy += gravity;
        b.vx *= 0.99;
        b.vy *= 0.995;
        b.x += b.vx;
        b.y += b.vy;
        b.angle += b.vx * 0.015 + b.va;
        b.va *= 0.96;
        if (b.grace > 0) b.grace -= 1;
      }

      for (let iter = 0; iter < 5; iter++) {
        for (const b of bodies) {
          if (b.x - b.r < WALL_L) {
            b.x = WALL_L + b.r;
            b.vx = Math.abs(b.vx) * (bounceRestitution + 0.16);
          }
          if (b.x + b.r > WALL_R) {
            b.x = WALL_R - b.r;
            b.vx = -Math.abs(b.vx) * (bounceRestitution + 0.16);
          }
          if (b.y + b.r > FLOOR_Y) {
            b.y = FLOOR_Y - b.r;
            b.vy = -Math.abs(b.vy) * bounceRestitution;
            b.vx *= 0.9;
          }
        }

        const mergedIds = new Set();
        const toAdd = [];

        for (let i = 0; i < bodies.length; i++) {
          const a = bodies[i];
          if (mergedIds.has(a.id)) continue;
          for (let j = i + 1; j < bodies.length; j++) {
            const b = bodies[j];
            if (mergedIds.has(b.id)) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy;
            const minD = a.r + b.r;
            if (distSq < minD * minD) {
              if (a.tier === b.tier && a.tier < COFFEE_TIERS.length - 1) {
                mergedIds.add(a.id);
                mergedIds.add(b.id);
                const nextT = a.tier + 1;
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                toAdd.push({ x: mx, y: my, tier: nextT });

                const nowMs = performance.now();
                comboChain = nowMs - lastMergeAt < 1400 ? Math.min(4, comboChain + 1) : 1;
                lastMergeAt = nowMs;
                const pts = COFFEE_TIERS[nextT].points * comboChain;
                score += pts;
                onScore(score);
                audio.merge(nextT);
                bursts.push({
                  x: mx,
                  y: my,
                  r: COFFEE_TIERS[nextT].radius,
                  alpha: 1,
                  label: comboChain > 1 ? `CHAIN x${comboChain} +${pts}` : `+${pts}`,
                });
                if (!discoveredTiers.has(nextT)) {
                  discoveredTiers.add(nextT);
                  redrawDiscoveries();
                  bursts.push({
                    x: mx,
                    y: my - 16,
                    r: COFFEE_TIERS[nextT].radius + 8,
                    alpha: 1,
                    label: `NEW: ${COFFEE_TIERS[nextT].short.toUpperCase()}!`,
                  });
                }
                if (nextT > highestTierSeen) {
                  highestTierSeen = nextT;
                  const pool = GAME_QUIPS.coffee_drop.milestone;
                  onQuip(pool[Math.floor(Math.random() * pool.length)]);
                }
                break;
              }
              const dist = Math.sqrt(distSq) || 0.001;
              const overlap = (minD - dist) * 0.52;
              const nx = dx / dist;
              const ny = dy / dist;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;

              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const vn = rvx * nx + rvy * ny;
              if (vn < 0) {
                const imp = -1.12 * vn * 0.5;
                a.vx -= imp * nx;
                a.vy -= imp * ny;
                b.vx += imp * nx;
                b.vy += imp * ny;
              }
            }
          }
        }

        if (mergedIds.size > 0) {
          for (let i = bodies.length - 1; i >= 0; i--) {
            if (mergedIds.has(bodies[i].id)) bodies.splice(i, 1);
          }
          for (const add of toAdd) {
            spawnBall(add.x, add.y, add.tier, true);
          }
        }
      }

      const overflowing = bodies.some((b) => b.grace <= 0 && b.y - b.r < DANGER_Y);
      if (overflowing) {
        dangerFrames += 1;
        if (dangerFrames > dangerLimitFrames) {
          gameOver = true;
          audio.lose();
          onFinish(score);
        }
      } else {
        dangerFrames = Math.max(0, dangerFrames - 2);
      }
    }

    function render(frameScale = 1) {
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#140E09';
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = '#6A4426';
      ctx.lineWidth = 3;
      ctx.strokeRect(WALL_L, TANK_TOP, WALL_R - WALL_L, FLOOR_Y - TANK_TOP);

      if (dangerFrames > 8) {
        const ratio = Math.min(1, dangerFrames / dangerLimitFrames);
        ctx.fillStyle = `rgba(223, 100, 73, ${(0.08 + ratio * 0.16).toFixed(3)})`;
        ctx.fillRect(WALL_L + 2, TANK_TOP + 2, WALL_R - WALL_L - 4, DANGER_Y - TANK_TOP);
      }

      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = dangerFrames > 14 ? '#DF6449' : 'rgba(223, 100, 73, 0.56)';
      ctx.lineWidth = dangerFrames > 14 ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.moveTo(WALL_L + 4, DANGER_Y);
      ctx.lineTo(WALL_R - 4, DANGER_Y);
      ctx.stroke();
      ctx.restore();

      if (dangerFrames > 14) {
        const pct = Math.min(100, Math.round((dangerFrames / dangerLimitFrames) * 100));
        ctx.save();
        ctx.fillStyle = '#DF6449';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`OVERFLOW ${pct}%`, WALL_R - 8, DANGER_Y - 5);
        ctx.restore();
      }

      if (!gameOver && dropCooldown <= 0) {
        const held = COFFEE_TIERS[curTier];
        const clampedAim = Math.max(WALL_L + held.radius + 2, Math.min(WALL_R - held.radius - 2, aimX));
        if (showAimGuide) {
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = 'rgba(255, 190, 85, 0.26)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(clampedAim, 42 + held.radius);
          ctx.lineTo(clampedAim, FLOOR_Y);
          ctx.stroke();
          ctx.restore();
        }
        drawCoffeeObject(ctx, clampedAim, 40, curTier, held.radius, 0);
      }

      for (const b of bodies) {
        drawCoffeeObject(ctx, b.x, b.y, b.tier, b.r, b.angle);
      }

      for (let i = bursts.length - 1; i >= 0; i--) {
        const p = bursts[i];
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.strokeStyle = '#FFBE55';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + (1 - p.alpha) * 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#FFE08A';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(p.label, p.x, p.y - (1 - p.alpha) * 20);
        ctx.restore();
        p.alpha -= 0.032 * frameScale;
        if (p.alpha <= 0) bursts.splice(i, 1);
      }
    }

    function loop(now) {
      const frameScale = paused ? 0 : Math.min(80, Math.max(0, now - lastTime)) / (1000 / 60);
      if (!paused) {
        const dtMs = Math.min(80, Math.max(0, now - lastTime));
        lastTime = now;
        acc += dtMs;
        const stepMs = 1000 / 60;
        while (acc >= stepMs && !gameOver) {
          stepFixed();
          acc -= stepMs;
        }
      } else {
        lastTime = now;
      }
      render(frameScale);
      if (!gameOver) {
        rafId = requestAnimationFrame(loop);
      }
    }
    rafId = requestAnimationFrame(loop);

    registerPauseHandler?.((p) => {
      paused = Boolean(p);
      if (!paused) lastTime = performance.now();
    });

    registerCleanup(() => {
      if (rafId) cancelAnimationFrame(rafId);
      canvas.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('click', onCanvasClick);
      window.removeEventListener('keydown', onKeyDown);
    });
  }

  const api = {
    COFFEE_TUNING,
    pickCoffeeSpawnTier,
    preloadCoffeeSprites,
    drawCoffeeObject,
    mountCoffeeDrop,
  };
  parts.coffeeDrop = api;
  registerGame({ id: 'coffee_drop', config: GAME_CONFIGS.coffee_drop, preload: () => preloadCoffeeSprites(), create: (stageEl, opts) => mountCoffeeDrop({ ...opts, stageEl }) });
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
