'use strict';
// Single-source-of-truth & zero-redundancy release drift guards across app, Help docs, AI skill,
// README, installers, website build, and CI workflows.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('version parity across package.json, package-lock.json, and AI skill version stamps', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const { APP_VERSION, APP_CORE_VERSION } = require('../../src/services/appVersion');
  assert.equal(APP_VERSION, pkg.version);
  assert.equal(lock.version, pkg.version, 'package-lock.json top-level version matches package.json');
  assert.equal(lock.packages?.['']?.version, pkg.version, 'package-lock.json root package matches package.json');

  const plugin = JSON.parse(read('ai-skill/.claude-plugin/plugin.json'));
  const apiJson = JSON.parse(read('ai-skill/skills/polykit-addon/references/api.json'));
  const builtins = JSON.parse(read('ai-skill/skills/polykit-addon/references/builtins.json'));
  const skillMd = read('ai-skill/skills/polykit-addon/SKILL.md');

  assert.equal(plugin.version, APP_CORE_VERSION);
  assert.equal(apiJson.polykit, APP_CORE_VERSION);
  assert.equal(builtins.polykit, undefined, 'builtins.json must not duplicate polykit version');
  assert.ok(skillMd.includes(`PolyKit **${APP_CORE_VERSION}**`), 'SKILL.md states exact APP_CORE_VERSION');
});

test('no hardcoded app version fallbacks or version-stamped README badges/headings remain', () => {
  assert.equal(read('src/main/ipc/mcp.js').includes("version: '3.0.0'"), false);
  assert.equal(read('build/build-win-installer.js').includes("'2.0.0'"), false);
  assert.equal(read('build/win-installer/src/InstallerWindow.xaml').includes('v2.0.0'), false);
  assert.ok(read('build/win-installer/src/InstallerWindow.xaml').includes('v__POLYKIT_VERSION__'));

  const readme = read('README.md');
  assert.doesNotMatch(readme, /img\.shields\.io\/badge\/version-\d+\.\d+\.\d+/);
  assert.match(readme, /img\.shields\.io\/github\/v\/release\/AL-Sayed1\/polykit/);
  assert.doesNotMatch(readme, /What's new in \d+\.\d+\.\d+/);
  assert.doesNotMatch(readme, /-v3\.0\.0\.png/);

  const { prepareSources } = require('../../build/win-installer/lib/stub');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-stub-'));
  try {
    assert.throws(() => prepareSources(tmpDir, { version: '', installSizeMb: '300' }, require('../../build/win-installer/hints.json')), /non-empty/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('projectMeta, questionTypes, mcpCatalog, addonPackage, and README stay in sync', () => {
  const pkg = JSON.parse(read('package.json'));
  const Meta = require('../../src/shared/projectMeta');
  const QT = require('../../src/shared/questionTypes');
  const MCP = require('../../src/shared/mcpCatalog');
  const addonPkg = require('../../src/services/addonPackage');
  const { CARD_TYPES } = require('../../src/mcp/schemas/studyCards');
  const { ALL_TOOL_NAMES } = require('../../src/mcp/toolManifest');
  const { EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');

  assert.equal(Meta.LICENSE, pkg.license);
  assert.ok(pkg.repository.url.endsWith(`/${Meta.REPO.slug}`));

  assert.equal(Meta.ADDON_LIMITS.maxPackageMb, addonPkg.MANIFEST_LIMITS.maxPackageMb);
  assert.equal(Meta.ADDON_LIMITS.maxUnpackedMb, addonPkg.MANIFEST_LIMITS.maxUnpackedMb);
  assert.equal(Meta.ADDON_LIMITS.maxFiles, addonPkg.MANIFEST_LIMITS.maxFiles);
  assert.equal(Meta.ADDON_LIMITS.maxShortcuts, addonPkg.MANIFEST_LIMITS.maxShortcuts);
  assert.equal(Meta.ADDON_LIMITS.maxNotifications, addonPkg.MANIFEST_LIMITS.maxNotifications);

  // The file-manager thumbnailers run outside the app, so they repeat the package limit.
  const bytes = addonPkg.MAX_PACKAGE_BYTES;
  assert.equal(require('../../src/shared/fileTypes').FILE_TYPES.find((t) => t.ext === 'pkaddon').maxBytes, bytes);
  for (const file of ['src/services/pkaddonIcon.js', 'src/main/thumbnailCli.js', 'build/win-installer/thumbs/PkaddonThumbnail.cs', 'build/mac-thumbnail/ThumbnailProvider.swift']) {
    assert.ok(read(file).includes(`${bytes / 1024 / 1024} * 1024 * 1024`), `${file} accepts packages up to ${bytes / 1024 / 1024} MB`);
  }

  assert.deepEqual([...QT.VALID_TYPES].sort(), [...CARD_TYPES].sort());
  const readme = read('README.md');
  assert.ok(readme.includes(`${QT.QUESTION_TYPE_COUNT} question types`), `README.md mentions ${QT.QUESTION_TYPE_COUNT} question types`);

  assert.deepEqual([...ALL_TOOL_NAMES].sort(), [...MCP.MCP_TOOL_NAMES].sort());
  assert.deepEqual([...EXPECTED_MCP_TOOL_NAMES].sort(), [...MCP.MCP_TOOL_NAMES].sort());
});

test('Help pages have no stale workspace tab range (Mod+1-8) and match views.js tab count', () => {
  const { WORKSPACE_TAB_ORDER } = require('../../src/shared/views');
  const pagesDir = path.join(ROOT, 'src', 'renderer', 'features', 'help', 'pages');
  for (const file of fs.readdirSync(pagesDir).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(pagesDir, file), 'utf8');
    assert.doesNotMatch(src, /Mod\+1[–-]8/, `${file} must not hardcode Mod+1-8`);
  }
  const Docs = require('../../src/shared/helpDocs');
  assert.equal(Docs.builtInFacts().workspaceTabRange, `1–${WORKSPACE_TAB_ORDER.length}`);
});

test('website builds offline from site/build.mjs, prunes stale docs, and preserves Search Console file', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-site-ssot-'));
  try {
    const staleDoc = path.join(out, 'docs', 'obsolete-deleted-page.html');
    fs.mkdirSync(path.dirname(staleDoc), { recursive: true });
    fs.writeFileSync(staleDoc, '<html>stale</html>');

    const res = spawnSync(process.execPath, [path.join(ROOT, 'site', 'build.mjs'), '--offline', '--out', out], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(fs.existsSync(staleDoc), false, 'stale docs/*.html files are pruned on build');

    for (const rel of ['index.html', 'whats-new.html', 'store.html', 'assets/store.js', '404.html', 'docs/index.html', 'docs/search.json', 'googlec92cc55088d81f41.html', '.nojekyll']) {
      assert.ok(fs.existsSync(path.join(out, rel)), `${rel} exists in built site`);
    }
    assert.equal(
      fs.readFileSync(path.join(out, 'googlec92cc55088d81f41.html'), 'utf8'),
      read('site/googlec92cc55088d81f41.html'),
      'Google Search Console verification file preserved byte-for-byte',
    );

    const home = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
    const { QUESTION_TYPE_COUNT } = require('../../src/shared/questionTypes');
    assert.ok(home.includes(`${QUESTION_TYPE_COUNT} question types`), 'website home states canonical question type count');
    assert.doesNotMatch(home, /\{\{[A-Z_]+/);
    // Kip on the site is the app's pixel Kip, drawn live; the old drawing (kip/scene.js) must not come back.
    for (const rel of ['index.html', '404.html', 'store.html', 'docs/index.html', 'docs/kip.html']) {
      const page = fs.readFileSync(path.join(out, rel), 'utf8');
      assert.doesNotMatch(page, /crt-chassis|crt-scene/, `${rel} has no drawn Kip`);
      assert.match(page, /assets\/kip\.js/, `${rel} draws Kip`);
    }
    for (const part of ['PolyKitKipStage', 'PolyKitKipSprite', 'PolyKitKipLife']) assert.ok(fs.readFileSync(path.join(out, 'assets/app/demos.js'), 'utf8').includes(`root.${part} =`), part);

    // GitHub and Microsoft Store pages open in a new tab; a file download stays in this one.
    const storePage = fs.readFileSync(path.join(out, 'store.html'), 'utf8');
    const { MICROSOFT_STORE, REPO } = require('../../src/shared/projectMeta');
    assert.ok(storePage.includes(`href="ms-windows-store://pdp/?ProductId=${MICROSOFT_STORE.id}"`));
    const links = [...(home + storePage).matchAll(/<a [^>]*href="(https:\/\/(?:github|apps\.microsoft)\.com\/[^"]*)"[^>]*>/g)];
    assert.ok(links.some(([, url]) => url === MICROSOFT_STORE.url) && links.some(([, url]) => url.includes('/releases/download/')));
    for (const [tag, url] of links) assert.equal(tag.includes('target="_blank" rel="noopener"'), !url.includes('/releases/download/'), tag);
    assert.ok(read('README.md').includes(`${REPO.siteUrl}store.html`), 'the README opens the Store through the website');

    // Google's sign-in for PolyKit Sync points at this page: it keeps its address, the section, and the home page's link.
    const privacy = fs.readFileSync(path.join(out, 'docs/privacy.html'), 'utf8');
    assert.match(privacy, /id="polykit-sync"/);
    assert.match(privacy, /href="privacy\.html#polykit-sync"/);
    assert.match(home, /href="docs\/privacy\.html"/);

    const Docs = require('../../src/shared/helpDocs');
    for (const page of Docs.ordered()) {
      const file = page.id === 'welcome' ? 'docs/index.html' : `docs/${page.id}.html`;
      assert.ok(fs.existsSync(path.join(out, file)), `${file} built for Help page ${page.id}`);
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('CI workflows enforce release-locked website docs and tag === package.json version', () => {
  const pagesWf = read('.github/workflows/pages.yml');
  assert.ok(pagesWf.includes('workflow_call:'), 'pages.yml supports workflow_call from release.yml');
  assert.ok(pagesWf.includes('ref: refs/tags/${{ steps.release.outputs.tag }}'), 'pages.yml checks out the published release tag');
  assert.equal(/\n\s*paths:\s*\n\s*-\s*'src\//.test(pagesWf), false, 'pages.yml must not deploy unreleased src/ pushes on main');

  const releaseWf = read('.github/workflows/release.yml');
  assert.ok(releaseWf.includes('if [ "$TAG" != "v${PKG_VERSION}" ]; then'), 'release.yml rejects tag/package.json mismatch');
  assert.ok(releaseWf.includes('uses: ./.github/workflows/pages.yml'), 'release.yml deploys website after publishing');
  assert.equal(/release upload "\$TAG"/.test(releaseWf), false, 'a build never touches the files of a release that is out');
});
