'use strict';

// The addon store in the real app, with a folder of files as its internet: getting an addon without a restart, the
// filter, adding a repository by its link, and updates that ask first about one that reaches more.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');
const { buildPackage } = require('../../src/services/addonPackage');
const { factsOf } = require('../../src/services/addonSummary');
const { OFFICIAL_SOURCE } = require('../../src/services/addonSources');

/** An addon as the .pkaddon file it would be: a page always, a background script when `main` is set. */
function packAddon(id, version, { main = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-st-'));
  try {
    const manifest = { id, name: `Addon ${id}`, version, polykit: '>=3.0.0', renderer: { scripts: ['app.js'] }, ...(main ? { main: 'main.js' } : {}) };
    fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(dir, 'app.js'), `PolyKitAddons.register('${id}', async (api) => { api.views.add({ id: '${id}', title: 'Page ${id}', icon: 'spark', render: (el) => { el.textContent = 'Hello from ${id}'; } }); });`);
    if (main) fs.writeFileSync(path.join(dir, 'main.js'), 'exports.activate = async () => {}; exports.deactivate = () => {};');
    return { manifest, bytes: buildPackage(dir) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('Tier 2: the addon store', () => {
  it('T2-ST-01: gets an addon without a restart, filters, adds a repository and updates, asking first where it must', async () => {
    const env = createHermeticEnv();
    const net = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-net-'));
    const put = (address, body) => {
      const url = new URL(address);
      const file = path.join(net, url.hostname, url.pathname);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, body);
    };
    const publish = (address, name, packages) => put(address, JSON.stringify({
      format: 1,
      name,
      addons: packages.map(([{ manifest: m, bytes }, category, tags]) => {
        const url = `https://example.org/files/${m.id}.pkaddon`;
        put(url, bytes);
        return {
          id: m.id, name: m.name, category, tags, summary: `About ${m.id}`, facts: factsOf(m),
          versions: [{ version: m.version, polykit: '3.0.0', url, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), size: bytes.length, notes: '- Better' }],
        };
      }),
    }));
    publish(OFFICIAL_SOURCE.url, 'Test list', [
      [packAddon('alpha', '1.1.0'), 'Themes', ['Calm']], [packAddon('beta', '2.0.0', { main: true }), 'Themes', []], [packAddon('gamma', '1.0.0'), 'Courses', ['Calm']],
    ]);
    publish('https://raw.githubusercontent.com/someone/extras/HEAD/addons.json', 'Extras', [[packAddon('delta', '1.0.0'), 'Games', []]]);

    try {
      env.seedConfig({ auto_update: false });
      const staged = path.join(env.dataDir, 'addons', '.staged');
      fs.mkdirSync(staged, { recursive: true });
      for (const id of ['alpha', 'beta', 'own']) fs.writeFileSync(path.join(staged, `${id}.pkaddon`), packAddon(id, '1.0.0').bytes);
      const smoke = await runElectronSmoke({
        dataDir: env.dataDir,
        configPath: env.configPath,
        electronUserData: env.electronUserData,
        extraEnv: { POLYKIT_ADDON_LISTS: net },
        timeoutMs: 60000,
        script: `(async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const store = document.getElementById('view-addons');
          const until = async (test) => { for (let i = 0; i < 80; i++) { const found = test(); if (found) return found; await sleep(100); } throw new Error('never: ' + test); };
          const button = (text, within = document) => [...within.querySelectorAll('button')].find((b) => b.textContent.trim() === text && b.offsetParent && !b.disabled);
          const press = async (text, within) => (await until(() => button(text, within))).click();
          const names = () => [...store.querySelectorAll('.pk-store-card h3')].map((h) => h.textContent.replace('Addon ', '')).join(' ');
          const versions = async () => (await window.polykit.addons.list()).addons.map((a) => a.id + ' ' + a.version + (a.source ? ' from ' + a.source.slice(0, 2) : '')).sort();
          const out = {};
          try {
          await sleep(1200);
          out.inSidebar = Boolean(document.querySelector('.sidebar [data-view="addons"]'));
          document.querySelector('[data-nav="settings"]').click();
          await until(() => document.getElementById('set-addons-main').textContent.startsWith('3 addons'));
          document.getElementById('btn-set-addons-store').click();
          await until(() => store.querySelector('.pk-store-card'));

          // Get, and it is there, in the same page.
          window.stayed = true;
          const card = () => [...store.querySelectorAll('.pk-store-card')].find((c) => c.textContent.includes('Addon gamma'));
          (await until(() => card() && button('Get', card()))).click();
          await until(() => window.PolyKitAddons.list().some((a) => a.id === 'gamma' && a.status === 'active'));
          await until(() => button('Open', card()));
          out.gammaView = Boolean(document.querySelector('[data-view="gamma"], [data-nav="gamma"]'));

          // One Filter button with only what is there, and a chip for what is picked.
          await press('Filter');
          out.choices = [...store.querySelectorAll('.pk-store-filter-group button')].map((b) => b.querySelector('span').textContent + ' ' + b.querySelector('small').textContent);
          await press('Themes2', store.querySelector('.pk-store-filters'));
          out.themes = names();
          await press('Calm1', store.querySelector('.pk-store-filters'));
          out.chips = [...store.querySelectorAll('.pk-store-chip')].map((c) => c.textContent).join(' ') + ': ' + names();
          await press('Themes', store.querySelector('.pk-store-chips'));
          out.withoutOne = names();
          await press('Clear', store);

          // A repository by its link; its addon asks for trust.
          await press('Repositories');
          await press('Add Repository');
          const input = document.querySelector('.pk-store-sheet input');
          input.value = 'https://github.com/someone/extras';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          out.found = (await until(() => document.querySelector('.pk-store-link-found'))).innerText;
          await press('Add Repository', document.querySelector('.pk-store-sheet'));
          await until(() => names() === 'delta');
          await press('Get', store);
          const trust = await until(() => document.querySelector('.pk-store-sheet [data-sure]'));
          out.trust = trust.closest('.pk-store-sheet').innerText;
          trust.click();
          await until(() => window.PolyKitAddons.list().some((a) => a.id === 'delta' && a.status === 'active'));
          out.category = (await window.polykit.addonStore.state()).addons.filter((a) => a.id === 'delta').map((a) => a.category + ', ' + a.tags.join())[0];

          // Update All: one question, for what the new version can do that the old one could not.
          const applied = [];
          window.PolyKitAddonChanges.apply = async (list) => { applied.push(...list.map((x) => x.id + ' ' + x.page)); };
          await press('Updates2');
          await press('Update All');
          const more = await until(() => document.querySelector('.pk-store-sheet [data-sure]'));
          out.question = more.closest('.pk-store-sheet').innerText;
          out.beforeYes = await versions();
          more.click();
          await until(() => applied.length);
          out.applied = applied.sort();
          out.after = await versions();
          out.stayed = window.stayed === true;
          return out;
          } catch (err) { return { error: String(err.stack || err), page: store.innerText.slice(0, 1500), out }; }
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.ok(r, JSON.stringify(smoke.report).slice(0, 2000));
      assert.equal(r.error, undefined, JSON.stringify(r));
      assert.equal(r.inSidebar, false, 'the store has no place in the sidebar');
      assert.equal(r.gammaView, true, 'its page is there at once');
      assert.deepEqual(r.choices, ['Courses 1', 'Themes 2', 'Calm 2'], 'nothing that would find nothing, and one repository is no choice');
      assert.equal(r.themes, 'alpha beta');
      assert.equal(r.chips, 'Themes Calm: alpha', 'what is in use can be taken away on its own');
      assert.equal(r.withoutOne, 'alpha gamma');
      assert.match(r.found, /Extras[\s\S]*Addon delta/);
      assert.match(r.trust, /Addon delta[\s\S]*trust/);
      assert.equal(r.category, 'Miscellaneous, Games', 'a category PolyKit does not have becomes a tag');
      assert.match(r.question, /Addon beta[\s\S]*Works in the background/);
      assert.doesNotMatch(r.question, /Addon alpha/, 'only what is new is asked about');
      assert.deepEqual(r.beforeYes, ['alpha 1.1.0 from of', 'beta 1.0.0', 'delta 1.0.0 from r-', 'gamma 1.0.0 from of', 'own 1.0.0']);
      assert.deepEqual(r.applied, ['alpha reload', 'beta reload']);
      assert.deepEqual(r.after, ['alpha 1.1.0 from of', 'beta 2.0.0 from of', 'delta 1.0.0 from r-', 'gamma 1.0.0 from of', 'own 1.0.0']);
      assert.equal(r.stayed, true, 'without loading the page again');
    } finally {
      env.cleanup();
      fs.rmSync(net, { recursive: true, force: true });
    }
  });
});
