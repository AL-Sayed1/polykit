// Kip Break Arcade: compatibility facade over src/renderer/arcade/ (window.PolyKitArcade + Node exports).
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const modules = inNode
    ? [
        require('./arcade/catalog'),
        require('./arcade/registry'),
        require('./arcade/stats'),
        require('./arcade/audio'),
        require('./arcade/kipSprites'),
        require('./arcade/games/coffeeDrop'),
        require('./arcade/games/cupShuffle'),
        require('./arcade/games/signalUntangle'),
        require('./arcade/games/lateLecture'),
        require('./arcade/lofiMusic'),
        require('./arcade/games/lofiTapper'),
        require('./arcade/menuHero'),
        require('./arcade/core'),
      ]
    : ['catalog', 'registry', 'stats', 'audio', 'kipSprites', 'coffeeDrop', 'cupShuffle', 'signalUntangle', 'lateLecture', 'lofiMusic', 'lofiTapper', 'menuHero', 'core'].map((name) => root.PolyKitArcadeParts?.[name]);
  const all = Object.assign({}, ...modules);

  const PUBLIC = [
    'ARCADE_STORAGE_KEY',
    'DIFFICULTIES',
    'COUNTDOWN_GAMES',
    'GAMES_WITH_ONSCREEN_KIP',
    'LATE_LECTURE_BOUNDS',
    'GAMES',
    'GAME_CONFIGS',
    'COFFEE_TIERS',
    'GAME_QUIPS',
    'BREAK_OVER_QUIPS',
    'getArcadeTextAudit',
    'pickRandomGameId',
    'GAME_UNLOCK_LEVELS',
    'getGameUnlockLevel',
    'isGameUnlocked',
    'LATE_TUNING',
    'KIP_BOX',
    'OBSTACLE_TYPES',
    'createLateKip',
    'stepLateKip',
    'lateObstacleHitbox',
    'lateKipHits',
    'COFFEE_TUNING',
    'pickCoffeeSpawnTier',
    'CUP_TUNING',
    'getCupShuffleRoundPlan',
    'SIGNAL_TUNING',
    'getSignalTimeBonus',
    'LOFI_TUNING',
    'getGameMeta',
    'loadArcadeStats',
    'saveArcadeStats',
    'getGamePrefs',
    'saveGamePrefs',
    'getScoreKeyForPrefs',
    'getHighScoreForDifficulty',
    'computeGameXpBonus',
    'recordGameResult',
    'getCupCountForRound',
    'getCircuitGridSizeForBoard',
    'getCircuitMinPath',
    'LOFI_CELLS',
    'getLofiClock',
    'LOFI_KEY_LAYOUTS',
    'extendLofiNotes',
    'generateLofiChart',
    'createLofiSong',
    'composeLofiBar',
    'createLofiMusic',
    'computeLateLectureMinFairGap',
    'generateLateLecturePattern',
    'generateCircuitPuzzle',
    'evaluateCircuitPower',
    'drawMiniKipCanvas',
    'buildMiniKipSvg',
    'drawCoffeeObject',
    'preloadCoffeeSprites',
    'createArcadeController',
  ];
  const api = Object.fromEntries(PUBLIC.map((name) => [name, all[name]]));

  if (inNode) module.exports = api;
  if (root) root.PolyKitArcade = api;
})(typeof window !== 'undefined' ? window : globalThis);
