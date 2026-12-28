'use strict';

// Automatic update checks in the real app, against a local stand-in for GitHub's releases list.
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createMockPortalSuite } = require('./helpers/mockServers');
const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');
const { STUDENT } = require('./fixtures/syntheticData');
const { buildPackage } = require('../../src/services/addonPackage');
const { factsOf } = require('../../src/services/addonSummary');

/** An addon as the .pkaddon file it would be: a page script always, a background script when `main` is set. */
function packAddon(id, version, { main = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-up-'));
  try {
    const manifest = { id, name: `Addon ${id}`, version, polykit: '>=3.0.0', renderer: { scripts: ['app.js'] }, ...(main ? { main: 'main.js' } : {}) };
    fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(dir, 'app.js'), `PolyKitAddons.register('${id}', async () => {});`);
    if (main) fs.writeFileSync(path.join(dir, 'main.js'), 'exports.activate = async () => {};');
    return { manifest, bytes: buildPackage(dir) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** The official list with these packages. Its first answer is an error, as when the network is down. */
function addonListServer(packages) {
  const hits = [];
  const list = {
    format: 1,
    name: 'Test list',
    addons: packages.map(({ manifest: m, bytes }) => ({
      id: m.id, name: m.name, category: 'Games', summary: 'For the test', facts: factsOf(m),
      versions: [{ version: m.version, polykit: '3.0.0', url: `https://raw.githubusercontent.com/files/${m.id}.pkaddon`, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), size: bytes.length }],
    })),
  };
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    const file = packages.find((p) => req.url === `/files/${p.manifest.id}.pkaddon`);
    if (file) return res.end(file.bytes);
    res.writeHead(hits.length === 1 ? 500 : 200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(list));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, hits, origin: `http://127.0.0.1:${server.address().port}` })));
}

function releasesServer(releases) {
  const hits = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(releases));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, hits, url: `http://127.0.0.1:${server.address().port}/releases` })));
}

// Versions are worked out from package.json, so a version bump never breaks these tests: the real
// release is one patch ahead of the app, and the pre-release and draft are further ahead still.
const [MAJOR, MINOR, PATCH] = require('../../package.json').version.split(/[.+-]/).map(Number);
const NEXT = `${MAJOR}.${MINOR}.${PATCH + 1}`;

const RELEASES = [
  { tag_name: `v${MAJOR}.${MINOR + 9}.0`, draft: false, prerelease: true, assets: [] },
  { tag_name: `v${MAJOR + 1}.0.0`, draft: true, prerelease: false, assets: [] },
  { tag_name: 'trailer-assets', draft: false, prerelease: false, assets: [] },
  {
    tag_name: `v${NEXT}`,
    name: `PolyKit ${NEXT}`,
    draft: false,
    prerelease: false,
    html_url: `https://github.com/AL-Sayed1/polykit/releases/tag/v${NEXT}`,
    body: 'Small fixes.\n\n### Downloads\n- files',
    assets: [],
  },
];

async function launch({ autoUpdate }) {
  const suite = await createMockPortalSuite();
  const feed = await releasesServer(RELEASES);
  const env = createHermeticEnv();
  try {
    env.seedConfig({
      auto_update: autoUpdate,
      moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
    });
    const smoke = await runElectronSmoke({
      dataDir: env.dataDir,
      configPath: env.configPath,
      electronUserData: env.electronUserData,
      rewriteMap: suite.rewriteMap,
      extraEnv: { POLYKIT_UPDATE_FEED: feed.url, POLYKIT_UPDATE_MODE: 'notice', POLYKIT_UPDATE_FIRST_MS: '300' },
      script: `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const $ = (id) => document.getElementById(id);
        for (let i = 0; i < 50 && ${autoUpdate ? '$("sidebar-update-btn")?.hidden !== false' : 'i < 15'}; i++) await sleep(200);
        const out = { sidebarShown: $('sidebar-update-btn')?.hidden === false, sidebarText: $('sidebar-update-btn')?.textContent || '' };
        document.querySelector('[data-nav="settings"]')?.click();
        await sleep(600);
        out.toggle = $('set-auto-update')?.checked;
        out.desc = $('settings-updates-desc')?.textContent || '';
        out.action = $('btn-update-action')?.hidden ? '' : $('btn-update-action')?.textContent;
        const manual = await window.polykit.updates.check();
        out.manualStatus = manual.status;
        out.manualVersion = manual.latest?.version || '';
        out.hasFile = 'file' in manual;
        return out;
      })()`,
    });
    return { smoke, hits: feed.hits };
  } finally {
    feed.server.close();
    env.cleanup();
    await suite.close?.();
  }
}

describe('Tier 2: automatic update checks', () => {
  it('T2-UP-01: a newer GitHub release shows in the sidebar and Settings; drafts, pre-releases and other tags are ignored', async () => {
    const { smoke, hits } = await launch({ autoUpdate: true });
    assert.equal(smoke.exitCode, 0, smoke.stderr);
    const r = smoke.report.customResult;
    assert.ok(hits.length >= 2, 'one automatic check and one manual check');
    assert.equal(r.sidebarShown, true);
    assert.ok(r.sidebarText.includes(NEXT), r.sidebarText);
    assert.equal(r.toggle, true);
    assert.ok(r.desc.includes(`PolyKit ${NEXT} is available`), r.desc);
    assert.equal(r.action, 'Download');
    assert.equal(r.manualStatus, 'available');
    assert.equal(r.manualVersion, NEXT);
    assert.equal(r.hasFile, false);
  });

  it('T2-UP-02: with automatic checks off, PolyKit only looks when asked', async () => {
    const { smoke, hits } = await launch({ autoUpdate: false });
    assert.equal(smoke.exitCode, 0, smoke.stderr);
    const r = smoke.report.customResult;
    assert.equal(hits.length, 1, 'only the manual check reached GitHub');
    assert.equal(r.sidebarShown, false);
    assert.equal(r.toggle, false);
    assert.equal(r.manualStatus, 'available');
  });

  it('T2-UP-03: Settings checks for addon updates when asked, and Update All stages them, asking first about one that reaches more', async () => {
    const env = createHermeticEnv();
    const feed = await addonListServer([packAddon('alpha', '1.1.0'), packAddon('beta', '2.0.0', { main: true }), packAddon('gamma', '1.0.0'), packAddon('delta', '1.0.0')]);
    try {
      env.seedConfig({ auto_update: false });
      const staged = path.join(env.dataDir, 'addons', '.staged');
      fs.mkdirSync(staged, { recursive: true });
      for (const id of ['alpha', 'beta', 'gamma', 'own']) fs.writeFileSync(path.join(staged, `${id}.pkaddon`), packAddon(id, '1.0.0').bytes);
      const run = (script) => runElectronSmoke({
        dataDir: env.dataDir,
        configPath: env.configPath,
        electronUserData: env.electronUserData,
        rewriteMap: { 'https://raw.githubusercontent.com': feed.origin },
        script: `(async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const $ = (id) => document.getElementById(id);
          const until = async (test) => { for (let i = 0; i < 60 && !test(); i++) await sleep(100); return test(); };
          const versions = async () => (await window.polykit.addons.list()).addons.map((a) => a.id + ' ' + a.version + (a.pendingUpdate ? ' waiting' : '')).sort();
          const out = {};
          await sleep(1200);
          ${script}
          return out;
        })()`,
      });
      const first = await run(`
          document.querySelector('[data-nav="settings"]').click();
          await until(() => !$('set-addons-updates').classList.contains('hidden'));
          const check = $('btn-set-addons-check');
          const all = $('btn-set-addons-update');
          const row = () => [$('set-addons-updates-main').textContent, $('set-addons-updates-sub').textContent, all.classList.contains('hidden') ? '' : all.textContent];
          const idle = () => !check.disabled;
          const answer = async (label) => {
            const find = () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label && b.offsetParent);
            const button = await until(find);
            const text = button.closest('.sheet').innerText;
            button.click();
            await sleep(100);
            await until(idle);
            return text;
          };
          out.before = row();
          check.click();
          await sleep(50);
          await until(idle);
          out.offline = row();
          check.click();
          await sleep(50);
          await until(idle);
          out.found = row();
          all.click();
          out.question = await answer('Skip This Update');
          await sleep(300);
          out.skipped = row();
          out.afterSkip = await versions();
          all.click();
          await answer('Update');
          await sleep(300);
          out.done = row();
          out.afterAll = await versions();
          out.restartShown = !$('btn-set-addons-restart').classList.contains('hidden');`);
      assert.equal(first.exitCode, 0, first.stderr);
      const r = first.report.customResult;
      assert.deepEqual(r.before, ['Addon updates', 'See if the official addons you use have newer versions.', '']);
      assert.match(r.offline[1], /Could not load the addon list/);
      const unknown = 'Not on the official list, so not checked: Addon own.';
      assert.deepEqual(r.found, ['2 updates available', `Addon alpha 1.1.0, Addon beta 2.0.0 · ${unknown}`, 'Update All']);
      assert.match(r.question, /Addon beta can do more than before/);
      assert.match(r.question, /background process/);
      assert.doesNotMatch(r.question, /Addon alpha|Runs in the PolyKit window/, 'only what is new is asked about');
      assert.equal(r.skipped[0], '1 update available');
      assert.deepEqual(r.afterSkip, ['alpha 1.0.0 waiting', 'beta 1.0.0', 'gamma 1.0.0', 'own 1.0.0']);
      assert.deepEqual(r.done, ['2 updates ready', `Restart PolyKit to finish. ${unknown}`, '']);
      assert.deepEqual(r.afterAll, ['alpha 1.0.0 waiting', 'beta 1.0.0 waiting', 'gamma 1.0.0', 'own 1.0.0']);
      assert.equal(r.restartShown, true);
      const asked = feed.hits.length;
      const second = await run(`
          out.versions = await versions();
          await sleep(500);
          out.startedWith = document.querySelectorAll('[data-official-addon]').length;
          window.PolyKitOfficialAddonCard.browse();
          const shown = () => [...document.querySelectorAll('[data-official-addon]')].filter((c) => c.offsetParent).map((c) => c.dataset.officialAddon).sort();
          await until(() => shown().length);
          await sleep(300);
          const pick = async (selector) => {
            document.querySelector('[data-official-filter]').click();
            const option = document.querySelector(selector);
            await until(() => option.offsetParent);
            const text = option.offsetParent ? option.innerText.replace(/\\s+/g, ' ').trim() : 'hidden';
            option.click();
            await sleep(50);
            return [text, document.querySelector('[data-official-filter-label]').textContent, shown().join(' ')];
          };
          out.installed = await pick('[data-official-installed]');
          const search = document.querySelector('.pk-official-search');
          search.value = 'gamma';
          search.dispatchEvent(new Event('input', { bubbles: true }));
          out.searched = shown();
          search.value = '';
          out.all = await pick('[data-official-category=""]');`);
      assert.equal(second.exitCode, 0, second.stderr);
      const s = second.report.customResult;
      assert.deepEqual(s.versions, ['alpha 1.1.0', 'beta 2.0.0', 'gamma 1.0.0', 'own 1.0.0']);
      assert.equal(s.startedWith, 0);
      assert.equal(feed.hits.length, asked + 1, 'one fetch when the catalog opened, none at start');
      assert.deepEqual(s.installed, ['Installed 3', 'Installed', 'alpha beta gamma'], 'only listed addons the person has');
      assert.deepEqual(s.searched, ['gamma'], 'search works inside the filter');
      assert.deepEqual(s.all, ['All addons 4', 'Filter', 'alpha beta delta gamma']);
    } finally {
      feed.server.close();
      env.cleanup();
    }
  });
});
