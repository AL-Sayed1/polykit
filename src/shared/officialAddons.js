// The official addons PolyKit offers to install for you (Settings → Addons and Help → Addons). Only what is listed
// here can be downloaded: the page asks for an id, never for an address. UMD: renderer <script> + main require().
(function attachPolyKitOfficialAddons(global) {
  'use strict';

  // What an addon adds. The catalog's filter offers the ones that have an addon.
  const CATEGORIES = Object.freeze(['Question types', 'Games', 'Themes', 'Miscellaneous']);

  const LIST = Object.freeze([
    Object.freeze({
      id: 'chemistry-lab',
      name: 'Chemistry Lab',
      category: 'Question types',
      summary: 'Draw molecules and electron dot structures, checked by the rules of chemistry.',
      repo: 'AL-Sayed1/polykit-subject-packs',
    }),
    Object.freeze({
      id: 'graph-sketch',
      name: 'Graph Sketch',
      category: 'Question types',
      summary: 'Sketch a function, match a curve with an equation, or draw the forces on an object.',
      repo: 'AL-Sayed1/polykit-subject-packs',
    }),
    Object.freeze({
      id: 'coderunner',
      name: 'CodeRunner',
      category: 'Question types',
      summary: 'Programming questions, checked by running your code on your computer. Quizzes pulled from Moodle keep their CodeRunner questions.',
      repo: 'AL-Sayed1/polykit-subject-packs',
    }),
    Object.freeze({
      id: 'circuit-bench',
      name: 'Circuit Bench',
      category: 'Question types',
      summary: 'Wire logic gates or build state machines, tested by how they behave.',
      repo: 'AL-Sayed1/polykit-subject-packs',
    }),
    Object.freeze({
      id: 'atlas',
      name: 'Atlas',
      category: 'Question types',
      summary: 'Map questions: pin a place or find a country.',
      repo: 'AL-Sayed1/polykit-subject-packs',
    }),
    Object.freeze({
      id: 'study-essentials',
      name: 'Study Essentials',
      category: 'Question types',
      summary: 'Connect a diagram with arrows, and recall the labels hidden on a picture.',
      repo: 'AL-Sayed1/polykit-subject-packs',
    }),
    Object.freeze({
      id: 'kip-arcade',
      name: "Kip's Break Arcade",
      category: 'Games',
      summary: 'Five quick games for your Pomodoro breaks, from Coffee Drop to Untangle Kip\'s Signal. A Game button shows when a focus session ends.',
      repo: 'AL-Sayed1/polykit-kip-arcade',
    }),
  ]);

  /**
   * Its file among a release's assets: the only .pkaddon there, whatever it is called. A release that carries several
   * addons needs each file's name to begin with the addon's id. Installing checks the id inside the file either way.
   */
  function pickAsset(addon, assets) {
    const packs = assets.filter((a) => /\.pkaddon$/i.test(String(a?.name)));
    if (packs.length === 1) return packs[0];
    const own = new RegExp(`^${addon.id}([-_.]v?\\d[^/]*)?\\.pkaddon$`, 'i');
    return packs.find((a) => own.test(a.name)) || null;
  }

  const pageUrl = (addon) => `https://github.com/${addon.repo}`;
  /** Whether the catalog shows an addon: in the chosen category ('' is all), with every searched word. */
  function matches(addon, category = '', query = '') {
    if (category && addon.category !== category) return false;
    const text = `${addon.name} ${addon.summary} ${addon.category}`.toLowerCase();
    return String(query).toLowerCase().split(/\s+/).every((word) => text.includes(word));
  }

  const api = { LIST, CATEGORIES, matches, pickAsset, pageUrl, find: (id) => LIST.find((a) => a.id === id) || null };

  global.PolyKitOfficialAddons = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
