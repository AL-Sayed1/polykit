'use strict';

// Kip's persistent state (<userData>/companion.json). The desktop app is the only writer.
const path = require('path');
const revisioned = require('./storage/revisionedFile');
const { runMigrations } = require('./storage/migrations');

const VERSION = 2;
const MAX_FIELD_BYTES = 64 * 1024;
// `pet` is the desktop Kip window: { popped, x, y, edge }. `addonXp` is the XP each addon gave Kip
// ({ <addon id>: points }, api.kip.awardXp). `earned` is the XP ledger (src/shared/kipXp.js). `ui` holds what Kip
// remembers (lamp, sound, the drawing on his glass, what he already told you). `deadlines` is only kept for PolyKit
// 4.2 and older.
const OBJECT_FIELDS = ['custom', 'ui', 'deadlines', 'pet', 'addonXp', 'earned'];

function emptyState() {
  return { version: VERSION, xp: 0, level: 1, custom: null, ui: null, celebratedLevel: null, deadlines: null, pet: null, addonXp: null, earned: null };
}

// Returns only the valid fields of a patch; invalid ones are dropped.
function sanitizePatch(patch) {
  const out = {};
  if (!patch || typeof patch !== 'object') return out;
  for (const key of OBJECT_FIELDS) {
    const v = patch[key];
    if (v && typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v).length <= MAX_FIELD_BYTES) out[key] = v;
  }
  const level = Number(patch.level);
  if (Number.isInteger(level) && level >= 1 && level <= 999) out.level = level;
  const xp = Number(patch.xp);
  if (Number.isFinite(xp) && xp >= 0) out.xp = Math.floor(xp);
  const celebrated = Number(patch.celebratedLevel);
  if (Number.isInteger(celebrated) && celebrated >= 1 && celebrated <= 999) out.celebratedLevel = celebrated;
  return out;
}

class CompanionStore {
  constructor({ dataDir } = {}) {
    if (!dataDir) throw new Error('CompanionStore: dataDir required');
    this.file = path.join(dataDir, 'companion.json');
  }

  /** { state, exists, revision }. `exists: false` means the legacy migration has not run yet. */
  get() {
    const { data, revision } = revisioned.read(this.file);
    if (revision === null) return { state: emptyState(), exists: false, revision };
    const upgraded = runMigrations({ name: 'companion.json', data, currentVersion: VERSION, steps: { 0: (d) => ({ ...emptyState(), ...d }), 1: (d) => ({ ...d, pet: d.pet ?? null }) } });
    return { state: upgraded.data, exists: true, revision };
  }

  /** Merges the given fields. `migrate: true` is ignored once the file exists (one-time import). */
  save(patch, { migrate = false } = {}) {
    const current = this.get();
    if (migrate && current.exists) return current;
    const state = { ...current.state, ...sanitizePatch(patch), version: VERSION };
    const { revision } = revisioned.write(this.file, state, { expectedRevision: current.revision });
    return { state, exists: true, revision };
  }
}

module.exports = { CompanionStore, emptyState };
