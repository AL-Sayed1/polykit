// Kip's levels: titles, what is unlocked, and his saved look (kept through core/companionStorage.js).
(function (root) {
  'use strict';
  const data = root.PolyKitKipData || require('./data.js');
  const { PROGRESSION_TITLES, PHOSPHOR_THEMES, LEVEL_UNLOCKS, KIP_ACCESSORIES, KIP_SHELLS, KIP_CHANNELS, KIP_PLACES, KIP_TAPES, KIP_PROPS, WINDOW_SCENES, SECRETS } = data;
  const storage = root.PolyKitCompanionStorage || require('../core/companionStorage.js');
  const extras = () => root.PolyKitKipExtras || require('./extras.js'); // what addons add to his wardrobe (loaded after this file)

  function getProgressionTitle(level = 1) {
    const lv = Math.max(1, Number(level) || 1);
    let best = PROGRESSION_TITLES[0].title;
    for (const item of PROGRESSION_TITLES) {
      if (lv >= item.minLevel) best = item.title;
    }
    return best;
  }

  /** Every level reward: PolyKit's own, then those addons add (api.kip.addUnlocks and addCosmetics), in level order. */
  function allUnlocks() {
    const extra = [...(root.PolyKitAddonSlots?.kipUnlocks?.() || []), ...extras().all().filter((p) => p.unlock?.level).map((p) => extras().info(p.id))];
    if (!extra.length) return LEVEL_UNLOCKS;
    return [...LEVEL_UNLOCKS, ...extra].map((u, i) => [u, i]).sort((a, b) => a[0].level - b[0].level || a[1] - b[1]).map(([u]) => u);
  }

  function getUnlockedPerks(level = 1) {
    const lv = Math.max(1, Number(level) || 1);
    return allUnlocks().filter((p) => p.level <= lv);
  }

  function getNewlyUnlockedPerks(fromLevel = 1, toLevel = 1) {
    const a = Math.max(1, Number(fromLevel) || 1);
    const b = Math.max(1, Number(toLevel) || 1);
    if (b <= a) return [];
    return allUnlocks().filter((p) => p.level > a && p.level <= b);
  }

  function resolvePhosphorTheme(themeId = 'amber') {
    return PHOSPHOR_THEMES[themeId] || PHOSPHOR_THEMES.amber;
  }

  // The single choices in a saved look: field -> [what it may be, what everyone has].
  const PICKS = {
    phosphorTheme: [PHOSPHOR_THEMES, 'amber'],
    shell: [KIP_SHELLS, 'terracotta'],
    place: [KIP_PLACES, 'studio'],
    tape: [KIP_TAPES, 'lofi'],
    windowScene: [WINDOW_SCENES, 'auto'],
  };

  /** True when an item (from a table in data.js) is Kip's at this level, or was found if it is a secret. */
  function isEarned(item, level, secrets = {}) {
    if (!item) return false;
    if (item.earned) return item.earned(level); // an addon's (extras.js)
    return item.secret ? Boolean(secrets && secrets[item.id]) : item.unlockLevel <= level;
  }

  const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

  /**
   * How Kip looks: { phosphorTheme, shell, place, tape, windowScene, accessories: { id: bool }, away: { prop id: true },
   * secrets: { id: true } }. Anything his level does not have falls back to what everyone starts with.
   */
  function loadKipCustomization(level = 99) {
    const lv = Math.max(1, Number(level) || 1);
    const saved = plain(storage.get('custom'));
    const secrets = {};
    for (const s of SECRETS) if (plain(saved.secrets)[s.id]) secrets[s.id] = true;
    const out = { accessories: {}, away: {}, secrets };
    const picked = { tape: plain(storage.get('ui')).vibe, ...saved }; // before 4.2 the tape was his speaker's setting
    for (const [field, [table, fallback]] of Object.entries(PICKS)) {
      const id = picked[field];
      out[field] = typeof id === 'string' && Object.hasOwn(table, id) && isEarned(table[id], lv, secrets) ? id : fallback;
    }
    const { table, isRoom, inRoom, earned } = extras();
    for (const [id, item] of Object.entries({ ...KIP_ACCESSORIES, ...table((p) => !isRoom(p)) })) out.accessories[id] = Boolean(plain(saved.accessories)[id]) && isEarned(item, lv, secrets);
    for (const id of Object.keys(KIP_PROPS)) if (plain(saved.away)[id]) out.away[id] = true;
    // One of an addon's things stands in each spot: the first that nobody put away.
    const taken = new Set();
    for (const piece of inRoom()) {
      if (!earned(piece, lv)) continue;
      if (plain(saved.away)[piece.id] || taken.has(piece.spot)) out.away[piece.id] = true;
      else taken.add(piece.spot);
    }
    return out;
  }

  /** What was picked of addons that are off now. */
  const missing = (map) => Object.fromEntries(Object.entries(map).filter(([id]) => id.includes(':') && !extras().get(id)));

  /** Saves part of a look. Fields this PolyKit does not know (from an older or newer one) are kept as they are. */
  function saveKipCustomization(patch = {}, level = 99) {
    const current = loadKipCustomization(level);
    const merged = { ...plain(storage.get('custom')) };
    for (const field of Object.keys(PICKS)) merged[field] = patch[field] !== undefined ? patch[field] : current[field];
    for (const field of ['accessories', 'away', 'secrets']) merged[field] = { ...missing(plain(merged[field])), ...current[field], ...plain(patch[field]) };
    // What an addon's worn piece is on is kept with it, so a hat picked while the addon was off wins over its hat.
    const { slotOf } = root.PolyKitKipWear || require('./wear.js');
    const worn = merged.accessories;
    const used = Object.keys(worn).filter((id) => worn[id] && slotOf(id)).map(slotOf);
    for (const id of Object.keys(worn)) if (id.includes(':') && worn[id]) worn[id] = slotOf(id) || (used.includes(worn[id]) ? false : worn[id]);
    const { at: _at, ...before } = plain(storage.get('custom'));
    const { at: _was, ...after } = merged;
    if (JSON.stringify(before) !== JSON.stringify(after)) merged.at = Date.now(); // the last pick wins on another computer
    storage.set('custom', merged);
    return loadKipCustomization(level);
  }

  /** Whether something is Kip's now: an unlock of any kind, a secret, or what everyone starts with. */
  function owns(id, level) {
    if (id.includes(':')) return Boolean(extras().get(id)) && extras().earned(extras().get(id), level);
    const unlock = LEVEL_UNLOCKS.find((u) => u.id === id);
    if (unlock) return unlock.level <= level;
    return SECRETS.some((s) => s.id === id) ? Boolean(plain(plain(storage.get('custom')).secrets)[id]) : true;
  }

  /** The unlocks he has that nobody has looked at in the wardrobe yet. */
  function unseen(level) {
    const seen = plain(storage.get('custom')).seen;
    const ids = [...LEVEL_UNLOCKS.filter((u) => u.level > 1), ...SECRETS, ...extras().all().filter((p) => p.unlock)].map((u) => u.id).filter((id) => owns(id, level));
    return Array.isArray(seen) ? ids.filter((id) => !seen.includes(id)) : ids;
  }

  function markSeen(ids) {
    const custom = plain(storage.get('custom'));
    storage.set('custom', { ...custom, seen: [...new Set([...(Array.isArray(custom.seen) ? custom.seen : []), ...ids])] });
  }

  /** Marks a secret as found. Returns it the first time, null after that. */
  function findSecret(id, level = 99) {
    const secret = SECRETS.find((s) => s.id === id);
    if (!secret || loadKipCustomization(level).secrets[id]) return null;
    saveKipCustomization({ secrets: { [id]: true } }, level);
    return secret;
  }

  const CHANNEL_ORDER = ['kip', 'timer', 'next', 'cards', 'fire', 'fish', 'pong', 'draw', 'space', 'saver'];
  /** The channels on his dial now, in dial order. */
  function channelsFor(level, secrets = {}) {
    return CHANNEL_ORDER.filter((id) => isEarned(KIP_CHANNELS[id], level, secrets));
  }

  /** The windows a click goes through, in order. */
  function windowsFor(level) {
    return Object.keys(WINDOW_SCENES).filter((id) => isEarned(WINDOW_SCENES[id], level));
  }

  const api = { getProgressionTitle, allUnlocks, getUnlockedPerks, getNewlyUnlockedPerks, resolvePhosphorTheme, isEarned, owns, unseen, markSeen, loadKipCustomization, saveKipCustomization, findSecret, channelsFor, windowsFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipLevels = api;
})(typeof window !== 'undefined' ? window : globalThis);
