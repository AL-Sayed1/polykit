'use strict';

/**
 * Pure schema upgrader. `steps[n]` turns version n data into version n + 1 data.
 * Data written by a newer PolyKit is refused so it is never downgraded or overwritten.
 */
function runMigrations({ name, data, currentVersion, steps = {} } = {}) {
  if (!data || typeof data !== 'object') throw new Error(`${name}: data must be an object`);
  let version = Number.isInteger(data.version) ? data.version : 0;
  if (version > currentVersion) {
    throw new Error(`${name}: file version ${version} is newer than this PolyKit supports (${currentVersion})`);
  }
  let out = data;
  const changed = version < currentVersion;
  while (version < currentVersion) {
    const step = steps[version];
    if (typeof step !== 'function') throw new Error(`${name}: no migration from version ${version}`);
    out = { ...step(structuredClone(out)), version: version + 1 };
    version += 1;
  }
  return { data: out, changed };
}

module.exports = { runMigrations };
