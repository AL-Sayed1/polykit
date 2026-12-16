'use strict';

// The three reference addons in examples/addons/ use only the public addon API. They share nothing with core, so if
// one of them breaks, a hook broke.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { buildPackage, parsePackage } = require('../../src/services/addonPackage');

const ROOT = path.resolve(__dirname, '..', '..');
const DIR = path.join(ROOT, 'examples', 'addons');
const PKADDON = path.join(ROOT, 'ai-skill', 'skills', 'polykit-addon', 'scripts', 'pkaddon.js');
const NAMES = fs.readdirSync(DIR).sort();

const run = (args) => spawnSync(process.execPath, [PKADDON, ...args], { cwd: ROOT, encoding: 'utf8' });

test('there are three reference addons, none named in core', () => {
  assert.deepEqual(NAMES, ['chart-block', 'csv-deck-import', 'task-sync-folder']);
  // Help pages may point readers to them; code may not.
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' || e.name === 'pages' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
  for (const file of walk(path.join(ROOT, 'src')).filter((f) => f.endsWith('.js'))) {
    const text = fs.readFileSync(file, 'utf8');
    for (const name of NAMES) assert.ok(!text.includes(name), `${path.relative(ROOT, file)} knows about ${name}`);
  }
});

for (const name of NAMES) {
  test(`${name}: check and test pass, and it packs`, () => {
    const dir = path.join(DIR, name);
    const check = run(['check', dir]);
    assert.equal(check.status, 0, check.stdout + check.stderr);
    assert.doesNotMatch(check.stdout, /\bwarning PK/);
    const tried = run(['test', dir]);
    assert.equal(tried.status, 0, tried.stdout + tried.stderr);
    // PolyKit's own reader accepts the package, so it installs.
    assert.equal(parsePackage(buildPackage(dir), { appVersion: '3.1.0' }).manifest.id, name);
  });
}
