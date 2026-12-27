// What Kip can be made of: his shells and his screen colours. The ids are the ones saved in his customization.
(function (root) {
  'use strict';

  // Shades from dark to light, laid over the palette's a to f. `finish` adds a pattern on top (sprite.js).
  const SHELLS = Object.freeze({
    terracotta: {},
    seafoam: { a: '#123a3a', b: '#1f5f5c', c: '#358a80', d: '#58b29f', e: '#98dcc2', f: '#d6f7e2' },
    butter: { a: '#6a4413', b: '#9c6a20', c: '#cf9a3a', d: '#efc25f', e: '#ffe09a', f: '#fff4d0' },
    midnight: { a: '#15172e', b: '#262a52', c: '#3b4280', d: '#5560a8', e: '#8d98d8', f: '#ccd4ff' },
    bubblegum: { a: '#5a1f3d', b: '#8f3560', c: '#c45384', d: '#e87ba6', e: '#ffaecb', f: '#ffdfec' },
    walnut: { a: '#2c1810', b: '#4b2a18', c: '#6d4126', d: '#8c5832', e: '#b57f4d', f: '#d9ab78', finish: 'wood' },
    clear: { a: '#24505c', b: '#3f7f8c', c: '#78b3bd', d: '#a9d6da', e: '#d6f0ef', f: '#ffffff', finish: 'clear' },
    gold: { a: '#5a390d', b: '#8f5d17', c: '#c98a26', d: '#efb63f', e: '#ffdf82', f: '#fffbe0', finish: 'gold' },
  });

  // [main, bright, dim, glass, glow behind the face]
  const GLASS = Object.freeze({
    amber: ['#ffc45c', '#fff0c0', '#8a5a1c', '#26160c', '#43280f'],
    mint: ['#7cf2b8', '#e0fff0', '#2f8a63', '#0b1f17', '#143a2a'],
    coral: ['#ff9678', '#ffe5dd', '#a34a34', '#250f0b', '#451c14'],
    ice: ['#84d9ff', '#e5f7ff', '#3a7ba3', '#0a1826', '#13304a'],
    paper: ['#f5efe4', '#ffffff', '#8f877a', '#1c1814', '#332d26'],
    grape: ['#d3a4ff', '#f6eaff', '#7a4fb0', '#190f26', '#33204c'],
  });

  const api = { SHELLS, GLASS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipLooks = api;
})(typeof window !== 'undefined' ? window : globalThis);
