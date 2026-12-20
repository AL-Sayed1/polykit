'use strict';

// Today bento layout (<userData>/dashboard/layout.json), revision-checked.
const fs = require('fs');
const path = require('path');
const revisioned = require('./storage/revisionedFile');
const { runMigrations } = require('./storage/migrations');
const bento = require('../shared/bentoGrid');

class DashboardLayoutStore {
  constructor({ dataDir } = {}) {
    if (!dataDir) throw new Error('DashboardLayoutStore: dataDir required');
    this.file = path.join(dataDir, 'dashboard', 'layout.json');
  }

  /** { layout, revision, isDefault }. Unreadable JSON throws StoreReadError; an invalid layout is backed up. */
  get() {
    const { data, revision } = revisioned.read(this.file);
    if (revision === null) return { layout: bento.defaultLayout(), revision, isDefault: true };
    const upgraded = runMigrations({ name: 'layout.json', data, currentVersion: bento.VERSION, steps: { 0: (d) => d, 1: bento.migrateToFixedRows } });
    // Upgrade legacy 3.1.0 'moodle-updates' widget id to LMS-agnostic 'coursework-updates'.
    if (Array.isArray(upgraded.data?.widgets)) {
      for (const w of upgraded.data.widgets) {
        if (w && w.id === 'moodle-updates') w.id = 'coursework-updates';
      }
    }
    const checked = bento.validateLayout(upgraded.data);
    if (!checked.ok) {
      // Keep a copy before the next save replaces it with a valid layout.
      fs.copyFileSync(this.file, this.file.replace(/\.json$/, `.corrupt-${revision.slice(0, 12)}.json`));
      return { layout: bento.defaultLayout(), revision, isDefault: true };
    }
    return { layout: checked.layout, revision, isDefault: false };
  }

  save(layout, { expectedRevision } = {}) {
    const checked = bento.validateLayout(layout);
    if (!checked.ok) throw new Error(`Invalid layout: ${checked.message}`);
    const { revision } = revisioned.write(this.file, checked.layout, { expectedRevision });
    return { layout: checked.layout, revision, isDefault: false };
  }

  /** Removes the saved layout; the default arrangement applies again. */
  reset() {
    revisioned.remove(this.file);
    return this.get();
  }
}

module.exports = { DashboardLayoutStore };
