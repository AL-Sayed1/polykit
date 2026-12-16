#!/usr/bin/env node
'use strict';

// The official addons have one source of truth: scripts/official-addons/catalog.json says which addons are official and
// how the catalog describes them; each addon's own addon.json and logo give the rest. This writes official-addons.json:
// the app fetches it from main when someone opens the catalog, and the website is built from it. Logos are inside it.
//
//   npm run addons:catalog              rebuild (needs the addon repositories next to this one)
//   npm run addons:catalog -- --check   fail if the written files are out of date
const fs = require('fs');
const path = require('path');
const { normalizeManifest, logoProblem } = require('../../src/services/addonPackage');
const { factsOf } = require('../../src/services/addonSummary');

const ROOT = path.resolve(__dirname, '..', '..');
const CATALOG = path.join(__dirname, 'catalog.json');
const DATA = path.join(ROOT, 'official-addons.json');

function generate(siblings = path.resolve(ROOT, '..')) {
  const { categories, addons } = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
  const list = addons.map((entry) => {
    const dir = path.join(siblings, ...entry.dir.split('/'));
    const manifest = normalizeManifest(JSON.parse(fs.readFileSync(path.join(dir, 'addon.json'), 'utf8')));
    if (manifest.id !== entry.id) throw new Error(`${entry.dir} is "${manifest.id}", not "${entry.id}".`);
    if (!categories.includes(entry.category)) throw new Error(`${entry.id}: unknown category "${entry.category}".`);
    if (!manifest.logo) throw new Error(`${entry.id} has no logo in its addon.json.`);
    const logo = fs.readFileSync(path.join(dir, ...manifest.logo.split('/')));
    const problem = logoProblem(logo);
    if (problem) throw new Error(`${entry.id}: its logo ${problem}.`);
    return {
      id: entry.id,
      name: manifest.name,
      category: entry.category,
      summary: entry.summary,
      repo: entry.repo,
      version: manifest.version,
      polykit: manifest.polykit.replace(/^>=\s*/, ''),
      logo: `data:image/png;base64,${logo.toString('base64')}`,
      facts: factsOf(manifest),
    };
  });
  return `${JSON.stringify({ categories, addons: list }, null, 2)}\n`;
}

/** Whether the written file differs from what `generate` gives. */
function stale(data) {
  return !fs.existsSync(DATA) || fs.readFileSync(DATA, 'utf8').replace(/\r\n/g, '\n') !== data;
}

function main(argv) {
  const check = argv.includes('--check');
  const { addons } = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
  const missing = addons.filter((a) => !fs.existsSync(path.resolve(ROOT, '..', ...a.dir.split('/'), 'addon.json')));
  if (missing.length) {
    console.log(`Official addons: left as they are (no checkout of ${[...new Set(missing.map((a) => a.repo))].join(', ')} next to this folder).`);
    return;
  }
  const out = generate();
  if (check) {
    if (!stale(out)) return console.log('Official addons catalog is current.');
    console.error('official-addons.json is out of date (run npm run addons:catalog).');
    process.exitCode = 1;
    return;
  }
  fs.writeFileSync(DATA, out);
  console.log('Wrote official-addons.json.');
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { generate, stale };
