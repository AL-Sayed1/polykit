'use strict';

// Kip's persistent state (<userData>/companion.json). The desktop app is the only writer.
const path = require('path');
const revisioned = require('./storage/revisionedFile');
const { runMigrations } = require('./storage/migrations');
const { createChangeJournal } = require('./content/journal');
const KipXp = require('../shared/kipXp');

const VERSION = 2;
const MAX_FIELD_BYTES = 64 * 1024;
const MAX_EARNED_BYTES = 1024 * 1024; // it names every finished task
const NOTE_EARNED_MS = 5 * 60 * 1000; // XP changes with every card reviewed: the change journal hears of it now and then
// `pet` is the desktop Kip window: { popped, x, y, edge }. `addonXp` is the XP each addon gave Kip
// ({ <addon id>: points }, api.kip.awardXp). `earned` is the XP ledger (src/shared/kipXp.js). `ui` holds what Kip
// remembers (lamp, sound, the drawing on his glass, what he already told you). `deadlines` is only kept for PolyKit
// 4.2 and older. `elsewhere` is what he earned on the person's other computers (kipXp.js); only bring() writes it.
const OBJECT_FIELDS = ['custom', 'ui', 'deadlines', 'pet', 'addonXp', 'earned'];

function emptyState() {
  return { version: VERSION, xp: 0, level: 1, custom: null, ui: null, celebratedLevel: null, deadlines: null, pet: null, addonXp: null, earned: null, elsewhere: null };
}

// Returns only the valid fields of a patch; invalid ones are dropped.
function sanitizePatch(patch) {
  const out = {};
  if (!patch || typeof patch !== 'object') return out;
  for (const key of OBJECT_FIELDS) {
    const v = patch[key];
    if (v && typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v).length <= (key === 'earned' ? MAX_EARNED_BYTES : MAX_FIELD_BYTES)) out[key] = v;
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
    this.journal = createChangeJournal({ dataDir });
    this.notedAt = 0;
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
    return this._write(current, { ...current.state, ...sanitizePatch(patch), version: VERSION });
  }

  _write(current, state) {
    const { revision } = revisioned.write(this.file, state, { expectedRevision: current.revision });
    this._note(current.state, state);
    return { state, exists: true, revision };
  }

  /** Notes in the change journal what somebody who carries Kip elsewhere wants to know. */
  _note(before, after) {
    const differ = (pick) => JSON.stringify(pick(before)) !== JSON.stringify(pick(after));
    const records = [];
    if (differ((s) => [s.custom, s.ui?.art])) records.push({ entity: 'kip', kind: 'updated', id: 'look' });
    const now = Date.now();
    if (differ((s) => [s.xp, s.elsewhere, s.earned?.id]) && (differ((s) => s.elsewhere) || now - this.notedAt > NOTE_EARNED_MS)) {
      this.notedAt = now;
      records.push({ entity: 'kip', kind: 'updated', id: 'earned' });
    }
    this.journal.append(records);
  }

  /** What Kip has that is worth having on another computer: { earned (a table, or null), custom, art }. */
  shared() {
    const { state } = this.get();
    // Until the window has counted once, an older ledger says nothing others could add up.
    const own = state.earned?.id ? KipXp.tableOf(state.earned, { xp: state.xp, celebrated: state.celebratedLevel, addonXp: state.addonXp }) : null;
    return { earned: own && KipXp.joinTables(own, state.elsewhere), custom: state.custom, art: String(state.ui?.art || '') };
  }

  /** Takes in what Kip earned and how he looks elsewhere (services/content/kip.js). */
  bring({ earned, replace = false, custom, art }) {
    const current = this.get();
    let next = { ...current.state, version: VERSION };
    if (earned && replace) next = KipXp.replaced(next, earned);
    else if (earned) {
      const elsewhere = KipXp.joinTables(next.elsewhere, earned);
      const xp = Math.max(next.xp || 0, Number(elsewhere.xp) || 0);
      next = { ...next, elsewhere, xp, level: KipXp.levelOf(xp) };
    }
    if (custom) next.custom = custom;
    if (custom && String(next.ui?.art || '') !== art) next.ui = { ...next.ui, art };
    for (const key of ['elsewhere', 'earned']) if (JSON.stringify(next[key] || null).length > MAX_EARNED_BYTES) throw new Error('Kip’s record is too large');
    if (JSON.stringify(next.custom || null).length > MAX_FIELD_BYTES) throw new Error('Kip’s look is too large');
    return this._write(current, next);
  }

  /** This copy of PolyKit counts for itself from now on (kipXp.js renew). */
  renew() {
    const current = this.get();
    return this._write(current, KipXp.renew(current.state));
  }
}

module.exports = { CompanionStore, emptyState };
