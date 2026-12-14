'use strict';

// Addon alert types (manifest `notifications`) are switched on and off in Settings → Notifications, next to
// PolyKit's own. Their choices are kept in config.notifier.addon_categories as { "<addon id>:<type id>": boolean }.

const KEY_RE = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{0,39}$/;
const MAX_KEYS = 200;

/** Keeps only well-formed keys with true/false values. */
function normalizeAddonCategories(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (Object.keys(out).length >= MAX_KEYS) break;
    if (KEY_RE.test(key) && typeof value === 'boolean') out[key] = value;
  }
  return out;
}

module.exports = { normalizeAddonCategories, ADDON_CATEGORY_KEY_RE: KEY_RE };
