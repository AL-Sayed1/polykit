'use strict';

// Many addons in Settings at once, in the real app: twenty that want the same spots, started, switched off and on,
// updated and removed in different orders, some of them broken. What they add stands in the same order every time,
// PolyKit's own parts stay where they are, and a broken one takes nothing else with it.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');
const { buildPackage } = require('../../src/services/addonPackage');

const IDS = Array.from({ length: 20 }, (_, i) => `s${String(i + 1).padStart(2, '0')}`);
// How some of them break, after they put everything in its place unless it says otherwise.
const BROKEN = {
  s04: "throw new Error('broken at the start');",
  s07: "api.settings.onShow(() => { throw new Error('broken when Settings opens'); });",
  s09: 'api.settings.onShow(() => new Promise(() => {}));',
  s12: "api.settings.onShow(async () => { document.querySelector('#nothing').click(); });",
  s15: 'await new Promise(() => {});',
};
/** Names sort the other way round than ids, so the two orders cannot be mixed up. */
const nameOf = (id) => `Page ${String.fromCharCode(97 + 20 - Number(id.slice(1)))} of ${id}`;

function pack(id, version) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-sa-'));
  try {
    fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id, name: nameOf(id), version, polykit: '>=3.0.0', renderer: { scripts: ['app.js'] } }));
    fs.writeFileSync(path.join(dir, 'app.js'), `PolyKitAddons.register('${id}', async (api) => {
      const page = api.settings.addPage();
      ${id === 's11' ? '' : `api.settings.addSection({ section: 'own', title: 'Own card', html: '<p>needle ${id} v${version}<b><i>' });`}
      api.settings.addSection({ after: 'calendar.timetable', title: 'After ${id}', html: '<p>one</p>' });
      api.settings.addSection({ after: 'calendar.timetable', title: 'After ${id} again', html: '<p>two</p>' });
      api.settings.addSection({ before: 'calendar.feeds', title: 'Before ${id}', html: '' });
      api.settings.addSection({ after: 'data.import', title: 'Group ${id}', html: '' });
      api.settings.addSection({ after: 'study.long-gone', title: 'Lost ${id}', html: '' });
      api.settings.addSection({ section: 'study', position: 'start', title: 'Top ${id}', html: '' });
      api.settings.addSection({ title: 'Plain ${id}', html: '' });
      api.settings.addRow({ before: 'data.import', title: 'Row ${id}', html: '<button type="button">Do</button>' });
      api.settings.addRow({ after: 'notifications.alerts', title: 'Lone ${id}', html: '' });
      ${BROKEN[id] || ''}
    });`);
    return buildPackage(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** What Settings shows: per section its parts in order, PolyKit's by their place name, and the list beside it. */
const LOOK = `() => {
  const text = (el, q) => el.querySelector(q)?.textContent.trim() || '';
  const name = (el) => (el.dataset.addon ? (el.matches('.settings-row') ? text(el, '.ix-85') : text(el, '.section-heading span')) : el.dataset.place);
  const parts = {};
  for (const id of ['study', 'calendar', 'addons', 'data', 'notifications']) parts[id] = [...document.querySelectorAll('#set-sec-' + id + ' :is([data-place], .card[data-addon], .settings-row[data-addon])')].map(name);
  return {
    parts,
    list: [...document.querySelectorAll('.pk-set-nav .pk-set-tab')].map((b) => b.textContent),
    group: [...document.querySelectorAll('.pk-set-group .pk-set-tab')].map((b) => b.textContent),
    choices: [...document.querySelectorAll('.pk-set-picker option')].map((o) => o.textContent),
    grouped: [...document.querySelectorAll('.pk-set-picker optgroup option')].length,
  };
}`;

/** The same, worked out from which addons are there. */
function expected(ids) {
  const each = (word) => ids.map((id) => `${word} ${id}`);
  const pages = [...ids, ...(ids.broken || [])].map(nameOf).sort();
  const list = ['Accounts', 'General', 'Appearance', 'Notifications', 'Study', 'Calendar', 'Addons', 'Storage & Data', 'About', ...pages];
  return {
    parts: {
      study: [...each('Top'), 'study.reviews', ...each('Lost')],
      calendar: ['calendar.timetable', ...ids.flatMap((id) => [`After ${id}`, `After ${id} again`]), ...each('Before'), 'calendar.feeds'],
      addons: ['addons.installed', ...each('Plain')],
      data: ['data.offline', 'data.sign-ins', 'data.export', ...each('Row'), 'data.import', 'data.reset', ...each('Group')],
      notifications: ['notifications.alerts', ...each('Lone')],
    },
    list, group: pages, choices: list, grouped: pages.length,
  };
}
const present = (ids) => Object.assign(ids.filter((id) => id !== 's04' && id !== 's15'), { broken: ids.filter((id) => id === 's04' || id === 's15') });

describe('Tier 2: many addons in Settings', () => {
  it('T2-SA-01: twenty addons at the same spots keep their order, and broken ones take nothing with them', async () => {
    const env = createHermeticEnv();
    env.seedConfig({ auto_update: false });
    const staged = path.join(env.dataDir, 'addons', '.staged');
    const stage = (id, version) => {
      fs.mkdirSync(staged, { recursive: true });
      fs.writeFileSync(path.join(staged, `${id}.pkaddon`), pack(id, version));
    };
    const run = async (script) => {
      const smoke = await runElectronSmoke({
        dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, timeoutMs: 100000,
        script: `(async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const until = async (test, turns = 300) => { for (let i = 0; i < turns; i++) { const found = await test(); if (found) return found; await sleep(100); } throw new Error('never: ' + test); };
          const look = ${LOOK};
          const state = (id) => window.PolyKitAddons.list().find((a) => a.id === id)?.status;
          const tab = (text) => [...document.querySelectorAll('.pk-set-tab')].find((b) => b.textContent === text);
          const failed = () => [...document.querySelectorAll('.pk-set-failed')].map((p) => p.closest('[data-addon]').dataset.addon + ': ' + p.textContent).sort();
          const type = (text) => { const s = document.getElementById('settings-search-input'); s.value = text; s.dispatchEvent(new Event('input')); };
          const out = {};
          try { ${script}; return out; } catch (err) { return { error: String(err.stack || err), out }; }
        })()`,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.equal(r?.error, undefined, JSON.stringify(r));
      return r;
    };
    try {
      // Every second one is there from the start; the others come one by one, mixed up, while PolyKit runs.
      const early = IDS.filter((id, i) => i % 2 === 0);
      const late = ['s20', 's06', 's02', 's14', 's04', 's18', 's10', 's12', 's08', 's16'];
      for (const id of early) stage(id, '1.0.0');
      for (const id of late) stage(id, '1.0.0');
      fs.writeFileSync(path.join(env.dataDir, 'addons', '.disabled.json'), JSON.stringify(late));
      const a = await run(`
        await until(() => window.PolyKitAddons.list().filter((a) => a.status !== 'loading').length === ${early.length});
        out.before = look();
        for (const id of ${JSON.stringify(late)}) {
          const res = await window.polykit.addonStore.setEnabled(id, true);
          if (!res.success) throw new Error(id + JSON.stringify(res));
          if (!(await window.PolyKitAddons.loadOne(id))) throw new Error(id + ' did not load');
        }
        out.after = look();
        document.querySelector('[data-nav="settings"]').click();
        await until(() => failed().length === 4);
        out.failed = failed();
        tab(${JSON.stringify(nameOf('s11'))}).click();
        const empty = document.querySelector('.pk-set-section.is-current');
        out.empty = getComputedStyle(empty, '::after').content + empty.innerText;
        type('needle');
        out.found = document.querySelectorAll('.pk-set-section[data-addon]:not(.pk-set-miss)').length;
        document.getElementById('set-sec-addon-s11').insertAdjacentHTML('beforeend', '<div class="card">drawn late needle</div><div class="card" id="late">other</div>');
        await sleep(50);
        out.late = [document.querySelectorAll('.pk-set-section[data-addon]:not(.pk-set-miss)').length, document.getElementById('late').offsetParent === null];
        type('timetable');
        out.foundOwn = Boolean(document.querySelector('#set-timetable-card')?.offsetParent);
        type('');
      `);
      assert.deepEqual(a.before, expected(present(early)));
      assert.deepEqual(a.after, expected(present(IDS)));
      const could = (id, text) => `${id}: ${nameOf(id)} ${text}`;
      assert.deepEqual(a.failed, [
        could('s04', 'could not start, so its settings are not here. Addons can tell you more.'), could('s07', 'could not load these settings.'),
        could('s12', 'could not load these settings.'), could('s15', 'could not start, so its settings are not here. Addons can tell you more.'),
      ]);
      assert.equal(a.empty, `"There is nothing to set here right now."${nameOf('s11')}`);
      assert.equal(a.found, 17, 'search finds what the others put on their pages');
      assert.deepEqual(a.late, [18, true], 'what is drawn during a search is looked through too');
      assert.equal(a.foundOwn, true);

      // The next start: some are gone, some are newer, and one that broke is mended.
      const gone = ['s01', 's04', 's10', 's20'];
      for (const id of ['s13', 's03']) stage(id, '1.1.0');
      const b = await run(`
        await until(() => window.PolyKitAddons.list().filter((a) => a.status !== 'loading').length === 20);
        out.same = look();
        for (const id of ${JSON.stringify(gone)}) if (!(await window.polykit.addonStore.uninstall(id)).success) throw new Error(id);
      `);
      assert.deepEqual(b.same, expected(present(IDS)), 'the same order after a start');
      const c = await run(`
        await until(() => window.PolyKitAddons.list().filter((a) => a.status !== 'loading').length === 16);
        out.less = look();
        document.querySelector('[data-nav="settings"]').click();
        tab(${JSON.stringify(nameOf('s13'))}).click();
        out.newer = document.querySelector('.pk-set-section.is-current').innerText;
        // Whoever looks at a page that goes away is back at the first section, and the rest stays.
        window.PolyKitSettingsLayout.removePage(document.querySelector('.pk-set-section.is-current'));
        out.back = document.querySelector('.pk-set-section.is-current').id;
      `);
      assert.deepEqual(c.less, expected(present(IDS.filter((id) => !gone.includes(id)))));
      assert.match(c.newer, /needle s13 v1\.1\.0/);
      assert.equal(c.back, 'set-sec-accounts');
    } finally {
      env.cleanup();
    }
  });
});
