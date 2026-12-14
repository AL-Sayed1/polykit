// Kip level helpers (titles, unlocked perks, effective vibes/weathers) and customization persistence.
// Moved verbatim from deskCompanion.js (Stage R4, move only). Kip state is persisted through core/companionStorage.js.
(function (root) {
  'use strict';
  const data = root.PolyKitKipData || require('./data.js');
  const { BASE_VIBES, BASE_WEATHERS, PROGRESSION_TITLES, PHOSPHOR_THEMES, LEVEL_UNLOCKS, unlockLevelOf, KIP_ACCESSORIES, WINDOW_SCENES, ARCADE_FLAIRS } = data;
  const storage = root.PolyKitCompanionStorage || require('../core/companionStorage.js');

  function getProgressionTitle(level = 1) {
    const lv = Math.max(1, Number(level) || 1);
    let best = PROGRESSION_TITLES[0].title;
    for (const item of PROGRESSION_TITLES) {
      if (lv >= item.minLevel) best = item.title;
    }
    return best;
  }

  function getUnlockedPerks(level = 1) {
    const lv = Math.max(1, Number(level) || 1);
    return LEVEL_UNLOCKS.filter((p) => p.level <= lv);
  }

  function getNewlyUnlockedPerks(fromLevel = 1, toLevel = 1) {
    const a = Math.max(1, Number(fromLevel) || 1);
    const b = Math.max(1, Number(toLevel) || 1);
    if (b <= a) return [];
    return LEVEL_UNLOCKS.filter((p) => p.level > a && p.level <= b);
  }

  function getEffectiveVibes(level = 1) {
    const lv = Math.max(1, Number(level) || 1);
    const out = [...BASE_VIBES];
    if (lv >= unlockLevelOf('synth')) out.push('synth');
    if (lv >= unlockLevelOf('brew')) out.push('brew');
    return out;
  }

  function getEffectiveWeathers(level = 1) {
    const lv = Math.max(1, Number(level) || 1);
    const out = [...BASE_WEATHERS];
    if (lv >= unlockLevelOf('shooting_stars')) out.push('shooting_stars');
    if (lv >= unlockLevelOf('skyline_lights')) out.push('skyline_lights');
    return out;
  }

  function resolvePhosphorTheme(themeId = 'amber') {
    return PHOSPHOR_THEMES[themeId] || PHOSPHOR_THEMES.amber;
  }

  function loadKipCustomization(level = 99) {
    const lv = Math.max(1, Number(level) || 1);
    const defaults = {
      phosphorTheme: 'amber',
      accessories: {
        glasses: false,
        headphones: false,
        grad_cap: false,
      },
      windowScene: 'auto',
      arcadeFlair: 'classic',
    };
    try {
          const parsed = storage.get('custom');
          if (parsed && typeof parsed === 'object') {
            if (parsed.phosphorTheme && PHOSPHOR_THEMES[parsed.phosphorTheme] && PHOSPHOR_THEMES[parsed.phosphorTheme].unlockLevel <= lv) {
              defaults.phosphorTheme = parsed.phosphorTheme;
            }
            if (parsed.accessories && typeof parsed.accessories === 'object') {
              for (const k of Object.keys(KIP_ACCESSORIES)) {
                if (Boolean(parsed.accessories[k]) && KIP_ACCESSORIES[k].unlockLevel <= lv) {
                  defaults.accessories[k] = true;
                }
              }
            }
            if (parsed.windowScene && WINDOW_SCENES[parsed.windowScene] && WINDOW_SCENES[parsed.windowScene].unlockLevel <= lv) {
              defaults.windowScene = parsed.windowScene;
            }
            if (parsed.arcadeFlair && ARCADE_FLAIRS[parsed.arcadeFlair] && ARCADE_FLAIRS[parsed.arcadeFlair].unlockLevel <= lv) {
              defaults.arcadeFlair = parsed.arcadeFlair;
            }
          }
    } catch {}
    return defaults;
  }

  function saveKipCustomization(patch = {}, level = 99) {
    const current = loadKipCustomization(level);
    const merged = {
      phosphorTheme: patch.phosphorTheme !== undefined ? patch.phosphorTheme : current.phosphorTheme,
      accessories: {
        ...current.accessories,
        ...(patch.accessories && typeof patch.accessories === 'object' ? patch.accessories : {}),
      },
      windowScene: patch.windowScene !== undefined ? patch.windowScene : current.windowScene,
      arcadeFlair: patch.arcadeFlair !== undefined ? patch.arcadeFlair : current.arcadeFlair,
    };
    storage.set('custom', merged);
    return loadKipCustomization(level);
  }


  const api = { getProgressionTitle, getUnlockedPerks, getNewlyUnlockedPerks, getEffectiveVibes, getEffectiveWeathers, resolvePhosphorTheme, loadKipCustomization, saveKipCustomization };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipLevels = api;
})(typeof window !== 'undefined' ? window : globalThis);
