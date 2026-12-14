// Kip Break Arcade: Warm-Studio mini Kip (canvas + SVG) and the CRT zoom-in intro.
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});
  const { ARCADE_PHOSPHOR_MAP, readActiveKipCustom } = inNode ? require('./catalog') : parts.catalog;
  const { drawArt } = inNode ? require('./art') : parts.art;

  // =========================================================================
  // MINI-KIP (WARM-STUDIO CRT): painted canvas sprite + inline SVG
  // =========================================================================
  // Cells of the kip sheet, in order. Running and jumping poses lift the shell to show the legs.
  const KIP_POSES = Object.freeze({ idle: 0, run1: 1, run2: 2, run3: 3, run4: 4, jump: 5 });
  const KIP_ACCESSORY_CELLS = Object.freeze({ glasses: 6, headphones: 7, grad_cap: 8 });
  const KIP_FACES = Object.freeze(['>_', '^_^', 'O_O', 'X_X', '>_<']);
  const KIP_SCREEN_ROWS = Object.freeze(['amber', 'mint', 'coral', 'ice', 'paper']);

  /** (x, y, w, h) is Kip's shell; feet, tassel and accessories are painted around it. */
  function drawMiniKipCanvas(ctx, x, y, w, h, face = '>_', bob = 0, shield = false, opts = {}) {
    const custom = opts.custom || readActiveKipCustom();
    const theme = opts.phosphorTheme || custom.phosphorTheme || 'amber';
    const acc = opts.accessories || custom.accessories || {};
    const pose = KIP_POSES[opts.pose] ? opts.pose : 'idle';
    const sx = w / 76;
    const sy = h / 59;

    ctx.save();
    ctx.translate(x, y + bob);

    if (shield) {
      ctx.strokeStyle = 'rgba(88, 178, 186, 0.9)';
      ctx.fillStyle = 'rgba(88, 178, 186, 0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, Math.max(w, h) * 0.68, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const layerY = -28 * sy;
    drawArt(ctx, 'kip', KIP_POSES[pose], -18 * sx, pose === 'idle' ? layerY : -22 * sy, 112 * sx, 100 * sy);
    const row = Math.max(0, KIP_SCREEN_ROWS.indexOf(theme));
    const col = Math.max(0, KIP_FACES.indexOf(face));
    drawArt(ctx, 'screens', row * KIP_FACES.length + col, 9 * sx, 11 * sy, 43 * sx, 36 * sy);
    for (const [key, cell] of Object.entries(KIP_ACCESSORY_CELLS)) {
      if (acc[key]) drawArt(ctx, 'kip', cell, -18 * sx, layerY, 112 * sx, 100 * sy);
    }
    ctx.restore();
  }

  /**
   * The runner's crouch is its own painting (a squashed idle sprite distorted the knob and face).
   * (x, groundY) is the left edge of Kip's box on the ground; the art is 72x40 units around it.
   */
  function drawDuckingKipCanvas(ctx, x, groundY, { frame = 0, hurt = false, shield = false, custom = readActiveKipCustom() } = {}) {
    const row = Math.max(0, KIP_SCREEN_ROWS.indexOf(custom.phosphorTheme || 'amber'));
    const acc = custom.accessories || {};
    const draw = (cell) => drawArt(ctx, 'duck', cell, x - 8, groundY - 38, 72, 40);
    ctx.save();
    if (shield) {
      ctx.strokeStyle = 'rgba(88, 178, 186, 0.9)';
      ctx.fillStyle = 'rgba(88, 178, 186, 0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x + 30, groundY - 17, 36, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    draw(frame % 2);
    draw((hurt ? 10 : 5) + row);
    if (acc.headphones) draw(3);
    if (acc.glasses) draw(2);
    if (acc.grad_cap) draw(4);
    ctx.restore();
  }

  function buildMiniKipSvg({ face = '>_', phosphorTheme, accessories, idPrefix = 'mk_', solved = false, size = 62 } = {}) {
    const custom = readActiveKipCustom();
    const themeKey = phosphorTheme || custom.phosphorTheme || 'amber';
    const pTheme = ARCADE_PHOSPHOR_MAP[themeKey] || ARCADE_PHOSPHOR_MAP.amber;
    const acc = accessories || custom.accessories || {};
    const p = String(idPrefix || 'mk_').replace(/[^A-Za-z0-9_-]/g, '');

    let faceMarkup = '';
    if (face === '^_^' || solved) {
      faceMarkup = `
        <path d="M26 35 Q31 29 36 35" fill="none" stroke="${pTheme.primary}" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M46 35 Q51 29 56 35" fill="none" stroke="${pTheme.primary}" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M34 44 Q41 50 48 44" fill="none" stroke="${pTheme.primary}" stroke-width="2.4" stroke-linecap="round"/>
      `;
    } else if (face === 'O_O') {
      faceMarkup = `
        <circle cx="31" cy="34" r="4.2" fill="none" stroke="${pTheme.primary}" stroke-width="2.4"/>
        <circle cx="51" cy="34" r="4.2" fill="none" stroke="${pTheme.primary}" stroke-width="2.4"/>
        <circle cx="41" cy="46" r="2.2" fill="${pTheme.primary}"/>
      `;
    } else if (face === 'X_X') {
      faceMarkup = `
        <path d="M27 30 L35 38 M35 30 L27 38 M47 30 L55 38 M55 30 L47 38" stroke="#DF6449" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M34 47 Q41 42 48 47" fill="none" stroke="${pTheme.primary}" stroke-width="2.2" stroke-linecap="round"/>
      `;
    } else {
      faceMarkup = `
        <path d="M26 30 L34 34 L26 38" fill="none" stroke="${pTheme.primary}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="46" y="36" width="10" height="3" rx="1.2" fill="${pTheme.primary}"/>
        <path d="M35 45 Q41 49 47 45" fill="none" stroke="${pTheme.primary}" stroke-width="2.4" stroke-linecap="round"/>
      `;
    }

    const glassesSvg = acc.glasses
      ? `
        <circle cx="31" cy="35" r="6.5" fill="none" stroke="#F7D382" stroke-width="1.3"/>
        <circle cx="51" cy="35" r="6.5" fill="none" stroke="#F7D382" stroke-width="1.3"/>
        <line x1="37.5" y1="35" x2="44.5" y2="35" stroke="#F7D382" stroke-width="1.2"/>
      `
      : '';
    const headphonesSvg = acc.headphones
      ? `
        <path d="M8 38 C8 8, 88 8, 88 38" fill="none" stroke="#2B201B" stroke-width="4" stroke-linecap="round"/>
        <rect x="3" y="31" width="7" height="19" rx="3" fill="#2B201B" stroke="#D99B38" stroke-width="1.2"/>
        <rect x="86" y="31" width="7" height="19" rx="3" fill="#2B201B" stroke="#D99B38" stroke-width="1.2"/>
      `
      : '';
    const gradCapSvg = acc.grad_cap
      ? `
        <polygon points="48,2 72,9 48,16 24,9" fill="#2A211E" stroke="#D99B38" stroke-width="1.2"/>
      `
      : '';

    return `
      <svg viewBox="0 0 96 76" width="${size}" height="${Math.round((size * 76) / 96)}" class="arcade-warm-kip-svg" aria-hidden="true">
        <defs>
          <linearGradient id="${p}chassis" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#D9643A"/>
            <stop offset="55%" stop-color="#B04221"/>
            <stop offset="100%" stop-color="#742812"/>
          </linearGradient>
          <radialGradient id="${p}screen" cx="48%" cy="44%" r="60%">
            <stop offset="0%" stop-color="${pTheme.top}"/>
            <stop offset="100%" stop-color="${pTheme.bot}"/>
          </radialGradient>
          <linearGradient id="${p}brass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#F7D382"/>
            <stop offset="60%" stop-color="#D99B38"/>
            <stop offset="100%" stop-color="#8C5B14"/>
          </linearGradient>
        </defs>
        ${headphonesSvg}
        <rect x="18" y="67" width="12" height="5" rx="2" fill="#17120F"/>
        <rect x="66" y="67" width="12" height="5" rx="2" fill="#17120F"/>
        <rect x="10" y="10" width="76" height="59" rx="12" fill="url(#${p}chassis)" stroke="#3D170C" stroke-width="2"/>
        <rect x="16" y="18" width="49" height="42" rx="7" fill="#241B17" stroke="#4A271B" stroke-width="1.3"/>
        <rect x="19" y="21" width="43" height="36" rx="5" fill="url(#${p}screen)" stroke="#703E1A" stroke-width="1.2"/>
        ${faceMarkup}
        ${glassesSvg}
        <rect x="68" y="20" width="13" height="38" rx="4" fill="#241914" stroke="#4D291C" stroke-width="1"/>
        <circle cx="74.5" cy="30" r="4.5" fill="url(#${p}brass)" stroke="#5A390D" stroke-width="1"/>
        <line x1="74.5" y1="30" x2="77" y2="27" stroke="#241508" stroke-width="1.4" stroke-linecap="round"/>
        <line x1="70.5" y1="44" x2="78.5" y2="44" stroke="#0E0A08" stroke-width="1.4"/>
        <line x1="70.5" y1="49" x2="78.5" y2="49" stroke="#0E0A08" stroke-width="1.4"/>
        <circle cx="17" cy="13" r="2.6" fill="url(#${p}brass)"/>
        <path d="M16 15 Q9 22 9 32" fill="none" stroke="#E5A93B" stroke-width="2" stroke-linecap="round"/>
        <polygon points="6,32 12,32 13,40 5,40" fill="#F7D382"/>
        <circle cx="60" cy="64" r="1.8" fill="${solved ? '#7AE099' : pTheme.glow}"/>
        ${gradCapSvg}
      </svg>
    `;
  }

  // =========================================================================
  // KIP CRT ZOOM-IN INTRO TRANSITION + CABINET CONTROLLER
  // =========================================================================
  function buildKipZoomSvg(compCtx = {}) {
    const Comp = typeof window !== 'undefined' ? window.PolyKitCompanion : null;
    const custom = compCtx.custom || readActiveKipCustom();
    const level = Math.max(1, Number(compCtx.level) || 1);
    if (Comp && typeof Comp.buildCompanionSceneSvg === 'function') {
      return Comp.buildCompanionSceneSvg({
        mood: 'pomodoro_done',
        vibe: 'lofi',
        lampOn: true,
        weather: custom.windowScene && custom.windowScene !== 'auto' ? custom.windowScene : 'stars',
        speakerOn: true,
        level,
        custom,
        phosphorTheme: custom.phosphorTheme || 'amber',
        accessories: custom.accessories || {},
        idPrefix: 'zoom_',
      });
    }
    return `
      <svg viewBox="0 0 360 214" class="crt-scene-svg" role="img" aria-label="Kip CRT Intro">
        <defs>
          <linearGradient id="zoom_fb_chassis" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#D9643A" />
            <stop offset="100%" stop-color="#742812" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="360" height="214" fill="#14181A" />
        <rect x="96" y="48" width="160" height="130" rx="24" fill="url(#zoom_fb_chassis)" stroke="#3D170C" stroke-width="2" />
        <rect x="113" y="70" width="102" height="84" rx="11" fill="#18100A" stroke="#703E1A" stroke-width="1.5" />
      </svg>
    `;
  }

  const api = {
    drawMiniKipCanvas,
    drawDuckingKipCanvas,
    buildMiniKipSvg,
    buildKipZoomSvg,
  };
  parts.kipSprites = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
