'use strict';

// Automatic update checks in the real app, against a local stand-in for GitHub's releases list.
const http = require('node:http');
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createMockPortalSuite } = require('./helpers/mockServers');
const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');
const { STUDENT } = require('./fixtures/syntheticData');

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
});
