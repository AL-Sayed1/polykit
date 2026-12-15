#!/usr/bin/env node
'use strict';

// Single-command release version bump:
//   node scripts/bump-version.js <x.y.z|patch|minor|major>
// Updates package.json + package-lock.json and regenerates all derived docs/skill files via docs:sync.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const arg = String(process.argv[2] || '').trim();

const VALID_ARG = /^(major|minor|patch|premajor|preminor|prepatch|prerelease|\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/;
if (!VALID_ARG.test(arg)) {
  console.error('Usage: node scripts/bump-version.js <x.y.z|patch|minor|major>');
  process.exit(1);
}

const npmArgs = ['version', arg, '--no-git-tag-version', '--ignore-scripts'];
const npmExec = process.env.npm_execpath;
const verRes = npmExec && fs.existsSync(npmExec)
  ? spawnSync(process.execPath, [npmExec, ...npmArgs], { cwd: ROOT, stdio: 'inherit' })
  : process.platform === 'win32'
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm.cmd', ...npmArgs], { cwd: ROOT, stdio: 'inherit' })
    : spawnSync('npm', npmArgs, { cwd: ROOT, stdio: 'inherit' });
if (verRes.status !== 0) process.exit(verRes.status || 1);

const syncRes = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'sync-docs.js')], {
  cwd: ROOT,
  stdio: 'inherit',
});
if (syncRes.status !== 0) process.exit(syncRes.status || 1);

const nextVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
console.log(`\nBumped PolyKit to ${nextVersion}.`);
console.log(`Next steps:`);
console.log(`  1. Write .github/release-notes/v${nextVersion}.md`);
console.log(`  2. Run: npm run docs:sync -- --check --check-site`);
console.log(`  3. Commit to main and tag v${nextVersion}`);
