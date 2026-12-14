// Kip desk scene builder: phosphor tint, window backdrop, desk upgrades, accessories, full scene SVG.
// Moved verbatim from deskCompanion.js (Stage R4, move only). Keep `idPrefix` namespacing and scene-cache keys.
(function (root) {
  'use strict';
  const { KIP_ACCESSORIES, unlockLevelOf } = root.PolyKitKipData || require('./data.js');
  const { resolvePhosphorTheme, loadKipCustomization } = root.PolyKitKipLevels || require('./levels.js');
  const { renderScreenFace } = root.PolyKitKipScreenFace || require('./screenFace.js');

  function applyPhosphorTint(svgHtml, phosphorThemeId = 'amber') {
    const theme = resolvePhosphorTheme(phosphorThemeId);
    if (!theme || theme.id === 'amber') return svgHtml;
    return String(svgHtml)
      .replace(/#FFBE55/gi, theme.primary)
      .replace(/#E09132/gi, theme.glow)
      .replace(/#FFF3D1/gi, theme.secondary);
  }

  function buildScreenFaceContent(mood, opts = {}) {
    // Desktop-pet faces (curious, sleepy, playful, carried) come from kip/petFaces.js.
    const pet = root.PolyKitKipPetFaces || (typeof require === 'function' ? require('./petFaces.js') : null);
    // B7: the CRT can show the Pomodoro countdown instead of a face.
    const pomoScreen = opts.screenMode === 'pomodoro' && opts.pomo && !opts.pokeFace
      ? (root.PolyKitKipPomodoroScreen || (typeof require === 'function' ? require('./pomodoroScreen.js') : null))
      : null;
    if (pomoScreen) return applyPhosphorTint(pomoScreen.renderPomodoroScreen(opts.pomo), opts.phosphorTheme || 'amber');
    const raw = (pet && pet.renderPetFace(opts.pokeFace || mood)) || renderScreenFace(mood, opts.vibe || 'study', opts.pokeFace || null);
    return applyPhosphorTint(raw, opts.phosphorTheme || 'amber');
  }

  // Painted Stage K7 art, placed in the scene's own 360x214 units.
  function art(name, x, y, width, height) {
    return `<image href="../../assets/kip/${name}.png" x="${x}" y="${y}" width="${width}" height="${height}" />`;
  }

  function renderWindowBackdrop(weather, lampOn, p = '', level = 1) {
    const skyFill =
      weather === 'sunset'
        ? `url(#${p}crtSkySunset)`
        : weather === 'stars' || weather === 'shooting_stars' || weather === 'skyline_lights'
          ? `url(#${p}crtSkyStars)`
          : `url(#${p}crtSkyRain)`;

    let skyDetails = '';
    if (weather === 'rain') {
      skyDetails = `
        <path d="M254 34 A10 10 0 1 0 266 46 A8 8 0 1 1 254 34 Z" fill="#D5E4E8" opacity="0.45" />
        <g stroke="#8AC7D0" stroke-width="1.4" stroke-linecap="round" opacity="0.65">
          <line class="crt-rain crt-rain-1" x1="205" y1="24" x2="198" y2="42" />
          <line class="crt-rain crt-rain-2" x1="224" y1="30" x2="217" y2="50" />
          <line class="crt-rain crt-rain-3" x1="244" y1="22" x2="237" y2="40" />
          <line class="crt-rain crt-rain-1" x1="264" y1="36" x2="257" y2="56" />
          <line class="crt-rain crt-rain-2" x1="215" y1="56" x2="208" y2="74" />
          <line class="crt-rain crt-rain-3" x1="250" y1="54" x2="243" y2="74" />
        </g>
      `;
    } else if (weather === 'shooting_stars') {
      skyDetails = `
        ${art('window_shooting_stars', 195, 19, 78, 62)}
        <circle class="crt-star" cx="204" cy="27" r="1.2" fill="#FFF2CE" />
        <circle class="crt-star crt-star-2" cx="225" cy="48" r="1" fill="#8AC7D0" />
        <g class="crt-shooting-star" stroke="#FFF3D1" stroke-linecap="round">
          <line x1="209" y1="36" x2="225" y2="27" stroke-width="1" />
          <circle cx="209" cy="36" r="1.4" fill="#FFBE55" stroke="none" />
        </g>
        <g class="crt-shooting-star crt-shooting-star-2" stroke="#8AC7D0" stroke-linecap="round">
          <line x1="237" y1="58" x2="251" y2="50" stroke-width="1" />
          <circle cx="237" cy="58" r="1.3" fill="#E5F7FF" stroke="none" />
        </g>
      `;
    } else if (weather === 'skyline_lights') {
      skyDetails = `
        ${art('window_skyline', 195, 19, 78, 62)}
        <circle class="crt-star" cx="204" cy="25" r="1.1" fill="#FFF2CE" />
        <circle class="crt-star crt-star-2" cx="258" cy="28" r="1.2" fill="#FFF2CE" />
        <rect class="crt-star" x="230" y="55" width="1.8" height="2.4" fill="#FFBE55" />
        <rect class="crt-star crt-star-2" x="257" y="64" width="1.8" height="2.4" fill="#8AC7D0" />
      `;
    } else if (weather === 'stars') {
      skyDetails = `
        <path d="M250 28 A11 11 0 1 0 264 42 A9 9 0 1 1 250 28 Z" fill="#F8CB77" />
        <circle class="crt-star" cx="204" cy="30" r="1.5" fill="#FFF2CE" />
        <circle class="crt-star crt-star-2" cx="223" cy="24" r="1.2" fill="#FFF2CE" />
        <circle class="crt-star" cx="234" cy="44" r="1.4" fill="#8AC7D0" />
        <circle class="crt-star crt-star-2" cx="212" cy="54" r="1.1" fill="#FFF2CE" />
        <circle class="crt-star" cx="262" cy="58" r="1.5" fill="#FFF2CE" />
      `;
    } else {
      skyDetails = `
        <circle cx="235" cy="60" r="18" fill="#F29B4B" opacity="0.65" />
        <path d="M196 50 Q212 44 228 51 Q244 46 270 53 L270 64 L196 64 Z" fill="#8A3D28" opacity="0.45" />
      `;
    }

    const stringLights =
      level >= unlockLevelOf('string_lights')
        ? `
          <g class="crt-string-lights">
            ${art('string_lights', 194, 18, 80, 14)}
            <circle class="crt-string-bulb" cx="204" cy="26" r="2.4" fill="#FFBE55" fill-opacity="0.45" />
            <circle class="crt-string-bulb is-alt" cx="216" cy="27" r="2.4" fill="#FF9678" fill-opacity="0.45" />
            <circle class="crt-string-bulb" cx="226" cy="25" r="2.4" fill="#7CF2B8" fill-opacity="0.45" />
            <circle class="crt-string-bulb is-alt" cx="243" cy="25" r="2.4" fill="#84D9FF" fill-opacity="0.45" />
            <circle class="crt-string-bulb" cx="255" cy="27" r="2.4" fill="#FFBE55" fill-opacity="0.45" />
            <circle class="crt-string-bulb is-alt" cx="266" cy="26" r="2.4" fill="#FF9678" fill-opacity="0.45" />
          </g>
        `
        : '';

    // Distant campus roofline silhouette
    const roofline = `
        <path d="M195 72 L206 72 L206 62 L220 62 L220 69 L236 69 L236 58 L252 58 L252 68 L273 68 L273 81 L195 81 Z" fill="#10171A" opacity="0.88" />
        <rect x="240" y="62" width="3" height="4" fill="#E09132" opacity="0.7" />
        <rect x="246" y="62" width="3" height="4" fill="#58B2BA" opacity="0.6" />
        <rect x="210" y="66" width="3" height="3" fill="#E09132" opacity="0.55" />
    `;

    return `
      <g class="comp-hit" data-comp-hit="window" role="button" tabindex="0" aria-label="Change window weather">
        <title>Click window to change weather</title>
        <rect x="190" y="14" width="88" height="72" rx="7" fill="${lampOn ? '#2A221E' : '#181412'}" stroke="#3E3028" stroke-width="2" />
        <rect x="195" y="19" width="78" height="62" rx="4" fill="${skyFill}" />
        ${skyDetails}
        ${weather === 'skyline_lights' ? '' : roofline}
        <!-- Window frame mullions -->
        <line x1="234" y1="19" x2="234" y2="81" stroke="#2D231D" stroke-width="2" />
        <line x1="195" y1="52" x2="273" y2="52" stroke="#2D231D" stroke-width="1.6" />
        ${stringLights}
      </g>
    `;
  }

  function renderDeskUpgradesSvg(level = 1, p = '') {
    let out = '';

    // Lv 8+: Cozy stitched desk keyboard/wristpad accent along front mat edge
    if (level >= unlockLevelOf('desk_mat_accent')) {
      out += `
        <g class="crt-prop-desk-keys">
          ${art('desk_keys', 126, 184, 100, 18)}
        </g>
      `;
    }

    // Lv 14+: Campus Polaroids pinned beside the window
    if (level >= unlockLevelOf('polaroids')) {
      out += `
        <g class="crt-prop-polaroids">
          ${art('polaroids', 276, 75, 52, 36)}
        </g>
      `;
    }

    // Lv 17+: Floating wood wall shelf + campus Trophy Cup
    if (level >= unlockLevelOf('shelf_trophy')) {
      out += `
        <g class="crt-prop-shelf-trophy">
          ${art('shelf_trophy', 76, 10, 50, 32)}
        </g>
      `;
    }

    return out;
  }

  // Lv 2+: the evolving succulent sits front-right of Kip, so it is drawn after the CRT.
  function renderSucculentSvg(level = 1) {
    if (level < unlockLevelOf('succulent_1')) return '';
    const stage = level >= unlockLevelOf('succulent_3') ? 3 : level >= unlockLevelOf('succulent_2') ? 2 : 1;
    return `
      <g class="crt-succulent is-stage-${stage}">
        ${art(`succulent_${stage}`, 228, 164, 40, 44)}
      </g>
    `;
  }

  function renderKipAccessoriesSvg(accessories = {}, level = 1, p = '') {
    let out = '';
    const hasGlasses = Boolean(accessories.glasses) && level >= KIP_ACCESSORIES.glasses.unlockLevel;
    const hasHeadphones = Boolean(accessories.headphones) && level >= KIP_ACCESSORIES.headphones.unlockLevel;
    const hasGradCap = Boolean(accessories.grad_cap) && level >= KIP_ACCESSORIES.grad_cap.unlockLevel;

    if (hasHeadphones) {
      out += `
        <g class="crt-acc-headphones">
          ${art('headphones', 82, 38, 188, 86)}
        </g>
      `;
    }

    if (hasGlasses) {
      out += `
        <g class="crt-acc-glasses">
          ${art('glasses', 113, 85, 96, 36)}
        </g>
      `;
    }

    if (hasGradCap) {
      out += `
        <g class="crt-acc-gradcap">
          ${art('grad_cap', 122, 18, 108, 52)}
        </g>
      `;
    }

    return out;
  }

  function buildCompanionSceneSvg(opts = {}) {
    const mood = opts.mood || 'due_study';
    const vibe = opts.vibe || 'study';
    const lampOn = opts.lampOn !== false;
    const level = Math.max(1, Number(opts.level) || 1);
    const custom = opts.custom || loadKipCustomization(level);
    const weather =
      opts.windowScene && opts.windowScene !== 'auto'
        ? opts.windowScene
        : custom.windowScene && custom.windowScene !== 'auto'
          ? custom.windowScene
          : opts.weather || 'rain';
    const phosphorThemeId = opts.phosphorTheme || custom.phosphorTheme || 'amber';
    const phosphor = resolvePhosphorTheme(phosphorThemeId);
    const accessories = opts.accessories || custom.accessories || {};
    const speakerOn = opts.speakerOn !== false;
    const pokeFace = opts.pokeFace || null;
    const steamBoost = Boolean(opts.steamBoost);
    const tasselSwing = Boolean(opts.tasselSwing);
    const noteFlip = Boolean(opts.noteFlip);
    const dialAngle = (Number(opts.dialStep || 0) * 72) - 35;
    const p = String(opts.idPrefix || '').replace(/[^A-Za-z0-9_-]/g, '');

    const crtClass = pokeFace ? 'is-crt-poke' : '';
    const steamClass = steamBoost || vibe === 'caffeine' || vibe === 'brew' ? 'is-steam-heavy' : '';
    const speakerClass = speakerOn || vibe === 'lofi' || vibe === 'synth' ? 'is-speaker-active' : '';
    const tasselClass = tasselSwing ? 'is-tassel-swing' : '';
    const noteClass = noteFlip ? 'is-note-flip' : '';
    const useGoldMug = level >= unlockLevelOf('golden_mug');

    return `
      <svg viewBox="0 0 360 214" class="crt-scene-svg ${crtClass}" data-scene-level="${level}" data-phosphor-theme="${phosphor.id}" role="img" aria-label="PolyKit Warm-Studio CRT Companion">
        <defs>
          <linearGradient id="${p}crtSkyRain" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#11242B" />
            <stop offset="100%" stop-color="#1D363D" />
          </linearGradient>
          <linearGradient id="${p}crtSkyStars" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0E1821" />
            <stop offset="100%" stop-color="#192A33" />
          </linearGradient>
          <linearGradient id="${p}crtSkySunset" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#362228" />
            <stop offset="55%" stop-color="#9A4528" />
            <stop offset="100%" stop-color="#E08E3B" />
          </linearGradient>
          <radialGradient id="${p}crtLampCone" cx="50%" cy="0%" r="92%">
            <stop offset="0%" stop-color="#FFCA70" stop-opacity="0.46" />
            <stop offset="55%" stop-color="#E09132" stop-opacity="0.16" />
            <stop offset="100%" stop-color="#E09132" stop-opacity="0" />
          </radialGradient>
          <linearGradient id="${p}crtChassisGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#D9643A" />
            <stop offset="55%" stop-color="#B04221" />
            <stop offset="100%" stop-color="#742812" />
          </linearGradient>
          <linearGradient id="${p}crtBezelGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2B211C" />
            <stop offset="100%" stop-color="#191310" />
          </linearGradient>
          <radialGradient id="${p}crtPhosphorGrad" cx="48%" cy="44%" r="60%">
            <stop offset="0%" stop-color="${phosphor.screenTop}" />
            <stop offset="70%" stop-color="${phosphor.screenMid}" />
            <stop offset="100%" stop-color="${phosphor.screenBot}" />
          </radialGradient>
          <linearGradient id="${p}crtBrassGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#F7D382" />
            <stop offset="55%" stop-color="#D99B38" />
            <stop offset="100%" stop-color="#8C5B14" />
          </linearGradient>
          <linearGradient id="${p}crtDeskGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#33221A" />
            <stop offset="100%" stop-color="#1B120E" />
          </linearGradient>
          <radialGradient id="${p}crtScreenGlow" cx="50%" cy="50%" r="52%">
            <stop offset="0%" stop-color="${phosphor.primary}" stop-opacity="0.28" />
            <stop offset="100%" stop-color="${phosphor.primary}" stop-opacity="0" />
          </radialGradient>
        </defs>

        <!-- Studio Evening Window -->
        ${renderWindowBackdrop(weather, lampOn, p, level)}

        <!-- Sticky notes pinned beside window -->
        <g class="comp-hit ${noteClass}" data-comp-hit="notes" role="button" tabindex="0" aria-label="Read sticky note tip">
          <title>Click sticky notes for study tips</title>
          <g transform="translate(291, 22) rotate(4)">
            <rect x="0" y="0" width="26" height="24" rx="2" fill="#E8B85A" />
            <line x1="4" y1="7" x2="21" y2="7" stroke="#5E4114" stroke-width="1.6" stroke-linecap="round" />
            <line x1="4" y1="12" x2="18" y2="12" stroke="#5E4114" stroke-width="1.5" stroke-linecap="round" />
            <line x1="4" y1="17" x2="14" y2="17" stroke="#5E4114" stroke-width="1.5" stroke-linecap="round" />
            <circle cx="13" cy="2.5" r="1.6" fill="#C94B29" />
          </g>
          <g transform="translate(310, 48) rotate(-5)">
            <rect x="0" y="0" width="24" height="22" rx="2" fill="#58B2BA" />
            <line x1="4" y1="8" x2="19" y2="8" stroke="#12383D" stroke-width="1.5" stroke-linecap="round" />
            <line x1="4" y1="13" x2="16" y2="13" stroke="#12383D" stroke-width="1.5" stroke-linecap="round" />
            <circle cx="12" cy="2.2" r="1.5" fill="#F7D382" />
          </g>
        </g>

        <!-- Lamp spotlight cone -->
        ${lampOn ? `<polygon points="56,74 148,186 2,186" fill="url(#${p}crtLampCone)" />` : ''}

        <!-- Desk Surface & Cutting Mat -->
        <rect x="0" y="176" width="360" height="38" fill="url(#${p}crtDeskGrad)" />
        <line x1="0" y1="176" x2="360" y2="176" stroke="rgba(245, 212, 168, 0.16)" stroke-width="1.2" />
        <rect x="86" y="182" width="186" height="22" rx="4" fill="#172427" stroke="rgba(88, 178, 186, 0.25)" stroke-width="1" />

        <!-- Level-unlocked desk & shelf props -->
        ${renderDeskUpgradesSvg(level, p)}

        <!-- Pullable Brass Studio Desk Lamp -->
        <g class="comp-hit" data-comp-hit="lamp" role="button" tabindex="0" aria-label="Toggle brass desk lamp">
          <title>Click to pull lamp chain</title>
          <ellipse cx="38" cy="182" rx="20" ry="5" fill="url(#${p}crtBrassGrad)" />
          <path d="M32 180 L32 106 Q32 76 54 66" fill="none" stroke="#C88D32" stroke-width="4.5" stroke-linecap="round" />
          <circle cx="32" cy="108" r="3.5" fill="#F2C873" />
          <!-- Shade -->
          <path d="M40 58 C50 48 68 50 74 62 L78 76 L35 76 Z" fill="url(#${p}crtBrassGrad)" stroke="#6E4511" stroke-width="1.4" />
          <ellipse cx="56" cy="76" rx="21" ry="4" fill="${lampOn ? '#FFE29E' : '#3C2B1A'}" />
          <!-- Pull chain + bead -->
          <line x1="44" y1="76" x2="44" y2="96" stroke="#D9A84E" stroke-width="1.5" stroke-dasharray="2,1.5" />
          <circle cx="44" cy="98" r="2.8" fill="#F7D382" stroke="#6E4511" stroke-width="1" />
        </g>

        <!-- Hero Warm-Studio CRT Terminal -->
        <ellipse class="crt-kip-cast" cx="176" cy="186" rx="84" ry="8" fill="rgba(0, 0, 0, 0.45)" />
        <ellipse class="crt-kip-cast" cx="176" cy="126" rx="108" ry="64" fill="url(#${p}crtScreenGlow)" />

        <g class="crt-chassis-group">
          <!-- Rubber feet -->
          <rect x="112" y="175" width="22" height="9" rx="3" fill="#17120F" />
          <rect x="218" y="175" width="22" height="9" rx="3" fill="#17120F" />

          <!-- Squat rounded terracotta & espresso CRT housing -->
          <rect x="96" y="48" width="160" height="130" rx="24" fill="url(#${p}crtChassisGrad)" stroke="#3D170C" stroke-width="2" />
          <!-- Subtle top ventilation grooves -->
          <g stroke="#5A1F0E" stroke-width="2" stroke-linecap="round" opacity="0.65">
            <line x1="126" y1="56" x2="144" y2="56" />
            <line x1="150" y1="56" x2="168" y2="56" />
            <line x1="174" y1="56" x2="192" y2="56" />
            <line x1="198" y1="56" x2="216" y2="56" />
          </g>

          <!-- Clickable Screen Area -->
          <g class="comp-hit" data-comp-hit="screen" role="button" tabindex="0" aria-label="Poke CRT screen">
            <title>Click CRT screen to poke</title>
            <!-- Recessed dark espresso bezel -->
            <rect x="107" y="64" width="114" height="96" rx="15" fill="url(#${p}crtBezelGrad)" stroke="#4A271B" stroke-width="1.5" />
            <!-- Curved phosphor glass -->
            <rect x="113" y="70" width="102" height="84" rx="11" fill="url(#${p}crtPhosphorGrad)" stroke="#703E1A" stroke-width="1.4" />

            <!-- Face / Mood on Phosphor Screen -->
            <g class="crt-screen-content" data-mood="${mood}" data-poke="${pokeFace || ''}">
              ${buildScreenFaceContent(mood, { vibe, pokeFace, phosphorTheme: phosphor.id, screenMode: opts.screenMode, pomo: opts.pomo })}
            </g>

            <!-- Scanlines overlay -->
            <g opacity="0.14" stroke="${phosphor.primary}" stroke-width="0.7">
              <line x1="115" y1="78" x2="213" y2="78" />
              <line x1="115" y1="84" x2="213" y2="84" />
              <line x1="115" y1="90" x2="213" y2="90" />
              <line x1="115" y1="96" x2="213" y2="96" />
              <line x1="115" y1="102" x2="213" y2="102" />
              <line x1="115" y1="108" x2="213" y2="108" />
              <line x1="115" y1="114" x2="213" y2="114" />
              <line x1="115" y1="120" x2="213" y2="120" />
              <line x1="115" y1="126" x2="213" y2="126" />
              <line x1="115" y1="132" x2="213" y2="132" />
              <line x1="115" y1="138" x2="213" y2="138" />
              <line x1="115" y1="144" x2="213" y2="144" />
            </g>
            <!-- Glass highlight reflection -->
            <path d="M120 75 Q148 72 192 75" fill="none" stroke="rgba(255, 240, 210, 0.16)" stroke-width="2" stroke-linecap="round" />
          </g>

          <!-- Bottom-left tiny PolyKit badge + LED power dot -->
          <rect x="114" y="164" width="32" height="6" rx="3" fill="#2A1812" />
          <circle cx="204" cy="167" r="2.6" fill="${lampOn || pokeFace ? '#6FB07F' : phosphor.glow}" />

          <!-- Brushed-Brass Rotary Dial on right bezel -->
          <g class="comp-hit" data-comp-hit="dial" role="button" tabindex="0" aria-label="Turn brass vibe dial">
            <title>Click dial to cycle Study / Lo-Fi / Caffeine mode</title>
            <rect x="225" y="69" width="24" height="86" rx="8" fill="#241914" stroke="#4D291C" stroke-width="1" />
            <circle cx="237" cy="92" r="9.5" fill="url(#${p}crtBrassGrad)" stroke="#5A390D" stroke-width="1.3" />
            <g transform="translate(237, 92) rotate(${dialAngle})" class="crt-dial-knob">
              <line x1="0" y1="-2" x2="0" y2="-7.5" stroke="#241508" stroke-width="2.2" stroke-linecap="round" />
            </g>
            <!-- Secondary small brass button + speaker grille slits -->
            <circle cx="237" cy="114" r="4.2" fill="#8C5B14" stroke="#E0A545" stroke-width="1" />
            <g stroke="#0E0A08" stroke-width="1.8" stroke-linecap="round">
              <line x1="230" y1="130" x2="244" y2="130" />
              <line x1="230" y1="136" x2="244" y2="136" />
              <line x1="230" y1="142" x2="244" y2="142" />
              <line x1="230" y1="148" x2="244" y2="148" />
            </g>
          </g>

          <!-- Golden Graduation Tassel draped off top-left corner -->
          <g class="comp-hit ${tasselClass}" data-comp-hit="tassel" role="button" tabindex="0" aria-label="Flick golden graduation tassel">
            <title>Click graduation tassel</title>
            <circle cx="110" cy="52" r="4.5" fill="url(#${p}crtBrassGrad)" stroke="#6B420D" stroke-width="1.2" />
            <g class="crt-tassel-pendulum" style="transform-origin: 110px 52px;">
              <path d="M108 55 Q95 66 94 84" fill="none" stroke="#E5A93B" stroke-width="3.2" stroke-linecap="round" />
              <path d="M89 84 L99 84 L102 100 Q94 103 86 100 Z" fill="url(#${p}crtBrassGrad)" stroke="#70470F" stroke-width="1" />
            </g>
          </g>

          <!-- Unlockable Wearable Kip Accessories -->
          ${renderKipAccessoriesSvg(accessories, level, p)}
        </g>

        <!-- Steaming Stoneware / Golden Artisan Espresso Mug -->
        <g class="comp-hit ${steamClass}" data-comp-hit="mug" role="button" tabindex="0" aria-label="Click espresso mug">
          <title>Click mug to brew fresh steam</title>
          <ellipse cx="70" cy="184" rx="16" ry="3.5" fill="rgba(0, 0, 0, 0.36)" />
          <path class="crt-steam" d="M65 147 Q61 139 66 132" fill="none" stroke="#F4D3A1" stroke-width="1.8" stroke-linecap="round" />
          <path class="crt-steam crt-steam-2" d="M73 145 Q77 137 72 129" fill="none" stroke="${phosphor.glow}" stroke-width="1.8" stroke-linecap="round" />
          ${art(useGoldMug ? 'mug_gold' : 'mug_stoneware', 54, 150, 36, 35)}
        </g>

        ${renderSucculentSvg(level)}

        <!-- Compact Cassette / Lo-Fi Speaker -->
        <g class="comp-hit ${speakerClass}" data-comp-hit="speaker" role="button" tabindex="0" aria-label="Toggle cassette lo-fi speaker">
          <title>Click speaker to toggle lo-fi deck</title>
          <ellipse cx="305" cy="184" rx="34" ry="4" fill="rgba(0, 0, 0, 0.36)" />
          <rect x="274" y="128" width="64" height="54" rx="9" fill="#231B18" stroke="#54382A" stroke-width="1.8" />
          <!-- Top cassette window -->
          <rect x="282" y="136" width="48" height="22" rx="4" fill="#14100E" stroke="#3E2D25" stroke-width="1.2" />
          <g class="crt-reel-left" style="transform-origin: 295px 147px;">
            <circle cx="295" cy="147" r="6" fill="#D99B38" />
            <circle cx="295" cy="147" r="2.2" fill="#14100E" />
            <line x1="295" y1="141" x2="295" y2="153" stroke="#14100E" stroke-width="1.2" />
          </g>
          <g class="crt-reel-right" style="transform-origin: 317px 147px;">
            <circle cx="317" cy="147" r="6" fill="#D99B38" />
            <circle cx="317" cy="147" r="2.2" fill="#14100E" />
            <line x1="317" y1="141" x2="317" y2="153" stroke="#14100E" stroke-width="1.2" />
          </g>
          <!-- Mini speaker cone + status LED -->
          <circle cx="294" cy="170" r="7.5" fill="#161210" stroke="#4D382B" stroke-width="1.2" />
          <circle cx="294" cy="170" r="3.5" fill="#3B2A22" />
          <rect x="307" y="166" width="21" height="8" rx="3" fill="#161210" />
          <circle cx="313" cy="170" r="2" fill="${speakerOn ? '#58B2BA' : '#5E5046'}" />
          <circle cx="321" cy="170" r="2" fill="${speakerOn ? phosphor.glow : '#5E5046'}" />
          ${
            speakerOn
              ? `<g class="crt-notes-group">
                   <text class="crt-note" x="333" y="124" fill="#E09132" font-size="13" font-weight="700">♪</text>
                   <text class="crt-note crt-note-2" x="274" y="120" fill="#58B2BA" font-size="13" font-weight="700">♫</text>
                 </g>`
              : ''
          }
        </g>
      </svg>
    `;
  }


  const api = { buildScreenFaceContent, buildCompanionSceneSvg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipScene = api;
})(typeof window !== 'undefined' ? window : globalThis);
