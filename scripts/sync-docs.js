#!/usr/bin/env node
'use strict';

// Single entry point for keeping all derived documentation in sync with main's source of truth
// (src/renderer/features/help/pages/*.js + scripts/addon-skill/apiCatalog.js):
//   1. Validates all in-app Help pages (src/shared/helpDocs.js).
//   2. Rebuilds (or checks with --check) the polykit-addon AI skill (ai-skill/skills/polykit-addon).
//   3. Optionally rebuilds a local gh-pages checkout when --site <dir> is provided
//      (on GitHub, .github/workflows/pages.yml does this automatically on push to main).
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const check = process.argv.includes('--check');
const siteIdx = process.argv.indexOf('--site');
const siteDir = siteIdx >= 0 && process.argv[siteIdx + 1] ? path.resolve(process.argv[siteIdx + 1]) : null;

// 1. Validate in-app Help pages (the central source for in-app Help, AI skill guides, and GitHub Pages docs).
const Docs = require(path.join(ROOT, 'src', 'shared', 'helpDocs.js'));
global.PolyKitHelpDocs = Docs;
const pagesDir = path.join(ROOT, 'src', 'renderer', 'features', 'help', 'pages');
for (const file of fs.readdirSync(pagesDir).filter((f) => f.endsWith('.js')).sort()) {
  require(path.join(pagesDir, file));
}
const problems = Docs.validate();
if (problems.length) {
  console.error('Help docs validation failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log(`Help docs OK (${Docs.ordered().length} pages).`);

// 2. Sync (or verify) the AI skill references, .d.ts and manifest schema.
const skillArgs = [path.join(ROOT, 'scripts', 'build-addon-skill.js'), ...(check ? ['--check'] : [])];
const skillRes = spawnSync(process.execPath, skillArgs, { stdio: 'inherit', cwd: ROOT });
if (skillRes.status !== 0) process.exit(skillRes.status || 1);

// 3. Optional local gh-pages build.
if (siteDir) {
  const buildScript = path.join(siteDir, 'tools', 'build.mjs');
  if (!fs.existsSync(buildScript)) {
    console.error(`No gh-pages build script at ${buildScript}`);
    process.exit(1);
  }
  const siteRes = spawnSync(process.execPath, [buildScript], {
    stdio: 'inherit',
    cwd: path.join(siteDir, 'tools'),
    env: { ...process.env, POLYKIT_SRC: ROOT },
  });
  if (siteRes.status !== 0) process.exit(siteRes.status || 1);
}
