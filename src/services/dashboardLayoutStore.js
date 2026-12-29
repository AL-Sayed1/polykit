'use strict';

// Today bento layout (<userData>/dashboard/layout.json), revision-checked.
const fs = require('fs');
const path = require('path');
const revisioned = require('./storage/revisionedFile');
const { runMigrations } = require('./storage/migrations');
const bento = require('../shared/bentoGrid');
const { createChangeJournal } = require('./content/journal');

// Cards that changed id: saved layouts keep them in place under the new one.
const RENAMED_WIDGETS = Object.freeze({ 'moodle-updates': 'coursework-updates' });

function renameWidgets(data) {
  if (!data?.breakpoints || typeof data.breakpoints !== 'object') return data;
  const breakpoints = {};
  for (const [bp, items] of Object.entries(data.breakpoints)) {
    if (!Array.isArray(items)) {
      breakpoints[bp] = items;
      continue;
    }
    const taken = new Set(items.map((it) => it?.widget));
    breakpoints[bp] = items.flatMap((it) => {
      const to = RENAMED_WIDGETS[it?.widget];
      if (!to) return [it];
      // A board that already has the new card keeps that one.
      return taken.has(to) ? [] : [{ ...it, i: it.i === it.widget ? to : it.i, widget: to }];
    });
  }
  return { ...data, breakpoints };
}

class DashboardLayoutStore {
  constructor({ dataDir } = {}) {
    if (!dataDir) throw new Error('DashboardLayoutStore: dataDir required');
    this.file = path.join(dataDir, 'dashboard', 'layout.json');
    this.changes = createChangeJournal({ dataDir });
  }

  /**
   * Once, before anything else is saved: a new person's first page is PolyKit's default, and somebody who used PolyKit
   * before without arranging Today keeps the page they know, which was never written down until now.
   */
  begin({ newPerson = false } = {}) {
    if (fs.existsSync(this.file)) return;
    revisioned.write(this.file, newPerson ? bento.defaultLayout() : bento.formerDefaultLayout(), { expectedRevision: null });
  }

  /** { layout, revision, isDefault }: isDefault while the page is PolyKit's own arrangement. Unreadable JSON throws StoreReadError; an invalid layout is backed up. */
  get() {
    const { data, revision } = revisioned.read(this.file);
    if (revision === null) return { layout: bento.defaultLayout(), revision, isDefault: true };
    const upgraded = runMigrations({ name: 'layout.json', data: renameWidgets(data), currentVersion: bento.VERSION, steps: { 0: (d) => d, 1: bento.migrateToFixedRows } });
    const checked = bento.validateLayout(upgraded.data);
    if (!checked.ok) {
      // Keep a copy before the next save replaces it with a valid layout.
      fs.copyFileSync(this.file, this.file.replace(/\.json$/, `.corrupt-${revision.slice(0, 12)}.json`));
      return { layout: bento.defaultLayout(), revision, isDefault: true };
    }
    return { layout: checked.layout, revision, isDefault: bento.isUntouched(checked.layout) };
  }

  save(layout, { expectedRevision } = {}) {
    const checked = bento.validateLayout(layout);
    if (!checked.ok) throw new Error(`Invalid layout: ${checked.message}`);
    const before = revisioned.revisionOf(this.file);
    const { revision } = revisioned.write(this.file, checked.layout, { expectedRevision });
    if (revision !== before) this._note(revision);
    return { layout: checked.layout, revision, isDefault: bento.isUntouched(checked.layout) };
  }

  /** The default arrangement again. */
  reset() {
    const before = this.get();
    revisioned.write(this.file, bento.defaultLayout());
    if (!before.isDefault) this._note(null);
    return this.get();
  }

  _note(revision) {
    this.changes.append([{ entity: 'today', kind: 'updated', id: 'layout', type: 'layout', revision }]);
  }
}

module.exports = { DashboardLayoutStore };
