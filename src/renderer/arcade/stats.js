// Kip Break Arcade: per-game preferences, high scores and XP (core/companionStorage.js).
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});
  const storage = root.PolyKitCompanionStorage || require('../core/companionStorage');
  const { GAMES, GAME_CONFIGS, normalizeDifficulty, defaultGamePrefsFor } = inNode ? require('./catalog') : parts.catalog;

  function loadArcadeStats() {
    const defaults = {
      highScores: {},
      highScoresByDiff: {},
      plays: {},
      playsByDiff: {},
      gamePrefs: {},
      totalXpEarned: 0,
    };
    for (const g of GAMES) {
      defaults.highScores[g.id] = 0;
      defaults.plays[g.id] = 0;
      defaults.highScoresByDiff[g.id] = { easy: 0, normal: 0, hard: 0 };
      defaults.playsByDiff[g.id] = { easy: 0, normal: 0, hard: 0 };
      defaults.gamePrefs[g.id] = defaultGamePrefsFor(g.id);
    }
    try {
          const parsed = storage.get('arcadeStats');
          if (parsed && typeof parsed === 'object') {
            for (const g of GAMES) {
              const legacyBest = Math.max(0, Number(parsed.highScores?.[g.id] || 0));
              const legacyPlays = Math.max(0, Number(parsed.plays?.[g.id] || 0));
              const byDiff = parsed.highScoresByDiff?.[g.id];
              const pByDiff = parsed.playsByDiff?.[g.id];

              if (byDiff && typeof byDiff === 'object') {
                for (const key of Object.keys(byDiff)) {
                  defaults.highScoresByDiff[g.id][key] = Math.max(0, Number(byDiff[key] || 0));
                }
              } else if (legacyBest > 0) {
                defaults.highScoresByDiff[g.id].normal = legacyBest;
              }

              if (pByDiff && typeof pByDiff === 'object') {
                for (const key of Object.keys(pByDiff)) {
                  defaults.playsByDiff[g.id][key] = Math.max(0, Number(pByDiff[key] || 0));
                }
              } else if (legacyPlays > 0) {
                defaults.playsByDiff[g.id].normal = legacyPlays;
              }

              const diffMax = Math.max(0, ...Object.values(defaults.highScoresByDiff[g.id]).map((v) => Number(v || 0)));
              const playsSum = Object.values(defaults.playsByDiff[g.id]).reduce((a, b) => a + Number(b || 0), 0);
              defaults.highScores[g.id] = Math.max(legacyBest, diffMax);
              defaults.plays[g.id] = Math.max(legacyPlays, playsSum);

              const savedPrefs = parsed.gamePrefs?.[g.id];
              if (savedPrefs && typeof savedPrefs === 'object') {
                const base = defaultGamePrefsFor(g.id);
                base.difficulty = normalizeDifficulty(savedPrefs.difficulty, g.id);
                // Hardcore used to be a Lo-Fi track mode; it is now its own difficulty.
                if (g.id === 'lofi_tapper' && savedPrefs.playMode === 'hardcore') base.difficulty = 'hardcore';
                for (const opt of GAME_CONFIGS[g.id]?.options || []) {
                  const v = savedPrefs[opt.key];
                  if (opt.choices.some((c) => c.value === v)) base[opt.key] = v;
                }
                defaults.gamePrefs[g.id] = base;
              }
            }
            defaults.totalXpEarned = Math.max(0, Number(parsed.totalXpEarned || 0));
          }
    } catch {}
    return defaults;
  }

  function saveArcadeStats(stats) {
    if (stats) storage.set('arcadeStats', stats);
  }

  function getGamePrefs(gameId) {
    const stats = loadArcadeStats();
    return stats.gamePrefs[gameId] || defaultGamePrefsFor(gameId);
  }

  function saveGamePrefs(gameId, patch = {}) {
    const stats = loadArcadeStats();
    const cur = stats.gamePrefs[gameId] || defaultGamePrefsFor(gameId);
    const next = { ...cur };
    if (patch.difficulty !== undefined) {
      next.difficulty = normalizeDifficulty(patch.difficulty, gameId);
    }
    if (gameId === 'lofi_tapper' && patch.playMode === 'hardcore') next.difficulty = 'hardcore';
    for (const opt of GAME_CONFIGS[gameId]?.options || []) {
      if (patch[opt.key] !== undefined && opt.choices.some((c) => c.value === patch[opt.key])) {
        next[opt.key] = patch[opt.key];
      }
    }
    stats.gamePrefs[gameId] = next;
    saveArcadeStats(stats);
    return next;
  }

  function getScoreKeyForPrefs(gameId, prefs = {}) {
    const diff = normalizeDifficulty(prefs?.difficulty, gameId);
    if (gameId === 'lofi_tapper') {
      const pm = prefs?.playMode || 'timed';
      if (diff === 'hardcore' || pm === 'hardcore') return 'hardcore';
      if (pm === 'strikes') return `${diff}_strikes`;
    }
    return diff;
  }

  function getHighScoreForDifficulty(gameId, scoreKey = 'normal') {
    const key = String(scoreKey || 'normal');
    const stats = loadArcadeStats();
    return Math.max(0, Number(stats.highScoresByDiff?.[gameId]?.[key] || 0));
  }

  function computeGameXpBonus(gameId, score, isNewBest = false) {
    const s = Math.max(0, Number(score) || 0);
    let base = 12;
    if (gameId === 'coffee_drop') base = 12 + Math.min(28, Math.floor(s / 40));
    else if (gameId === 'cup_shuffle') base = 12 + Math.min(28, Math.floor(s / 25));
    else if (gameId === 'signal_untangle') base = 14 + Math.min(28, Math.floor(s / 35));
    else if (gameId === 'late_lecture') base = 12 + Math.min(28, Math.floor(s / 30));
    else if (gameId === 'lofi_tapper') base = 12 + Math.min(28, Math.floor(s / 100));
    return Math.min(50, base + (isNewBest && s > 0 ? 10 : 0));
  }

  function recordGameResult(gameId, score, scoreKey = 'normal', options = {}) {
    const diff = String(scoreKey || 'normal');
    const awardXp = options?.awardXp !== false;
    const cleanScore = Math.max(0, Math.round(Number(score) || 0));
    const stats = loadArcadeStats();
    const byDiff = stats.highScoresByDiff[gameId] || { easy: 0, normal: 0, hard: 0 };
    const pByDiff = stats.playsByDiff[gameId] || { easy: 0, normal: 0, hard: 0 };
    const prevBest = Number(byDiff[diff] || 0);
    const isNewBest = cleanScore > prevBest;
    const xpAwarded = awardXp ? computeGameXpBonus(gameId, cleanScore, isNewBest) : 0;

    pByDiff[diff] = Number(pByDiff[diff] || 0) + 1;
    if (isNewBest) byDiff[diff] = cleanScore;
    stats.highScoresByDiff[gameId] = byDiff;
    stats.playsByDiff[gameId] = pByDiff;
    stats.plays[gameId] = Object.values(pByDiff).reduce((a, b) => a + Number(b || 0), 0);
    stats.highScores[gameId] = Math.max(
      Number(stats.highScores[gameId] || 0),
      ...Object.values(byDiff).map((v) => Number(v || 0))
    );
    stats.totalXpEarned = Number(stats.totalXpEarned || 0) + xpAwarded;
    saveArcadeStats(stats);
    return {
      gameId,
      difficulty: diff,
      score: cleanScore,
      prevBest,
      highScore: byDiff[diff],
      overallBest: stats.highScores[gameId],
      isNewBest,
      xpAwarded,
      stats,
    };
  }

  const api = {
    loadArcadeStats,
    saveArcadeStats,
    getGamePrefs,
    saveGamePrefs,
    getScoreKeyForPrefs,
    getHighScoreForDifficulty,
    computeGameXpBonus,
    recordGameResult,
  };
  parts.stats = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
