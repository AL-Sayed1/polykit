// Kip Break Arcade: game module registry ({ id, config, create }).
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});

  const games = new Map();

  function registerGame(def) {
    games.set(def.id, def);
    return def;
  }

  function getGameModule(gameId) {
    return games.get(gameId) || null;
  }

  const api = {
    registerGame,
    getGameModule,
  };
  parts.registry = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
