'use strict';

// An addon changes the Today page, a sticky note, the typed timetable and study progress while PolyKit is open:
// the window shows it at once, and nothing the person is in the middle of is lost.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createMockPortalSuite } = require('./helpers/mockServers');
const { installFetchRewriter } = require('./helpers/fetchRewriter');
const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');
const { buildPackage } = require('../../src/services/addonPackage');
const bento = require('../../src/shared/bentoGrid');

describe('Tier 3: an addon brings in changes from elsewhere', () => {
  it('T3-TC-01: Today, sticky notes and the timetable follow an addon without a restart', async () => {
    const suite = await createMockPortalSuite();
    const restoreFetch = installFetchRewriter(suite.rewriteMap, { blockExternal: true });
    const env = createHermeticEnv();
    try {
      const source = path.join(env.dataDir, 'two-copies-src');
      fs.mkdirSync(source, { recursive: true });
      fs.writeFileSync(path.join(source, 'addon.json'), JSON.stringify({ id: 'two-copies', name: 'Two Copies', version: '1.0.0', description: 'Test addon.', polykit: '>=4.3.0', renderer: { scripts: ['app.js'] } }));
      fs.writeFileSync(path.join(source, 'app.js'), 'window.PolyKitAddons.register("two-copies", (api) => { window.__copy = api; });');
      const staged = path.join(env.dataDir, 'addons', '.staged');
      fs.mkdirSync(staged, { recursive: true });
      fs.writeFileSync(path.join(staged, 'two-copies.pkaddon'), buildPackage(source));
      const layout = bento.defaultLayout();
      layout.breakpoints.lg.push({ i: 'sticky-note-1', widget: 'sticky-note', x: 0, y: 200, w: 3, h: 4 });
      fs.mkdirSync(path.join(env.dataDir, 'dashboard', 'notes'), { recursive: true });
      fs.writeFileSync(path.join(env.dataDir, 'dashboard', 'layout.json'), JSON.stringify(layout));
      fs.writeFileSync(path.join(env.dataDir, 'dashboard', 'notes', 'sticky-note-1.md'), 'First');

      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const until = async (fn) => { for (let i = 0; i < 60; i++) { if (fn()) return true; await sleep(50); } return false; };
        await until(() => window.__copy);
        await sleep(1500);
        const api = window.__copy;
        const out = {};
        const notes = () => [...document.querySelectorAll('.pk-note')];
        const view = () => notes()[0]?.querySelector('.pk-note-view')?.textContent;
        out.first = await until(() => view() === 'First');

        // A note changed elsewhere shows at once; one being typed in is left alone.
        const write = async (text) => api.today.writeNote('sticky-note-1', text, { expectedRevision: (await api.today.readNote('sticky-note-1')).revision });
        await write('From elsewhere');
        out.noteFollows = await until(() => view() === 'From elsewhere');
        notes()[0].querySelector('.pk-note-view').click();
        const input = notes()[0].querySelector('.pk-note-input');
        input.value = 'Typing this';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await write('Changed meanwhile');
        await sleep(400);
        out.typingKept = input.value;
        input.blur();

        // A layout from elsewhere is shown. While Today is being arranged, the arrangement on screen stays and is saved.
        const today = await api.today.read();
        const added = structuredClone(today.layout);
        added.breakpoints.lg.push({ i: 'sticky-note-2', widget: 'sticky-note', x: 4, y: 200, w: 3, h: 4 });
        await api.today.write(added, { expectedRevision: today.revision });
        out.cardAppears = await until(() => notes().length === 2);
        document.getElementById('btn-bento-edit').click();
        await sleep(400);
        const now = await api.today.read();
        const less = structuredClone(now.layout);
        less.breakpoints.lg = less.breakpoints.lg.filter((item) => item.i !== 'sticky-note-2');
        await api.today.write(less, { expectedRevision: now.revision });
        await sleep(600);
        out.whileArranging = notes().length;
        document.getElementById('btn-bento-edit').click();
        await sleep(300);

        // The typed timetable.
        await api.timetable.write({ courses: [{ id: 'c1', subject: 'IT', courseNumber: '7001', title: 'Databases', meetings: [{ days: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'], beginTime: '2358', endTime: '2359', room: '5.101' }] }] }, { expectedRevision: null });
        out.timetable = await until(() => document.getElementById('view-dashboard').textContent.includes('5.101') || document.getElementById('view-dashboard').textContent.includes('Databases'));

        // A class open in the editor is still that class after another timetable arrives, and nothing else is written over.
        const course = (id, title) => ({ id, subject: 'IT', courseNumber: id, title, meetings: [{ days: ['MON'], beginTime: '0900', endTime: '1000', room: '1' }] });
        const bring = async (courses) => api.timetable.write({ courses }, { expectedRevision: (await api.timetable.read()).revision });
        document.getElementById('btn-dash-edit-timetable').click();
        const rows = () => [...document.querySelectorAll('.pk-tt-row .pk-tt-name')].map((n) => n.textContent);
        await until(() => rows().length === 1);
        document.querySelector('.pk-tt-row button').click();
        const title = document.querySelector('[data-tt="title"]');
        title.value = 'Databases 2';
        title.dispatchEvent(new Event('input', { bubbles: true }));
        await bring([course('n1', 'Networks'), course('c1', 'Databases')]);
        out.listFollows = await until(() => rows().join() === 'Networks,Databases');
        document.querySelector('[data-tt="save"]').click();
        await until(() => rows().includes('Databases 2'));
        out.rightClassSaved = (await api.timetable.read()).schedule.courses.map((c) => c.title).join();
        return out;
      })()`;
      const smoke = await runElectronSmoke({ dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, rewriteMap: suite.rewriteMap, offscreen: true, script, timeoutMs: 60000 });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      assert.deepEqual(smoke.report.customResult, {
        first: true, noteFollows: true, typingKept: 'Typing this', cardAppears: true, whileArranging: 2, timetable: true, listFollows: true, rightClassSaved: 'Networks,Databases 2',
      }, JSON.stringify(smoke.report).slice(0, 2000));
    } finally {
      restoreFetch();
      env.cleanup?.();
      await suite.close?.();
    }
  });
});
