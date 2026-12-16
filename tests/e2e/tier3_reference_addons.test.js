'use strict';

// The three reference addons (examples/addons) packed, installed together into the real app, and used: the things
// they hook into are PolyKit's own tasks, notes and flashcards.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');
const { buildPackage } = require('../../src/services/addonPackage');

const EXAMPLES = path.join(__dirname, '..', '..', 'examples', 'addons');
const NAMES = ['chart-block', 'csv-deck-import', 'task-sync-folder'];

describe('Tier 3: the reference addons in the real app', () => {
  it('T3-RA-01: a chart draws in a note, a flashcard gains a hint field, and tasks sync with a folder both ways', async () => {
    const env = createHermeticEnv();
    try {
      env.seedConfig({});
      const staged = path.join(env.dataDir, 'addons', '.staged');
      fs.mkdirSync(staged, { recursive: true });
      for (const name of NAMES) fs.writeFileSync(path.join(staged, `${name}.pkaddon`), buildPackage(path.join(EXAMPLES, name)));
      // A task file that is already in the sync folder before PolyKit starts.
      const folder = path.join(env.dataDir, 'addon-data', 'task-sync-folder', 'tasks');
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'seeded.json'), JSON.stringify({ title: 'Seeded in the folder', dueDate: '2030-01-02' }));

      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const until = async (test, ms = 8000) => {
          const end = Date.now() + ms;
          let value = await test();
          while (!value && Date.now() < end) { await sleep(150); value = await test(); }
          return value;
        };
        const out = {};
        await sleep(2500);
        out.installed = (await window.polykit.addons.list()).addons.map((a) => a.id + ':' + a.status + ':' + (a.error || '')).sort();
        const titles = async () => (await window.polykit.tasks.getState()).todos.map((t) => t.title);
        out.seeded = Boolean(await until(async () => (await titles()).includes('Seeded in the folder')));
        await window.polykit.tasks.create({ title: 'Made in PolyKit' });

        const note = (await window.polykit.notebook.createNode({ kind: 'page', title: 'Week', markdown: '\\u0060\\u0060\\u0060chart-block:chart\\nMon: 3\\nTue: 5\\n\\u0060\\u0060\\u0060\\n' }));
        out.noteMade = note.success;
        const pageId = (note.node || note.page || {}).id;
        out.opened = await window.PolyKitAddonSurfaces.open({ kind: 'page', id: pageId });
        const chart = await until(() => document.querySelector('.pk-addon-block .chart-block-svg'));
        out.bars = chart ? chart.querySelectorAll('rect').length : 0;

        const made = await window.polykit.study.createDeck({ title: 'Hints', cards: [{ type: 'flashcard', prompt: 'Q', answerText: 'A' }] });
        const deck = made.deck;
        out.cardOpened = await window.PolyKitAddonSurfaces.open({ kind: 'card', id: deck.id, anchor: deck.cards[0].id });
        const hint = await until(() => document.querySelector('.csv-deck-import-hint'));
        out.hintField = Boolean(hint);
        if (hint) {
          hint.value = 'Think of A';
          document.getElementById('btn-scard-save').click();
        }
        out.savedHint = await until(async () => (await window.polykit.study.getDeck(deck.id)).deck.cards[0].ext?.['csv-deck-import']?.hint);
        out.importers = (await window.polykit.addons.transfers()).importers.map((i) => i.addonId + ':' + i.id);
        await sleep(1500);
        return out;
      })()`;

      const smoke = await runElectronSmoke({
        dataDir: env.dataDir,
        configPath: env.configPath,
        electronUserData: env.electronUserData,
        offscreen: true,
        script,
        timeoutMs: 60000,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      const out = smoke.report.customResult;
      assert.ok(out, JSON.stringify(smoke.report).slice(0, 2000));
      assert.deepEqual(out.installed, NAMES.map((n) => `${n}:active:`));
      assert.equal(out.seeded, true, 'the file in the folder became a task');
      assert.equal(out.noteMade, true);
      assert.equal(out.opened, true);
      assert.equal(out.bars, 2);
      assert.equal(out.cardOpened, true);
      assert.equal(out.hintField, true);
      assert.equal(out.savedHint, 'Think of A');
      assert.deepEqual(out.importers, ['csv-deck-import:csv']);
      const files = fs.readdirSync(folder).map((f) => JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8')).title).sort();
      assert.deepEqual(files, ['Made in PolyKit', 'Seeded in the folder']);
    } finally {
      await env.cleanup();
    }
  });
});
