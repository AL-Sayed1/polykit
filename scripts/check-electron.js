'use strict';

// Fails when the Electron this PolyKit ships with no longer gets security fixes. Electron supports its three newest
// stable major versions, so the npm registry's `latest` says which those are. release.yml runs this before a release.
//   node scripts/check-electron.js
const SUPPORTED_MAJORS = 3;
const REGISTRY = 'https://registry.npmjs.org/-/package/electron/dist-tags';

const majorOf = (version) => Number(/^(\d+)\.\d+\.\d+/.exec(String(version || ''))?.[1]) || 0;

/** `{ ok, last, message }`: `last` is true when the next Electron release ends support for this one. */
function electronSupport(installed, latest) {
  const mine = majorOf(installed);
  const newest = majorOf(latest);
  if (!mine || !newest) throw new Error(`Could not compare Electron versions: "${installed}" and "${latest}".`);
  const oldest = newest - SUPPORTED_MAJORS + 1;
  const ok = mine >= oldest;
  const last = mine === oldest;
  const message = !ok
    ? `Electron ${installed} no longer gets security fixes. Update to ${oldest} or newer (newest: ${latest}).`
    : last
      ? `Electron ${installed} is the oldest supported version. Support ends when Electron ${newest + 1} comes out.`
      : `Electron ${installed} is supported (newest: ${latest}).`;
  return { ok, last, message };
}

async function main() {
  const installed = require('../package-lock.json').packages['node_modules/electron'].version;
  const res = await fetch(REGISTRY, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`The npm registry answered ${res.status}.`);
  const { latest } = await res.json();
  const { ok, last, message } = electronSupport(installed, latest);
  console.log(ok && !last ? message : `::${ok ? 'warning' : 'error'}::${message}`);
  if (!ok) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`::error::Could not check Electron's support: ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = { electronSupport };
