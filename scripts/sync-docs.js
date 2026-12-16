#!/usr/bin/env node
'use strict';

// Single entry point for keeping all derived documentation and package metadata in sync with main's sources:
//   1. Validates package-lock.json version parity against package.json.
//   2. Validates all in-app Help pages (src/shared/helpDocs.js) with views, showme, sandbox, and showcase ids.
//   3. Rebuilds (or checks with --check) the polykit-addon AI skill (ai-skill/skills/polykit-addon).
//   4. Checks the official addons catalog (scripts/official-addons).
//   5. Optionally validates the website build (--check-site) or builds to --site <dir>.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const check = process.argv.includes('--check');
const checkSite = process.argv.includes('--check-site');
const siteIdx = process.argv.indexOf('--site');
const siteDir = siteIdx >= 0 && process.argv[siteIdx + 1] ? path.resolve(process.argv[siteIdx + 1]) : null;

// 1. Package & lockfile version parity.
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const lockPath = path.join(ROOT, 'package-lock.json');
if (fs.existsSync(lockPath)) {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  if (lock.version !== pkg.version || lock.packages?.['']?.version !== pkg.version) {
    console.error(`package-lock.json version (${lock.version} / ${lock.packages?.['']?.version}) does not match package.json (${pkg.version}). Run npm run version:bump.`);
    process.exit(1);
  }
}

// 2. Validate in-app Help pages with real view, showme, sandbox, and showcase ids.
const Docs = require(path.join(ROOT, 'src', 'shared', 'helpDocs.js'));
const { VIEWS } = require(path.join(ROOT, 'src', 'shared', 'views.js'));
const { SHOW_ME } = require(path.join(ROOT, 'src', 'renderer', 'features', 'help.js'));
global.PolyKitHelpDocs = Docs;
const pagesDir = path.join(ROOT, 'src', 'renderer', 'features', 'help', 'pages');
for (const file of fs.readdirSync(pagesDir).filter((f) => f.endsWith('.js')).sort()) {
  require(path.join(pagesDir, file));
}
const sandboxIds = [...fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'features', 'help', 'sandbox.js'), 'utf8').matchAll(/define\('([a-z0-9-]+)'/g)].map((m) => m[1])
  .concat(fs.existsSync(path.join(ROOT, 'src', 'renderer', 'features', 'help', 'sandboxes'))
    ? fs.readdirSync(path.join(ROOT, 'src', 'renderer', 'features', 'help', 'sandboxes')).flatMap((f) => [...fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'features', 'help', 'sandboxes', f), 'utf8').matchAll(/define\('([a-z0-9-]+)'/g)].map((m) => m[1]))
    : []);
const showcaseIds = fs.readdirSync(path.join(ROOT, 'src', 'renderer', 'features', 'help', 'showcase'))
  .flatMap((f) => [...fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'features', 'help', 'showcase', f), 'utf8').matchAll(/Show\.define\('([a-z0-9-]+)'/g)].map((m) => m[1]));

const problems = Docs.validate({
  views: VIEWS.map((v) => v.id),
  showmeIds: Object.keys(SHOW_ME),
  sandboxIds,
  showcaseIds,
});
if (problems.length) {
  console.error('Help docs validation failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log(`Help docs OK (${Docs.ordered().length} pages).`);

// 3. Sync (or verify) the AI skill references, .d.ts and manifest schema.
const skillArgs = [path.join(ROOT, 'scripts', 'build-addon-skill.js'), ...(check ? ['--check'] : [])];
const skillRes = spawnSync(process.execPath, skillArgs, { stdio: 'inherit', cwd: ROOT });
if (skillRes.status !== 0) process.exit(skillRes.status || 1);

// 3b. The official addons catalog matches the addons' own manifests (skipped when their repositories are not here).
const catalogRes = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'official-addons', 'build.js'), ...(check ? ['--check'] : [])], { stdio: 'inherit', cwd: ROOT });
if (catalogRes.status !== 0) process.exit(catalogRes.status || 1);

// 4. Website build verification (--check-site) or explicit output (--site <dir>).
const buildScript = path.join(ROOT, 'site', 'build.mjs');
if (checkSite || siteDir) {
  const target = siteDir || fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-site-check-'));
  try {
    const siteRes = spawnSync(process.execPath, [buildScript, '--offline', '--out', target], {
      stdio: 'inherit',
      cwd: ROOT,
    });
    if (siteRes.status !== 0) process.exit(siteRes.status || 1);
  } finally {
    if (!siteDir) fs.rmSync(target, { recursive: true, force: true });
  }
}
