// Kip Break Arcade: themed title banner for each game menu.
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});
  const { getGameMeta, readActiveKipCustom } = inNode ? require('./catalog') : parts.catalog;
  const { buildMiniKipSvg } = inNode ? require('./kipSprites') : parts.kipSprites;

  function buildGameMenuHero(gameId, prefs = {}) {
    const meta = getGameMeta(gameId);
    const custom = readActiveKipCustom();
    const kipPortrait = buildMiniKipSvg({
      face: gameId === 'late_lecture' ? 'O_O' : gameId === 'lofi_tapper' ? '^_^' : '>_',
      phosphorTheme: prefs?.phosphorTheme || custom.phosphorTheme || 'amber',
      accessories: custom.accessories || {},
      idPrefix: `hero_${gameId}_`,
      size: 66,
    });

    if (gameId === 'coffee_drop') {
      return `
        <div class="arcade-hero-banner is-hero-coffee is-title-showcase">
          <div class="arcade-hero-backdrop-grid" aria-hidden="true"></div>
          <div class="arcade-hero-left">
            <div class="arcade-hero-kicker mono">ROASTERY SYNTHESIS LAB · EDITION 01</div>
            <h3 class="arcade-hero-title">${meta.title}</h3>
            <div class="arcade-hero-lead">Discover every secret recipe as you merge up the brew chain!</div>
          </div>
          <div class="arcade-hero-art arcade-hero-coffee-art">
            <img src="../../assets/arcade/coffee/tier_0_bean.png" alt="" class="arcade-hero-sprite" />
            <span class="arcade-hero-arrow">+</span>
            <img src="../../assets/arcade/coffee/tier_2_espresso.png" alt="" class="arcade-hero-sprite is-center" />
            <span class="arcade-hero-arrow">=</span>
            <span class="arcade-hero-mystery mono">?</span>
          </div>
        </div>
      `;
    }
    if (gameId === 'cup_shuffle') {
      return `
        <div class="arcade-hero-banner is-hero-shuffle is-title-showcase">
          <div class="arcade-hero-backdrop-grid" aria-hidden="true"></div>
          <div class="arcade-hero-left">
            <div class="arcade-hero-kicker mono">ESPRESSO BAR SHELL TABLE · EDITION 02</div>
            <h3 class="arcade-hero-title">${meta.title}</h3>
            <div class="arcade-hero-lead">Keep your eyes glued on the Golden Bean as cups multiply from 3 to 5.</div>
          </div>
          <div class="arcade-hero-art arcade-hero-stage-art">
            ${kipPortrait}
            <svg viewBox="0 0 128 64" class="arcade-hero-svg" aria-hidden="true">
              <rect x="4" y="48" width="120" height="10" rx="3" fill="#2A1B12" stroke="#6E4427" stroke-width="1.2"/>
              <path d="M12 18 L34 18 L39 48 L7 48 Z" fill="#C9552E" stroke="#4A1B0D" stroke-width="1.6"/>
              <ellipse cx="64" cy="47" rx="8" ry="4.5" fill="#FFBE55"/>
              <path d="M53 8 L75 8 L80 38 L48 38 Z" fill="#C9552E" stroke="#4A1B0D" stroke-width="1.6"/>
              <path d="M94 18 L116 18 L121 48 L89 48 Z" fill="#C9552E" stroke="#4A1B0D" stroke-width="1.6"/>
            </svg>
          </div>
        </div>
      `;
    }
    if (gameId === 'signal_untangle') {
      const mint = prefs?.phosphorTheme === 'mint' || custom.phosphorTheme === 'mint';
      const glowC = mint ? '#6FE0A8' : '#FFBE55';
      return `
        <div class="arcade-hero-banner is-hero-signal is-title-showcase">
          <div class="arcade-hero-backdrop-grid" aria-hidden="true"></div>
          <div class="arcade-hero-left">
            <div class="arcade-hero-kicker mono">CRT DIAGNOSTIC BENCH · EDITION 03</div>
            <h3 class="arcade-hero-title">${meta.title}</h3>
            <div class="arcade-hero-lead">Route clean current from Pin 1 straight into Kip's warm cathode.</div>
          </div>
          <div class="arcade-hero-art arcade-hero-stage-art">
            <svg viewBox="0 0 100 62" class="arcade-hero-svg" aria-hidden="true">
              <rect x="4" y="8" width="92" height="46" rx="7" fill="#100D0A" stroke="${glowC}" stroke-opacity="0.4"/>
              <path d="M12 31 L34 31 L34 18 L60 18 L60 44 L86 44" fill="none" stroke="${glowC}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
              <circle cx="12" cy="31" r="4" fill="${glowC}"/>
              <circle cx="86" cy="44" r="4.5" fill="#7AE099"/>
            </svg>
            ${kipPortrait}
          </div>
        </div>
      `;
    }
    if (gameId === 'late_lecture') {
      return `
        <div class="arcade-hero-banner is-hero-runner is-title-showcase">
          <div class="arcade-hero-backdrop-grid" aria-hidden="true"></div>
          <div class="arcade-hero-left">
            <div class="arcade-hero-kicker mono">ISA TOWN CAMPUS SPRINT · EDITION 04</div>
            <h3 class="arcade-hero-title">${meta.title}</h3>
            <div class="arcade-hero-lead">Dash across campus! Hop the textbooks, duck the paper planes, and watch the pace climb.</div>
          </div>
          <div class="arcade-hero-art arcade-hero-stage-art">
            ${kipPortrait}
            <svg viewBox="0 0 110 64" class="arcade-hero-svg" aria-hidden="true">
              <line x1="6" y1="54" x2="104" y2="54" stroke="#E09132" stroke-width="2"/>
              <path d="M10 38 Q40 12 72 34" fill="none" stroke="#FFBE55" stroke-width="1.6" stroke-dasharray="3 3"/>
              <rect x="52" y="34" width="15" height="20" rx="2" fill="#58B2BA"/>
              <rect x="52" y="24" width="15" height="10" rx="2" fill="#E09132"/>
              <rect x="82" y="30" width="18" height="24" rx="2" fill="#3B1814" stroke="#DF6449" stroke-width="1.5"/>
            </svg>
          </div>
        </div>
      `;
    }
    return `
      <div class="arcade-hero-banner is-hero-lofi is-title-showcase">
        <div class="arcade-hero-backdrop-grid" aria-hidden="true"></div>
        <div class="arcade-hero-left">
          <div class="arcade-hero-kicker mono">KIP SIDE-A CASSETTE DECK · EDITION 05</div>
          <h3 class="arcade-hero-title">${meta.title}</h3>
          <div class="arcade-hero-lead">Chill 45s groove, 3-Strike Endless, or 4-Lane Hardcore survival.</div>
        </div>
        <div class="arcade-hero-art arcade-hero-stage-art">
          ${kipPortrait}
          <svg viewBox="0 0 108 62" class="arcade-hero-svg" aria-hidden="true">
            <rect x="6" y="8" width="96" height="46" rx="8" fill="#1B130E" stroke="#6E4427" stroke-width="1.6"/>
            <rect x="16" y="16" width="76" height="22" rx="4" fill="#100B08" stroke="rgba(255,190,85,0.28)"/>
            <circle cx="34" cy="27" r="6.5" fill="#E09132" fill-opacity="0.25" stroke="#FFBE55" stroke-width="1.5"/>
            <circle cx="74" cy="27" r="6.5" fill="#58B2BA" fill-opacity="0.25" stroke="#58B2BA" stroke-width="1.5"/>
            <rect x="28" y="44" width="52" height="5" rx="2" fill="#382519"/>
          </svg>
        </div>
      </div>
    `;
  }

  const api = {
    buildGameMenuHero,
  };
  parts.menuHero = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
