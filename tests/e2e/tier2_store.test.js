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

/** 16 by 10 pixels of orange. */
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAKCAIAAAAy3EnLAAAAFElEQVR4nGO4maRNEmIY1TA0NQAAnfTfwVKzJoQAAAAASUVORK5CYII=', 'base64');
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

/** An addon as the .pkaddon file it would be: a page always, a background script when `main` is set. */
function packAddon(id, version, { main = false, page = '', code = 'exports.activate = async () => {}; exports.deactivate = () => {};' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-st-'));
  try {
    const manifest = { id, name: `Addon ${id}`, version, polykit: '>=3.0.0', renderer: { scripts: ['app.js'] }, ...(main ? { main: 'main.js' } : {}) };
    fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(dir, 'app.js'), page || `PolyKitAddons.register('${id}', async (api) => { api.views.add({ id: '${id}', title: 'Page ${id}', icon: 'spark', render: (el) => { el.textContent = 'Hello from ${id}'; } }); });`);
    if (main) fs.writeFileSync(path.join(dir, 'main.js'), code);
    return { manifest, bytes: buildPackage(dir) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** PolyKit's data folder, with what is installed, and a folder of files as its internet: the official list and someone's. */
function world(installed = [], packages = []) {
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
    addons: packages.map(([{ manifest: m, bytes }, category, tags, captions = []]) => {
      const url = `https://example.org/files/${m.id}-${m.version}.pkaddon`;
      put(url, bytes);
      return {
        id: m.id, name: m.name, category, tags, summary: `About ${m.id}`, facts: factsOf(m),
        pictures: captions.map((caption, i) => {
          const shot = `https://example.org/files/${m.id}-${i}.png`;
          put(shot, PICTURE);
          return { url: shot, sha256: sha256(PICTURE), caption };
        }),
        versions: [{ version: m.version, polykit: '3.0.0', url, sha256: sha256(bytes), size: bytes.length, notes: '- Better' }],
      };
    }),
  }));
  publish(OFFICIAL_SOURCE.url, 'Test list', [
    [packAddon('alpha', '1.1.0'), 'Themes', ['Calm']], [packAddon('beta', '2.0.0', { main: true }), 'Themes', []], [packAddon('gamma', '1.0.0'), 'Courses', ['Calm']],
  ]);
  publish('https://raw.githubusercontent.com/someone/extras/HEAD/addons.json', 'Extras', [[packAddon('delta', '1.0.0'), 'Games', []]]);
  env.seedConfig({ auto_update: false });
  const staged = path.join(env.dataDir, 'addons', '.staged');
  fs.mkdirSync(staged, { recursive: true });
  for (const id of installed) fs.writeFileSync(path.join(staged, `${id}.pkaddon`), packAddon(id, '1.0.0').bytes);
  for (const { manifest, bytes } of packages) fs.writeFileSync(path.join(staged, `${manifest.id}.pkaddon`), bytes);
  const run = (script, extraEnv = {}) => runElectronSmoke({
    dataDir: env.dataDir,
    configPath: env.configPath,
    electronUserData: env.electronUserData,
    extraEnv: { POLYKIT_ADDON_LISTS: net, ...extraEnv },
    timeoutMs: 60000,
    script: `(async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const store = document.getElementById('view-addons');
          const until = async (test) => { for (let i = 0; i < 80; i++) { const found = test(); if (found) return found; await sleep(100); } throw new Error('never: ' + test); };
          const out = {};
          try {
            ${script}
            return out;
          } catch (err) { return { error: String(err.stack || err), page: store.innerText.slice(0, 1500), out }; }
        })()`,
  });
  const cleanup = () => {
    env.cleanup();
    fs.rmSync(net, { recursive: true, force: true });
  };
  return { run, cleanup, publish, put };
}

describe('Tier 2: the addon store', () => {
  it('T2-ST-01: gets an addon without a restart, filters, adds a repository and updates, asking first where it must', async () => {
    const { run, cleanup } = world(['alpha', 'beta', 'own']);
    try {
      const smoke = await run(`
          const button = (text, within = document) => [...within.querySelectorAll('button')].find((b) => b.textContent.trim() === text && b.offsetParent && !b.disabled);
          const press = async (text, within) => (await until(() => button(text, within))).click();
          const names = () => [...store.querySelectorAll('.pk-store-card h3, .pk-store-row h3')].map((h) => h.textContent.replace('Addon ', '')).join(' ');
          const versions = async () => (await window.polykit.addons.list()).addons.map((a) => a.id + ' ' + a.version + (a.source ? ' from ' + a.source.slice(0, 2) : '')).sort();
          await sleep(1200);
          out.inSidebar = [...document.querySelectorAll('.sidebar [data-nav="addons"]')].map((b) => b.parentElement.className).join();
          document.querySelector('[data-nav="settings"]').click();
          await until(() => document.getElementById('set-addons-main').textContent.startsWith('3 addons'));
          document.getElementById('btn-set-addons-store').click();
          await until(() => store.querySelector('.pk-store-row'));
          out.back = store.querySelector('.pk-store-leave').textContent;

          // Get, and it is there, in the same page.
          window.stayed = true;
          const card = () => [...store.querySelectorAll('.pk-store-row')].find((c) => c.textContent.includes('Addon gamma'));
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
        `);
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.ok(r, JSON.stringify(smoke.report).slice(0, 2000));
      assert.equal(r.error, undefined, JSON.stringify(r));
      assert.match(r.inSidebar, /^sidebar-footer-actions/, 'the store has its button in the bottom row, not among the pages');
      assert.equal(r.back, 'Settings');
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
      cleanup();
    }
  });

  it('T2-ST-02: a polykit:// link opens an addon’s page, or shows a repository without adding it', async () => {
    const { run, cleanup } = world();
    const opened = (link) => ({ POLYKIT_E2E_OPEN_ARGS: JSON.stringify([link]) });
    try {
      const addon = await run(`
            await until(() => store.querySelector('.pk-store-head h1'));
            out.title = store.querySelector('.pk-store-head h1').textContent;
            out.installed = (await window.polykit.addons.list()).addons.length;
        `, opened('polykit://store/gamma'));
      assert.deepEqual(addon.report.customResult, { title: 'Addon gamma', installed: 0 });
      const repository = await run(`
            const found = await until(() => document.querySelector('.pk-store-link-found'));
            out.found = found.innerText;
            out.repositories = (await window.polykit.addonStore.state()).repositories.length;
        `, opened('polykit://repository?url=https%3A%2F%2Fgithub.com%2Fsomeone%2Fextras'));
      assert.match(repository.report.customResult.found || JSON.stringify(repository.report.customResult), /Extras[\s\S]*Addon delta/);
      assert.equal(repository.report.customResult.repositories, 1, 'only PolyKit’s own until the person adds it');
    } finally {
      cleanup();
    }
  });

  it('T2-ST-04: the Addons button says what waits and opens it, and the ways to course addons and themes always show some', async () => {
    const { run, cleanup, publish } = world(['alpha', 'beta']);
    try {
      publish(OFFICIAL_SOURCE.url, 'Older list', [
        [packAddon('alpha', '1.1.0'), 'Quizzes', []], [packAddon('beta', '1.1.0'), 'Quizzes', []], [packAddon('gamma', '1.0.0'), 'LMS', []],
      ]);
      const smoke = await run(`
          const addons = document.querySelector('.sidebar [data-nav="addons"]');
          const row = addons.parentElement;
          const back = () => store.querySelector('.pk-store-leave')?.textContent || '';
          const page = () => store.querySelector('.pk-store-bar [data-page].is-on, .pk-store-bar [data-page][aria-current]')?.dataset.page;
          const names = () => [...store.querySelectorAll('.pk-store-card h3, .pk-store-row h3')].map((h) => h.textContent.replace('Addon ', '')).join(' ');
          await sleep(1200);
          out.quiet = [addons.title, addons.dataset.storeOpen];
          addons.click();
          await until(() => names());
          out.first = [page(), back(), addons.classList.contains('active')];
          await until(() => addons.querySelector('.is-update'));
          out.waits = [addons.title, addons.getAttribute('aria-label')];
          document.querySelector('[data-nav="dashboard"]').click();
          await sleep(300);
          addons.click();
          await sleep(300);
          out.second = [page(), back()];

          document.querySelector('[data-nav="dashboard"]').click();
          document.querySelector('#view-dashboard [data-store-category="Courses"]').click();
          await until(() => names() === 'gamma');
          out.courses = [store.querySelector('.pk-store-found h1').textContent, back()];
          document.querySelector('[data-nav="settings"]').click();
          document.querySelector('#view-settings [data-store-category="Themes"]').click();
          await until(() => names() === 'alpha beta gamma');
          out.themes = [store.querySelector('.pk-store-found h1').textContent, store.querySelector('.pk-store-instead').textContent, back()];

          const words = () => [...row.querySelectorAll('.nav-label')].filter((l) => l.offsetWidth).map((l) => l.textContent + (l.getBoundingClientRect().right > l.closest('button').getBoundingClientRect().right ? ' cut' : '')).join();
          out.wide = words();
          document.documentElement.style.setProperty('--sidebar-width', '190px');
          await sleep(500);
          out.narrow = words();
        `);
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      const r = smoke.report.customResult;
      assert.equal(r.error, undefined, JSON.stringify(r));
      assert.deepEqual(r.quiet, ['Addon Store', 'discover']);
      assert.deepEqual(r.first, ['discover', '', true], 'from the sidebar there is no page to go back to');
      assert.deepEqual(r.waits, ['2 addon updates', 'Addons, 2 addon updates']);
      assert.deepEqual(r.second, ['updates', '']);
      assert.deepEqual(r.courses, ['Courses', 'Today'], 'also for a list that still says LMS');
      assert.deepEqual(r.themes, ['All addons', 'There is nothing under Themes yet, so this is everything the store has.', 'Settings']);
      assert.deepEqual([r.wide, r.narrow], ['Settings,Addons', '']);
    } finally {
      cleanup();
    }
  });

  it('T2-ST-03: an addon that moves to the official list goes on updating there, signed in and with all it saved', async () => {
    const code = `exports.activate = (api) => {
      api.ipc.handle('save', () => { api.secrets.set('token', 'signed-in'); api.settings.set({ folder: 'mine' }); api.data.writeJson('state.json', { seen: 3 }); });
      api.ipc.handle('saved', () => [api.secrets.get('token'), api.settings.get().folder, api.data.readJson('state.json', {}).seen].join());
    }; exports.deactivate = () => {};`;
    const early = 'https://raw.githubusercontent.com/AL-Sayed1/early/HEAD/addons.json';
    const home = 'https://raw.githubusercontent.com/AL-Sayed1/mover/main/addons.json';
    const mover = (version) => [packAddon('mover', version, { main: true, code }), 'Miscellaneous', []];
    const other = [packAddon('other', '1.0.0'), 'Themes', []];
    const now = `
          const mover = async () => (await window.polykit.addons.list()).addons.filter((a) => a.id === 'mover').map((a) => [a.version, a.status, String(a.source).slice(0, 8)].join(' '))[0];
          const saved = () => window.polykit.addons.invoke('mover', 'saved');`;
    for (const removed of [false, true]) {
      const { run, cleanup, publish, put } = world();
      const index = (address, repositories) => put(address, JSON.stringify({ format: 1, name: 'Early versions', repositories }));
      const go = async (script) => {
        const smoke = await run(now + script);
        assert.equal(smoke.exitCode, 0, smoke.stderr);
        assert.equal(smoke.report.customResult.error, undefined, JSON.stringify(smoke.report.customResult));
        return smoke.report.customResult;
      };
      try {
        // Two lists that only link to the addon's own repository: the address moves from one to the other.
        publish(home, 'Mover', [mover('0.9.0')]);
        publish('https://raw.githubusercontent.com/AL-Sayed1/other/main/addons.json', 'Other', [other]);
        index(early, [home, 'https://raw.githubusercontent.com/AL-Sayed1/other/main/addons.json']);
        const first = await go(`
          const { id } = await window.polykit.addonStore.add('https://github.com/AL-Sayed1/early');
          out.got = (await window.polykit.addonStore.get(id, 'mover')).success;
          await window.polykit.addons.invoke('mover', 'save');
          ${removed ? 'await window.polykit.addonStore.remove(id);' : ''}
          out.now = [await mover(), await saved()];`);
        assert.deepEqual([first.got, first.now[1]], [true, 'signed-in,mine,3']);
        assert.match(first.now[0], removed ? /^0\.9\.0 active removed:/ : /^0\.9\.0 active r-/);

        index(OFFICIAL_SOURCE.url, [home]);
        index(early, ['https://raw.githubusercontent.com/AL-Sayed1/other/main/addons.json']);
        const moved = await go("out.updates = (await window.polykit.addonStore.state('force')).updates.length; out.now = [await mover(), await saved()];");
        assert.deepEqual([moved.updates, moved.now], [0, ['0.9.0 active official', 'signed-in,mine,3']]);

        publish(home, 'Mover', [mover('1.0.0')]);
        const second = await go(`
          const state = await window.polykit.addonStore.state('force');
          out.offered = state.updates.map((u) => [u.id, u.source, u.from, u.version].join(' ')).join();
          out.update = await window.polykit.addonStore.get('official', 'mover');
          out.now = [await mover(), await saved()];`);
        assert.equal(second.offered, 'mover official 0.9.0 1.0.0');
        assert.deepEqual([second.update.success, second.update.live, second.update.asks], [true, true, undefined], 'no question and no restart');
        assert.deepEqual(second.now, ['1.0.0 active official', 'signed-in,mine,3']);

        const third = await go('out.now = [await mover(), await saved()];');
        assert.deepEqual(third.now, ['1.0.0 active official', 'signed-in,mine,3'], 'after a restart');
      } finally {
        cleanup();
      }
    }
  });

  it('T2-ST-05: pictures open large, go on with the arrows and the arrow keys, and close to the one looked at last', async () => {
    const { run, cleanup, publish } = world();
    publish(OFFICIAL_SOURCE.url, 'Test list', [
      [packAddon('alpha', '1.0.0'), 'Themes', [], ['One', 'Two', 'Three']], [packAddon('beta', '1.0.0'), 'Themes', [], ['Alone']],
    ]);
    try {
      const { report } = await run(`
          const said = () => document.querySelector('.pk-store-viewer p')?.innerText.trim().split(/\\s*\\n\\s*/).join(', ') ?? 'closed';
          const key = async (name) => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); await sleep(700); return said(); };
          const press = async (what) => { document.querySelector(what).click(); await sleep(700); return said(); };
          const open = async (name) => {
            document.querySelector('.sidebar [data-nav="addons"]').click();
            await sleep(200);
            [...store.querySelectorAll('.pk-store-row, .pk-store-card')].find((c) => c.textContent.includes(name)).querySelector('button').click();
            await until(() => store.querySelector('h1')?.textContent.includes(name) && store.querySelector('[data-shot]'));
          };
          await sleep(1200);
          document.querySelector('.sidebar [data-nav="addons"]').click();
          await until(() => store.textContent.includes('Addon beta'));
          await open('Addon alpha');
          const next = '.pk-store-viewer .pk-store-step:not(.is-back)';
          out.steps = [await press('[data-shot="1"]'), await press(next), await press(next), await press('.pk-store-viewer .is-back'), await key('ArrowLeft'), await key('ArrowRight'), await press('.pk-store-viewer img')];
          out.drawn = [...document.querySelectorAll('.pk-store-viewer img')].map((i) => i.naturalWidth > 0);
          out.closed = [await key('Escape'), document.activeElement.dataset.shot];
          out.cross = [await press('[data-shot="0"]'), await press('.pk-store-viewer-close')];
          out.beside = [await press('[data-shot="0"]'), await press('.pk-store-viewer-track > div')];
          store.querySelector('.pk-store-back').click();
          await until(() => store.textContent.includes('Addon beta'));
          await open('Addon beta');
          out.alone = [await press('[data-shot="0"]'), document.querySelectorAll('.pk-store-viewer .pk-store-step').length, await key('ArrowRight'), await press('.pk-store-viewer img')];`);
      const smoke = report.customResult;
      assert.equal(smoke.error, undefined, JSON.stringify(smoke));
      assert.deepEqual(smoke.steps, ['Two, 2 of 3', 'Three, 3 of 3', 'One, 1 of 3', 'Three, 3 of 3', 'Two, 2 of 3', 'Three, 3 of 3', 'One, 1 of 3']);
      assert.deepEqual(smoke.drawn, [true, true, true]);
      assert.deepEqual(smoke.closed, ['closed', '0'], 'back at the picture looked at last');
      assert.deepEqual(smoke.cross, ['One, 1 of 3', 'closed']);
      assert.deepEqual(smoke.beside, ['One, 1 of 3', 'closed']);
      assert.deepEqual(smoke.alone, ['Alone', 0, 'Alone', 'closed'], 'one picture has nothing to go on to');
    } finally {
      cleanup();
    }
  });

  it('T2-ST-06: an addon can ask for several others at once: one question, data in place before the first start, one that fails stops nothing', async () => {
    const { run, cleanup, publish, put } = world([], [packAddon('asker', '1.0.0', {
      main: true,
      code: `exports.activate = async (api) => { api.addons.beforeFirstStart(async (id) => { if (id === 'delta') await api.addons.putData(id, { files: { 'from.json': { bytes: Buffer.from('{"a":1}'), was: null } } }); }); }; exports.deactivate = () => {};`,
      page: `PolyKitAddons.register('asker', async (api) => { window.askFor = (list, reason) => api.addons.get(list, { reason }); });`,
    })]);
    try {
      const dataFirst = `exports.activate = async (api) => { api.data.writeJson('seen.json', { had: api.data.readJson('from.json', null) }); api.ipc.handle('seen', () => api.data.readJson('seen.json', null)); }; exports.deactivate = () => {};`;
      publish('https://raw.githubusercontent.com/someone/extras/HEAD/addons.json', 'Extras', [
        [packAddon('delta', '1.0.0', { main: true, code: dataFirst }), 'Games', []],
        [packAddon('broken', '1.0.0'), 'Games', []],
      ]);
      put('https://example.org/files/broken-1.0.0.pkaddon', 'not what the list says');
      const smoke = await run(`
          const sheet = () => document.querySelector('.pk-store-many')?.closest('.sheet');
          const press = async (text) => (await until(() => [...(sheet()?.querySelectorAll('button') || [])].find((b) => b.textContent.trim() === text && !b.disabled))).click();
          const rows = () => [...sheet().querySelectorAll('li')].map((li) => li.querySelector('b').textContent + ': ' + li.querySelector('.pk-store-card-text span').textContent);
          await until(() => window.PolyKitAddons.list().some((a) => a.id === 'asker' && a.status === 'active'));
          const extras = 'https://raw.githubusercontent.com/someone/extras/HEAD/addons.json';
          const list = [{ id: 'alpha', repository: 'official' }, { id: 'gamma', repository: 'official' }, { id: 'broken', repository: extras }, { id: 'delta', repository: extras }, { id: 'mine', name: 'My own', repository: '' }, { id: 'asker', repository: '' }];
          const answer = window.askFor(list, 'They are on your other computer.');
          await until(() => sheet()?.innerText.includes('Get 4 Addons'));
          out.first = sheet().innerText;
          out.installed = (await window.polykit.addons.list()).addons.length;
          sheet().querySelector('[data-many="gamma"]').click();
          await until(() => sheet().innerText.includes('Get 3 Addons'));
          await press('Get 3 Addons');
          await until(() => sheet().innerText.includes('Try Again'));
          out.after = rows();
          out.repositories = (await window.polykit.addonStore.state()).repositories.map((r) => r.where || 'official');
          await press('Done');
          out.answer = await answer;
          out.running = window.PolyKitAddons.list().filter((a) => a.status === 'active').map((a) => a.id).sort();
          out.seen = await window.polykit.addons.invoke('delta', 'seen', []);
          const nothing = window.askFor([{ id: 'gamma', repository: 'official' }]);
          await until(() => sheet()?.innerText.includes('Get 1 Addon'));
          await press('Not Now');
          out.nothing = await nothing;
      `);
      const r = smoke.report?.customResult;
      assert.ok(r && !r.error, JSON.stringify(r || smoke).slice(0, 2000));
      assert.deepEqual(smoke.report.pageErrors, []);
      assert.match(r.first, /They are on your other computer\./);
      assert.match(r.first, /Addon broken and Addon delta come from github\.com\/someone\/extras\. PolyKit adds that repository/);
      assert.match(r.first, /doesn’t check addons that aren’t its own/);
      assert.match(r.first, /My own\s+Not in a store/);
      assert.equal(r.installed, 1);
      assert.deepEqual(r.after.map((row) => row.replace(/: .*addon list.*/, ': wrong file')), ['Addon alpha: Ready', 'Addon gamma: From PolyKit', 'Addon broken: wrong file', 'Addon delta: Ready', 'My own: Not in a store', 'Addon asker: Installed']);
      assert.deepEqual(r.repositories, ['official', 'github.com/someone/extras']);
      assert.deepEqual(r.answer, { alpha: 'ready', gamma: 'left', broken: 'failed', delta: 'ready', mine: 'left', asker: 'have' });
      assert.deepEqual(r.running, ['alpha', 'asker', 'delta']);
      assert.deepEqual(r.seen, { had: { a: 1 } });
      assert.deepEqual(r.nothing, { gamma: 'left' });
    } finally {
      cleanup();
    }
  });
});
