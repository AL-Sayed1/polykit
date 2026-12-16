'use strict';

// Which list each installed addon came from (<addons>/.sources.json: id → source id), so that only that list can offer
// it an update: another list cannot replace an addon by reusing its id. An addon installed from a file has none.
const fs = require('fs');
const path = require('path');
const { writeJsonAtomic } = require('../services/storage/atomicJson');

function createAddonOrigins(addonsDir) {
  const file = path.join(addonsDir, '.sources.json');
  const all = () => {
    try {
      const json = JSON.parse(fs.readFileSync(file, 'utf8'));
      return json && typeof json === 'object' && !Array.isArray(json) ? json : {};
    } catch {
      return {};
    }
  };
  /** Records where `id` came from; an empty source forgets it. */
  function set(id, sourceId = '') {
    const next = all();
    if ((next[id] || '') === sourceId) return;
    if (sourceId) next[id] = sourceId;
    else delete next[id];
    fs.mkdirSync(addonsDir, { recursive: true });
    writeJsonAtomic(file, next, { mode: 0o600 });
  }
  return { all, set };
}

module.exports = { createAddonOrigins };
