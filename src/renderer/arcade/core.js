// Kip Break Arcade: cabinet shell, menus, pause/countdown overlays, fullscreen, CRT overlay and the free-play menu.
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});
  const { getLofiKeys, GAME_UNLOCK_LEVELS, COUNTDOWN_GAMES, GAMES_WITH_ONSCREEN_KIP, GAMES, DIFFICULTIES, GAME_CONFIGS, BREAK_OVER_QUIPS, GAME_QUIPS, readActiveKipCustom, noDashes, formatQuip, getGameMeta, normalizeDifficulty } = inNode ? require('./catalog') : parts.catalog;
  const { loadArcadeStats, getGamePrefs, saveGamePrefs, getScoreKeyForPrefs, getHighScoreForDifficulty, recordGameResult } = inNode ? require('./stats') : parts.stats;
  const { createArcadeAudio } = inNode ? require('./audio') : parts.audio;
  const { buildMiniKipSvg, buildKipZoomSvg } = inNode ? require('./kipSprites') : parts.kipSprites;
  const { buildGameMenuHero } = inNode ? require('./menuHero') : parts.menuHero;
  const { getGameModule } = inNode ? require('./registry') : parts.registry;

  function getGameUnlockLevel(gameId) {
    return GAME_UNLOCK_LEVELS[gameId] || 1;
  }

  function isGameUnlocked(gameId, level = 1) {
    return Math.max(1, Number(level) || 1) >= getGameUnlockLevel(gameId);
  }

  // Break games are drawn only from what the player has unlocked (all games when no level is given).
  function pickRandomGameId(rng = Math.random, level = Infinity) {
    const pool = GAMES.filter((g) => isGameUnlocked(g.id, level));
    const r = typeof rng === 'function' ? rng() : Math.random();
    const idx = Math.max(0, Math.min(pool.length - 1, Math.floor(r * pool.length)));
    return pool[idx].id;
  }

  function buildMenuCard(g, stats, level) {
    if (!isGameUnlocked(g.id, level)) {
      return `
        <div class="arcade-game-card is-locked">
          <div class="arcade-game-card-head"><span class="pill pill-neutral mono">LOCKED</span></div>
          <div class="arcade-game-title mono">???</div>
          <div class="arcade-game-desc">Unlocks at Kip Lv ${getGameUnlockLevel(g.id)}</div>
        </div>
      `;
    }
    return `
      <div class="arcade-game-card">
        <div class="arcade-game-card-head">
          <span class="pill pill-neutral mono">${g.badge}</span>
          <span class="mono arcade-best-label">Best: ${stats.highScores[g.id] || 0}</span>
        </div>
        <div class="arcade-game-title">${g.title}</div>
        <div class="arcade-game-desc">${g.tagline}</div>
        <button type="button" class="btn btn-primary btn-xs" data-arcade-pick="${g.id}">Play ${g.shortTitle}</button>
      </div>
    `;
  }

  function createArcadeController({
    hostEl,
    getFullscreen = () => false,
    onToggleFullscreen = () => false,
    getCompanionContext = () => ({}),
    onAwardXp = () => {},
    onClose = () => {},
  } = {}) {
    let activeCleanup = null;
    let pauseHandler = null;
    let menuKeyListener = null;
    let introTimer = null;
    let countdownTimer = null;
    let countdownStep = 0;
    let currentMode = 'pomodoro';
    let currentGameId = null;
    let isPlayStageActive = false;
    let isGameFinished = false;
    let isPaused = false;
    let breakOverNotified = false;
    const audio = createArcadeAudio();
    const kipLevel = () => Math.max(1, Number(getCompanionContext()?.level) || 1);

    const START_LABELS = {
      coffee_drop: 'Start Brewing',
      cup_shuffle: 'Start Shuffle',
      signal_untangle: 'Restore Signal',
      late_lecture: 'Start Sprint',
      lofi_tapper: 'Drop the Needle',
    };

    function cancelUnpauseCountdown() {
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
      countdownStep = 0;
      const cdOverlay = hostEl?.querySelector?.('#arcade-countdown-overlay');
      if (cdOverlay) cdOverlay.classList.add('hidden');
    }

    function cleanupActiveGame() {
      cancelUnpauseCountdown();
      if (introTimer) {
        clearTimeout(introTimer);
        introTimer = null;
      }
      if (typeof document !== 'undefined') {
        document.getElementById('arcade-kip-zoom-overlay')?.remove();
      }
      if (menuKeyListener && typeof window !== 'undefined') {
        window.removeEventListener('keydown', menuKeyListener, true);
        menuKeyListener = null;
      }
      if (typeof activeCleanup === 'function') {
        try {
          activeCleanup();
        } catch {}
      }
      activeCleanup = null;
      pauseHandler = null;
      isPlayStageActive = false;
      isGameFinished = false;
      isPaused = false;
    }

    function fullscreenBtnLabel() {
      return getFullscreen() ? 'Exit Full Screen' : 'Full Screen';
    }

    function syncFullscreenButtonLabels() {
      const label = fullscreenBtnLabel();
      const menuBtn = hostEl?.querySelector?.('#btn-arcade-menu-fullscreen');
      const pauseBtn = hostEl?.querySelector?.('#btn-arcade-pause-fullscreen');
      if (menuBtn) menuBtn.textContent = label;
      if (pauseBtn) pauseBtn.textContent = label;
    }

    function showBreakOverBanner() {
      const shell = hostEl?.querySelector?.('.arcade-crt-shell');
      if (!shell || !currentGameId) return;
      shell.querySelector('#arcade-kip-break-bubble')?.remove();
      const pool = BREAK_OVER_QUIPS[currentGameId] || BREAK_OVER_QUIPS.coffee_drop;
      const line = noDashes(pool[Math.floor(Math.random() * pool.length)]);
      const hasOnscreenKip = isPlayStageActive && GAMES_WITH_ONSCREEN_KIP.includes(currentGameId);
      const custom = getCompanionContext()?.custom || readActiveKipCustom();

      const bubble = document.createElement('div');
      bubble.id = 'arcade-kip-break-bubble';
      bubble.className = hasOnscreenKip
        ? `arcade-kip-break-bubble is-anchored-onscreen is-game-${currentGameId}`
        : 'arcade-kip-break-bubble is-kip-popin';

      const kipAvatarMarkup = hasOnscreenKip
        ? ''
        : `
          <div class="arcade-kip-popin-avatar">
            ${buildMiniKipSvg({
              face: 'O_O',
              phosphorTheme: custom.phosphorTheme || 'amber',
              accessories: custom.accessories || {},
              idPrefix: 'breakkip_',
              size: 70,
            })}
          </div>
        `;

      bubble.innerHTML = `
        ${kipAvatarMarkup}
        <div class="arcade-kip-speech-card">
          <div class="arcade-kip-speech-head">
            <span class="pill pill-urgent mono">KIP · BREAK OVER</span>
            <button type="button" class="btn btn-ghost btn-xs" id="btn-arcade-break-dismiss">Keep Playing</button>
          </div>
          <div class="arcade-kip-speech-text">${line}</div>
          <div class="arcade-kip-speech-actions">
            <button type="button" class="btn btn-primary btn-xs" id="btn-arcade-break-exit">Back to Study</button>
          </div>
        </div>
      `;

      shell.appendChild(bubble);
      bubble.querySelector('#btn-arcade-break-dismiss')?.addEventListener('click', () => bubble.remove());
      bubble.querySelector('#btn-arcade-break-exit')?.addEventListener('click', () => {
        cleanupActiveGame();
        onClose();
      });
    }

    // Free play: every unlocked game, no Kip XP. Callers (such as Spotlight's IDDQD easter egg) may pass custom banner labels.
    const FREE_PLAY_LABELS = Object.freeze({ header: 'FREE PLAY', mode: 'ARCADE FREE PLAY', note: 'free play' });
    let freePlayLabels = { ...FREE_PLAY_LABELS };
    const escapeLabel = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

    function openMenu(opts = {}) {
      cleanupActiveGame();
      if (opts && typeof opts === 'object' && Object.keys(opts).length) {
        freePlayLabels = { ...FREE_PLAY_LABELS };
        for (const k of Object.keys(FREE_PLAY_LABELS)) {
          if (typeof opts[k] === 'string' && opts[k].trim()) freePlayLabels[k] = opts[k].trim().slice(0, 80);
        }
      }
      currentMode = 'free';
      currentGameId = null;
      const stats = loadArcadeStats();
      const flair = getCompanionContext()?.custom?.arcadeFlair || readActiveKipCustom().arcadeFlair || 'classic';

      hostEl.innerHTML = `
        <div class="arcade-crt-shell is-flair-${flair}">
          <div class="arcade-cabinet-top">
            <div>
              <div class="field-label" style="margin-bottom:2px; color: var(--accent);">${escapeLabel(freePlayLabels.header)}</div>
              <h2 style="font-family: var(--font-display); font-size: 20px; font-weight: 700;">Kip's Break Arcade</h2>
            </div>
            <div class="row-flex" style="gap: 8px; align-items: center;">
              <span class="pill pill-accent mono">${stats.totalXpEarned} Arcade XP</span>
              <button type="button" class="btn btn-sm" id="btn-arcade-menu-fullscreen">${fullscreenBtnLabel()}</button>
              <button type="button" class="btn btn-ghost btn-sm" id="btn-arcade-close" aria-label="Close Arcade">✕</button>
            </div>
          </div>
          <div class="arcade-quip-bar">Pick one of Kip's CRT mini-games. Locked ones open as Kip levels up.</div>
          <div class="arcade-menu-grid">
            ${GAMES.map((g) => buildMenuCard(g, stats, kipLevel())).join('')}
          </div>
          <div class="arcade-crt-overlay is-flair-${flair}" aria-hidden="true"></div>
        </div>
      `;

      hostEl.querySelector('#btn-arcade-menu-fullscreen')?.addEventListener('click', () => {
        onToggleFullscreen();
        syncFullscreenButtonLabels();
      });
      hostEl.querySelector('#btn-arcade-close')?.addEventListener('click', () => {
        cleanupActiveGame();
        onClose();
      });
      hostEl.querySelectorAll('[data-arcade-pick]').forEach((btn) => {
        btn.addEventListener('click', () => launchGame(btn.dataset.arcadePick, { mode: 'free', skipIntro: false, skipMenu: false }));
      });
    }

    function renderGameMainMenu(meta) {
      cleanupActiveGame();
      breakOverNotified = false;
      const stats = loadArcadeStats();
      const prefs = getGamePrefs(meta.id);
      const gCfg = GAME_CONFIGS[meta.id] || { difficulties: {}, options: [] };
      const diff = normalizeDifficulty(prefs.difficulty, meta.id);
      const scoreKey = getScoreKeyForPrefs(meta.id, prefs);
      const bestDiffScore = Math.max(0, Number(stats.highScoresByDiff?.[meta.id]?.[scoreKey] || 0));
      const diffPlays = Math.max(0, Number(stats.playsByDiff?.[meta.id]?.[scoreKey] || 0));
      const overallBest = Math.max(0, Number(stats.highScores?.[meta.id] || 0));
      const diffLabel = scoreKey === 'hardcore' ? 'HARDCORE 4L' : scoreKey.endsWith('_strikes') ? `${diff.toUpperCase()} 3-STRIKE` : (gCfg.difficulties?.[diff]?.label || diff).toUpperCase();
      const diffSummary = gCfg.difficulties?.[diff]?.summary || '';
      const isFourLane = meta.id === 'lofi_tapper' && (diff === 'hard' || diff === 'hardcore');
      const dynamicBadge = isFourLane ? '4-LANE RHYTHM' : meta.badge;
      const dynamicControls = isFourLane ? `Tap or hold ${getLofiKeys(prefs.laneKeys).join(' / ')}, the arrow keys, or click pads.` : meta.controls;
      const flair = getCompanionContext()?.custom?.arcadeFlair || readActiveKipCustom().arcadeFlair || 'classic';

      hostEl.innerHTML = `
        <div class="arcade-crt-shell is-theme-${meta.id} is-flair-${flair}">
          <div class="arcade-cabinet-top">
            <div>
              <div class="field-label" style="margin-bottom:2px; color: var(--accent);">
                ${currentMode === 'pomodoro' ? 'POMODORO BREAK REWARD' : escapeLabel(freePlayLabels.mode)} · ${dynamicBadge}
              </div>
              <h2 style="font-family: var(--font-display); font-size: 20px; font-weight: 700;">${meta.title}</h2>
            </div>
            <div class="row-flex" style="gap: 8px; align-items: center;">
              <button type="button" class="btn btn-sm" id="btn-arcade-menu-fullscreen">${fullscreenBtnLabel()}</button>
              ${currentMode === 'free' ? '<button type="button" class="btn btn-sm" id="btn-arcade-all-games">All Games</button>' : ''}
              <button type="button" class="btn btn-sm" id="btn-arcade-menu-back">Back to Dashboard</button>
            </div>
          </div>
          <div class="arcade-game-menu is-theme-${meta.id}" id="arcade-game-menu">
            <div class="arcade-crt-overlay is-flair-${flair}" aria-hidden="true"></div>
            ${buildGameMenuHero(meta.id, prefs)}
            <div class="arcade-menu-top-split">
              <div class="arcade-menu-card">
                <div class="arcade-mini-kicker mono">SELECT DIFFICULTY</div>
                <div class="arcade-diff-row">
                  ${Object.keys(gCfg.difficulties || {}).map(
                    (d) =>
                      `<button type="button" class="arcade-diff-btn ${diff === d ? 'is-active' : ''}" data-arcade-diff="${d}">${gCfg.difficulties?.[d]?.label || d}</button>`
                  ).join('')}
                </div>
                <div class="arcade-diff-summary" id="arcade-diff-summary">${noDashes(diffSummary)}</div>
              </div>
              <div class="arcade-menu-card arcade-menu-best-card">
                <div class="arcade-mini-kicker mono" id="arcade-menu-best-label">HIGH SCORE (${diffLabel})</div>
                <div class="arcade-menu-best-score mono" id="arcade-menu-best-score">${bestDiffScore}</div>
                <div class="arcade-menu-best-sub mono" id="arcade-menu-plays-label">${diffPlays} play${diffPlays === 1 ? '' : 's'} · Overall Best: ${overallBest}</div>
              </div>
            </div>
            <div class="arcade-custom-grid">
              ${(gCfg.options || [])
                .filter((opt) => !opt.onlyOn || opt.onlyOn.includes(diff))
                .map(
                  (opt) => `
                  <div class="arcade-menu-card ${opt.lockedOn?.[diff] ? 'is-locked-out' : ''}">
                    <div class="arcade-mini-kicker mono">${noDashes(opt.label).toUpperCase()}</div>
                    <div class="arcade-choice-row">
                      ${opt.choices
                        .map(
                          (ch) =>
                            `<button type="button" class="arcade-choice-btn ${prefs[opt.key] === ch.value && !opt.lockedOn?.[diff] ? 'is-active' : ''}" data-arcade-opt-key="${opt.key}" data-arcade-opt-val="${ch.value}" ${opt.lockedOn?.[diff] ? 'disabled' : ''}>${noDashes(ch.label)}</button>`
                        )
                        .join('')}
                    </div>
                    ${opt.lockedOn?.[diff] ? `<div class="arcade-diff-summary">${opt.lockedOn[diff]}</div>` : ''}
                  </div>
                `
                )
                .join('')}
            </div>
            <div class="arcade-menu-footer">
              <div class="arcade-controls-hint mono" style="text-align:left;">${noDashes(dynamicControls)}</div>
              <button type="button" class="btn btn-primary btn-sm arcade-start-cta" id="btn-arcade-start-game">${START_LABELS[meta.id] || 'Start Game'}</button>
            </div>
          </div>
        </div>
      `;

      getGameModule('coffee_drop')?.preload?.();
      hostEl.querySelector('#btn-arcade-menu-fullscreen')?.addEventListener('click', () => {
        onToggleFullscreen();
        syncFullscreenButtonLabels();
      });
      hostEl.querySelector('#btn-arcade-menu-back')?.addEventListener('click', () => {
        cleanupActiveGame();
        onClose();
      });
      hostEl.querySelector('#btn-arcade-all-games')?.addEventListener('click', () => {
        if (currentMode === 'free') openMenu();
      });
      hostEl.querySelector('#btn-arcade-start-game')?.addEventListener('click', () => {
        launchGame(meta.id, { mode: currentMode, skipIntro: true, skipMenu: true });
      });
      hostEl.querySelectorAll('[data-arcade-diff]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextDiff = btn.dataset.arcadeDiff;
          saveGamePrefs(meta.id, { difficulty: nextDiff });
          audio.click();
          renderGameMainMenu(meta);
        });
      });
      hostEl.querySelectorAll('[data-arcade-opt-key]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.arcadeOptKey;
          const val = btn.dataset.arcadeOptVal;
          saveGamePrefs(meta.id, { [key]: val });
          audio.click();
          renderGameMainMenu(meta);
        });
      });
    }

    function setPausedState(next) {
      if (!isPlayStageActive || isGameFinished) return;
      const wantPaused = Boolean(next);
      const overlay = hostEl?.querySelector?.('#arcade-pause-overlay');
      const pauseBtn = hostEl?.querySelector?.('#btn-arcade-pause');

      if (wantPaused) {
        cancelUnpauseCountdown();
        isPaused = true;
        pauseHandler?.(true);
        if (overlay) overlay.classList.remove('hidden');
        if (pauseBtn) pauseBtn.textContent = 'Resume';
        syncFullscreenButtonLabels();
        return;
      }

      // If not currently paused and no countdown active, ensure resumed
      if (!isPaused && !countdownTimer) {
        if (overlay) overlay.classList.add('hidden');
        if (pauseBtn) pauseBtn.textContent = 'Pause';
        return;
      }

      if (overlay) overlay.classList.add('hidden');
      const needsCountdown = COUNTDOWN_GAMES.includes(currentGameId);
      if (!needsCountdown) {
        isPaused = false;
        pauseHandler?.(false);
        if (pauseBtn) pauseBtn.textContent = 'Pause';
        return;
      }

      // 3-second unpause countdown (3 -> 2 -> 1 -> resume)
      cancelUnpauseCountdown();
      const cdOverlay = hostEl?.querySelector?.('#arcade-countdown-overlay');
      const cdNum = hostEl?.querySelector?.('#arcade-countdown-num');
      if (!cdOverlay || !cdNum) {
        isPaused = false;
        pauseHandler?.(false);
        if (pauseBtn) pauseBtn.textContent = 'Pause';
        return;
      }
      countdownStep = 3;
      cdNum.textContent = String(countdownStep);
      cdOverlay.classList.remove('hidden');
      if (pauseBtn) pauseBtn.textContent = 'Resuming...';
      audio.click();

      countdownTimer = setInterval(() => {
        countdownStep -= 1;
        if (countdownStep >= 1) {
          cdNum.textContent = String(countdownStep);
          cdNum.classList.remove('is-tick');
          void cdNum.offsetWidth;
          cdNum.classList.add('is-tick');
          audio.click();
        } else {
          cancelUnpauseCountdown();
          isPaused = false;
          pauseHandler?.(false);
          if (pauseBtn) pauseBtn.textContent = 'Pause';
          audio.coin();
        }
      }, 1000);
    }

    function mountGameBody(meta, prefs) {
      const stageEl = hostEl.querySelector('#arcade-stage-mount') || hostEl.querySelector('#arcade-stage');
      const scorePill = hostEl.querySelector('#arcade-score-pill');
      const bestPill = hostEl.querySelector('#arcade-best-pill');
      const quipEl = hostEl.querySelector('#arcade-quip-bar');
      const resultBar = hostEl.querySelector('#arcade-result-bar');
      const resultSummary = hostEl.querySelector('#arcade-result-summary');
      const scoreKey = getScoreKeyForPrefs(meta.id, prefs);

      const registerCleanup = (fn) => {
        activeCleanup = fn;
      };
      const registerPauseHandler = (fn) => {
        pauseHandler = fn;
      };
      const onScore = (val) => {
        if (scorePill) scorePill.textContent = `SCORE: ${Math.max(0, Math.round(val))}`;
      };
      const onQuip = (txt) => {
        if (quipEl) quipEl.textContent = noDashes(txt);
      };
      const onFinish = (finalScore) => {
        cancelUnpauseCountdown();
        isGameFinished = true;
        isPlayStageActive = false;
        isPaused = false;
        hostEl.querySelector('#arcade-pause-overlay')?.classList.add('hidden');
        const isFreePlay = currentMode === 'free';
        const res = recordGameResult(meta.id, finalScore, scoreKey, { awardXp: !isFreePlay });
        if (bestPill) bestPill.textContent = `BEST (${scoreKey.toUpperCase()}): ${res.highScore}`;
        const freeQuip = (list) => list.map((q) => q.replace('free play', freePlayLabels.note));
        const pool = isFreePlay
          ? res.isNewBest
            ? freeQuip(GAME_QUIPS.freeBest)
            : GAME_QUIPS[meta.id]?.finish || freeQuip(GAME_QUIPS.freeDone)
          : res.isNewBest
            ? GAME_QUIPS.newBest
            : GAME_QUIPS[meta.id]?.finish || GAME_QUIPS.generalDone;
        const quip = formatQuip(pool[Math.floor(Math.random() * pool.length)], {
          score: res.score,
          xp: res.xpAwarded,
        });
        if (quipEl) quipEl.textContent = quip;
        if (resultSummary) {
          resultSummary.textContent = isFreePlay
            ? `Score (${scoreKey}): ${res.score}${res.isNewBest ? ' (Practice Best!)' : ''} · Practice Mode (0 XP)`
            : `Score (${scoreKey}): ${res.score}${res.isNewBest ? ' (New Best!)' : ''} · +${res.xpAwarded} Kip XP`;
        }
        resultBar?.classList.remove('hidden');
        onAwardXp(res.xpAwarded, { ...res, isFreePlay, freePlayNote: freePlayLabels.note, quip });
      };

      const mountOpts = {
        stageEl,
        prefs,
        onScore,
        onQuip,
        onFinish,
        audio,
        registerCleanup,
        registerPauseHandler,
      };
      (getGameModule(meta.id) || getGameModule('lofi_tapper')).create(mountOpts.stageEl, mountOpts);
    }

    function launchPlayStage(meta) {
      cleanupActiveGame();
      isPlayStageActive = true;
      isGameFinished = false;
      isPaused = false;
      const prefs = getGamePrefs(meta.id);
      const diff = normalizeDifficulty(prefs.difficulty, meta.id);
      const scoreKey = getScoreKeyForPrefs(meta.id, prefs);
      const diffBest = getHighScoreForDifficulty(meta.id, scoreKey);
      const startPool = GAME_QUIPS[meta.id]?.start || ['Break game ready!'];
      const startQuip = formatQuip(startPool[Math.floor(Math.random() * startPool.length)]);
      const isFourLane = meta.id === 'lofi_tapper' && (diff === 'hard' || diff === 'hardcore');
      const dynamicBadge = isFourLane ? '4-LANE RHYTHM' : meta.badge;
      const dynamicControls = isFourLane
        ? `Tap or hold ${getLofiKeys(prefs.laneKeys).join(' / ')}, the arrow keys, or click pads. Esc/P to pause.`
        : `${meta.controls} Esc/P to pause.`;
      const flair = getCompanionContext()?.custom?.arcadeFlair || readActiveKipCustom().arcadeFlair || 'classic';
      const wideClass = meta.id === 'late_lecture' ? 'is-wide-stage' : '';

      hostEl.innerHTML = `
        <div class="arcade-crt-shell is-theme-${meta.id} is-flair-${flair} ${wideClass}">
          <div class="arcade-cabinet-top">
            <div>
              <div class="field-label" style="margin-bottom:2px; color: var(--accent);">
                ${currentMode === 'pomodoro' ? 'POMODORO BREAK REWARD' : escapeLabel(freePlayLabels.mode)} · ${dynamicBadge} · ${scoreKey.toUpperCase()}
              </div>
              <h2 style="font-family: var(--font-display); font-size: 20px; font-weight: 700;">${meta.title}</h2>
            </div>
            <div class="row-flex" style="gap: 8px; align-items: center;">
              <span class="pill pill-accent mono" id="arcade-score-pill">SCORE: 0</span>
              <span class="pill pill-neutral mono" id="arcade-best-pill">BEST (${scoreKey.toUpperCase()}): ${diffBest}</span>
              <button type="button" class="btn btn-sm" id="btn-arcade-pause">Pause</button>
            </div>
          </div>
          <div class="arcade-result-bar hidden" id="arcade-result-bar">
            <div class="arcade-result-summary" id="arcade-result-summary"></div>
            <div class="row-flex" style="gap: 8px;">
              ${currentMode === 'free' ? '<button type="button" class="btn btn-sm" id="btn-arcade-menu">Arcade Menu</button>' : ''}
              <button type="button" class="btn btn-sm" id="btn-arcade-game-menu-res">Game Menu</button>
              <button type="button" class="btn btn-primary btn-sm" id="btn-arcade-replay">Play Again <kbd class="kbd">R</kbd></button>
              <button type="button" class="btn btn-sm" id="btn-arcade-done">Back to Dashboard</button>
            </div>
          </div>
          <div class="arcade-quip-bar" id="arcade-quip-bar">${startQuip}</div>
          <div class="arcade-stage ${wideClass}" id="arcade-stage">
            <div class="arcade-stage-mount" id="arcade-stage-mount"></div>
            <div class="arcade-crt-overlay is-flair-${flair}" aria-hidden="true"></div>
          </div>
          <div class="arcade-controls-hint mono">${noDashes(dynamicControls)} R restarts when paused or finished.</div>
          <div class="arcade-countdown-overlay hidden" id="arcade-countdown-overlay">
            <div class="arcade-countdown-num mono" id="arcade-countdown-num">3</div>
            <div class="arcade-countdown-sub mono">GET READY</div>
          </div>
          <div class="arcade-pause-overlay hidden" id="arcade-pause-overlay">
            <div class="arcade-pause-card">
              <div class="field-label mono" style="color: var(--accent); margin-bottom: 2px;">PAUSED · ${meta.shortTitle.toUpperCase()}</div>
              <h3 style="font-family: var(--font-display); font-size: 22px; font-weight: 700; margin-bottom: 8px;">Game Paused</h3>
              <div class="arcade-pause-actions">
                <button type="button" class="btn btn-primary btn-sm" id="btn-arcade-resume">Resume Game</button>
                <button type="button" class="btn btn-sm" id="btn-arcade-pause-fullscreen">${fullscreenBtnLabel()}</button>
                <button type="button" class="btn btn-sm" id="btn-arcade-pause-restart">Restart <kbd class="kbd">R</kbd></button>
                <button type="button" class="btn btn-sm" id="btn-arcade-pause-menu">Game Main Menu</button>
                <button type="button" class="btn btn-danger btn-sm" id="btn-arcade-pause-dashboard">Back to Dashboard</button>
              </div>
            </div>
          </div>
        </div>
      `;

      hostEl.querySelector('#btn-arcade-pause')?.addEventListener('click', () => {
        if (countdownTimer) return;
        setPausedState(!isPaused);
      });
      hostEl.querySelector('#btn-arcade-resume')?.addEventListener('click', () => {
        setPausedState(false);
      });
      hostEl.querySelector('#btn-arcade-pause-fullscreen')?.addEventListener('click', () => {
        onToggleFullscreen();
        syncFullscreenButtonLabels();
      });
      hostEl.querySelector('#btn-arcade-pause-restart')?.addEventListener('click', () => {
        launchGame(meta.id, { mode: currentMode, skipIntro: true, skipMenu: true });
      });
      hostEl.querySelector('#btn-arcade-pause-menu')?.addEventListener('click', () => {
        renderGameMainMenu(meta);
      });
      hostEl.querySelector('#btn-arcade-pause-dashboard')?.addEventListener('click', () => {
        cleanupActiveGame();
        onClose();
      });
      hostEl.querySelector('#btn-arcade-done')?.addEventListener('click', () => {
        cleanupActiveGame();
        onClose();
      });
      hostEl.querySelector('#btn-arcade-game-menu-res')?.addEventListener('click', () => {
        renderGameMainMenu(meta);
      });
      hostEl.querySelector('#btn-arcade-replay')?.addEventListener('click', () => {
        launchGame(meta.id, { mode: currentMode, skipIntro: true, skipMenu: true });
      });
      hostEl.querySelector('#btn-arcade-menu')?.addEventListener('click', () => {
        if (currentMode === 'free') openMenu();
      });

      if (typeof window !== 'undefined') {
        menuKeyListener = (e) => {
          // R restarts from the pause screen or the result bar, so a mistyped key mid-run costs nothing.
          if ((isGameFinished || isPaused) && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'r') {
            e.preventDefault();
            e.stopPropagation();
            launchGame(meta.id, { mode: currentMode, skipIntro: true, skipMenu: true });
            return;
          }
          if (!isPlayStageActive || isGameFinished) return;
          if (e.key === 'Escape' || (!e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'p')) {
            e.preventDefault();
            e.stopPropagation();
            if (countdownTimer) {
              setPausedState(true);
            } else {
              setPausedState(!isPaused);
            }
          }
        };
        window.addEventListener('keydown', menuKeyListener, true);
      }

      mountGameBody(meta, prefs);
      if (breakOverNotified) showBreakOverBanner();
    }

    function launchGame(gameId, { mode = 'pomodoro', skipIntro = false, skipMenu = false } = {}) {
      cleanupActiveGame();
      currentMode = mode === 'free' ? 'free' : 'pomodoro';
      const meta = getGameMeta(gameId);
      currentGameId = meta.id;
      if (!isGameUnlocked(meta.id, kipLevel())) {
        if (currentMode === 'free') openMenu();
        else launchGame(pickRandomGameId(Math.random, kipLevel()), { mode, skipIntro, skipMenu });
        return;
      }

      const enterDestination = () => {
        if (skipMenu) launchPlayStage(meta);
        else renderGameMainMenu(meta);
      };

      if (skipIntro) {
        enterDestination();
        return;
      }

      // Render destination underneath first so the fullscreen Kip CRT zoom dissolves cleanly into it
      enterDestination();

      let overlay = null;
      if (typeof document !== 'undefined' && document.body) {
        overlay = document.createElement('div');
        overlay.id = 'arcade-kip-zoom-overlay';
        overlay.className = 'arcade-kip-zoom-overlay';
        overlay.innerHTML = `
          <div class="arcade-kip-zoom-stage">${buildKipZoomSvg(getCompanionContext())}</div>
          <div class="arcade-kip-zoom-caption mono">ENTERING KIP CRT · ${meta.shortTitle.toUpperCase()}</div>
        `;
        document.body.appendChild(overlay);
      }

      audio.boot();
      introTimer = setTimeout(() => {
        introTimer = null;
        overlay?.remove();
      }, 1550);
    }

    return {
      openMenu,
      launchGame,
      destroy: cleanupActiveGame,
      setPaused: setPausedState,
      notifyBreakOver: () => {
        breakOverNotified = true;
        showBreakOverBanner();
      },
      getCurrentState: () => ({
        currentMode,
        currentGameId,
        isPlaying: isPlayStageActive && !isGameFinished,
        isPaused,
        isCountingDown: Boolean(countdownTimer),
      }),
    };
  }

  const api = {
    getGameUnlockLevel,
    isGameUnlocked,
    pickRandomGameId,
    createArcadeController,
  };
  parts.core = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
