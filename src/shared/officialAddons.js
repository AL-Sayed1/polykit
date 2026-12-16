// What the official addons catalog page needs to know about an entry. The list itself is not part of PolyKit: the main
// process fetches it when the catalog is opened (src/services/officialAddons.js). UMD: renderer <script> + require().
(function attachPolyKitOfficialAddons(global) {
  'use strict';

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

  /** Whether version `a` is later than `b`, number by number: 1.10.0 is later than 1.9.0. */
  function isNewer(a, b) {
    const parts = (v) => String(v || '').split(/[+-]/)[0].split('.').map((n) => Number(n) || 0);
    const [x, y] = [parts(a), parts(b)];
    for (let i = 0; i < 3; i += 1) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  }

  const api = { matches, pickAsset, pageUrl, isNewer };

  global.PolyKitOfficialAddons = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
