'use strict';

// An addon question type's `data`, and the pictures named inside it or inside any item's `ext`: a share file
// carries them, and the computer that opens it may give them new ids.
const { MEDIA_ID_RE } = require('../contentAddressedMedia');

function mediaIdsIn(value, into) {
  if (typeof value === 'string') {
    if (MEDIA_ID_RE.test(value)) into.add(value);
  } else if (value && typeof value === 'object') {
    for (const inner of Object.values(value)) mediaIdsIn(inner, into);
  }
  return into;
}

function renameMediaIds(value, idMap) {
  if (typeof value === 'string') return idMap.get(value) || value;
  if (Array.isArray(value)) return value.map((inner) => renameMediaIds(inner, idMap));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, renameMediaIds(v, idMap)]));
  return value;
}

// An addon question type keeps its own fields in `data`: plain JSON, at most 512 KB.
const ADDON_CARD_DATA_MAX = 512 * 1024;
function addonCardData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  try {
    const json = JSON.stringify(raw);
    return json.length <= ADDON_CARD_DATA_MAX ? JSON.parse(json) : {};
  } catch {
    return {};
  }
}

module.exports = { mediaIdsIn, renameMediaIds, addonCardData };
