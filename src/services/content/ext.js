'use strict';

// `ext` holds what addons keep on an item: { "<addon id>": <plain JSON> }, at most 64 KB per addon. PolyKit keeps
// it through every save, export and backup, and never reads it.
const EXT_KEY_RE = /^[a-z][a-z0-9-]{1,39}$/;
const MAX_EXT_BYTES = 64 * 1024;
const MAX_EXT_ADDONS = 20;

/** A clean copy of `raw`, or undefined when there is nothing to keep. Bad entries are dropped. */
function cleanExt(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out = {};
  for (const [key, value] of Object.entries(raw).slice(0, MAX_EXT_ADDONS)) {
    if (!EXT_KEY_RE.test(key) || value === undefined || value === null) continue;
    try {
      const json = JSON.stringify(value);
      if (json !== undefined && json.length <= MAX_EXT_BYTES) out[key] = JSON.parse(json);
    } catch { /* not plain JSON */ }
  }
  return Object.keys(out).length ? out : undefined;
}

/** `current` with one addon's entry replaced; null removes it. Throws when the value is too big or not JSON. */
function setExt(current, addonId, value) {
  if (!EXT_KEY_RE.test(String(addonId))) throw new Error(`Bad addon id "${addonId}"`);
  const out = { ...(current || {}) };
  if (value === null || value === undefined) {
    delete out[addonId];
  } else {
    if (!(addonId in out) && Object.keys(out).length >= MAX_EXT_ADDONS) {
      throw new Error(`This item already holds values from ${MAX_EXT_ADDONS} addons`);
    }
    let json;
    try {
      json = JSON.stringify(value);
    } catch {
      json = undefined;
    }
    if (json === undefined) throw new Error('ext must be plain JSON');
    if (json.length > MAX_EXT_BYTES) throw new Error(`ext is ${json.length} characters; one addon can keep ${MAX_EXT_BYTES}`);
    out[addonId] = JSON.parse(json);
  }
  return Object.keys(out).length ? out : undefined;
}

module.exports = { cleanExt, setExt, MAX_EXT_BYTES };
