'use strict';

// Double-clicking PolyKit files: an addon, a deck, a notebook and a shared widget passed on the command line,
// as Explorer, Finder and Linux file managers do, each land where their own Import button would put them.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createMockPortalSuite } = require('./helpers/mockServers');
const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');
const { STUDENT } = require('./fixtures/syntheticData');
const { buildPackage } = require('../../src/services/addonPackage');

async function notebookBundle() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-nb-'));
  const prev = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = dir;
  try {
    const { NotebookStore } = require('../../src/services/notebookStore');
    const { StudyDeckStore } = require('../../src/services/studyDeckStore');
    const polynote = require('../../src/services/notes/polynote');
    const notebookStore = new NotebookStore({ dataDir: dir });
    const studyDeckStore = new StudyDeckStore({ dataDir: dir });
    const book = notebookStore.createNode({ kind: 'notebook', title: 'Shared Algorithms' });
    notebookStore.createNode({ parentId: book.id, title: 'Sorting', markdown: '# Sorting\n\nMerge sort splits the list in half.\n' });
    const { buffer } = await polynote.exportBundle({ notebookStore, studyDeckStore, id: book.id, materialFile: async () => null });
    return buffer;
  } finally {
    if (prev === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('Tier 2: opening PolyKit files from the file manager', () => {
  it('T2-OF-01: an addon asks first, and a deck, a notebook and a widget are imported', async () => {
    const suite = await createMockPortalSuite();
    const env = createHermeticEnv();
    const files = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-open-e2e-'));
    try {
      env.seedConfig({
        moodle: { base_url: suite.urls.moodle, token: STUDENT.moodleToken, user_info: { userid: STUDENT.moodleUserId } },
      });
      const share = require('../../src/shared/widgetShare');
      const put = (name, data) => {
        const file = path.join(files, name);
        fs.writeFileSync(file, data);
        return file;
      };
      const args = [
        put('Hooks Demo.pkaddon', buildPackage(path.join(__dirname, 'fixtures', 'hooks-addon'))),
        put('Week 4.polydeck', JSON.stringify({
          format: 'polydeck', version: 2, title: 'Opened From Files', courseCode: 'CS101', tags: [], description: '',
          cards: [{ type: 'flashcard', prompt: 'What is a stack?', answerText: 'Last in, first out' }],
        })),
        put('Algorithms.polynote', await notebookBundle()),
        put('Countdown.pkwidget', share.buildShareFile('ai', { title: 'Opened countdown', html: '<div>soon</div>', scopes: [] })),
        put('notes.txt', 'not a PolyKit file'),
      ];

      const smoke = await runElectronSmoke({
        dataDir: env.dataDir,
        configPath: env.configPath,
        electronUserData: env.electronUserData,
        rewriteMap: suite.rewriteMap,
        extraEnv: { POLYKIT_E2E_OPEN_ARGS: JSON.stringify(args) },
        timeoutMs: 40000,
        script: `(async () => { try {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const out = {};
          for (let n = 0; n < 80 && !document.querySelector('.pk-sheet-title'); n += 1) await wait(100);
          out.askTitle = document.querySelector('.pk-sheet-title')?.textContent || '';
          out.askText = document.querySelector('.pk-sheet-text')?.textContent || '';
          [...document.querySelectorAll('.pk-sheet-actions button')].find((b) => b.textContent === 'Install')?.click();
          for (let n = 0; n < 80; n += 1) {
            const decks = await window.polykit.study.listDecks();
            const list = decks.decks || decks.data || decks;
            if (Array.isArray(list) && list.some((d) => d.title === 'Opened From Files')) break;
            await wait(100);
          }
          await wait(2500);
          const decks = await window.polykit.study.listDecks();
          out.decks = (decks.decks || decks.data || decks).map((d) => d.title);
          const tree = await window.polykit.notebook.getTree();
          out.tree = JSON.stringify(tree || '');
          const widgets = await window.polykit.dashboard.listWidgets();
          out.widgets = (widgets.widgets || widgets).map((w) => w.title);
          out.staged = (await window.polykit.addons.list?.())?.staged || null;
          out.addonsText = JSON.stringify(await window.polykit.addons.list?.());
          out.left = (await window.polykit.files.pending()).files.length;
          return out;
        } catch (err) { return { error: String(err && err.stack || err) }; } })()`,
      });
      assert.ok(smoke.report, smoke.stderr);
      assert.deepEqual(smoke.report.pageErrors, []);
      const r = smoke.report.customResult;
      assert.equal(r.error, undefined, r.error);
      assert.equal(r.askTitle, 'Install Hooks Demo 1.0.0?');
      assert.match(r.askText, /Only install addons from people you trust/);
      assert.ok(r.decks.includes('Opened From Files'), `deck imported: ${r.decks}`);
      assert.match(r.tree, /Shared Algorithms/);
      assert.ok(r.widgets.includes('Opened countdown'), `widget arrived: ${r.widgets}`);
      assert.match(r.addonsText, /hooks-demo/);
      assert.equal(r.left, 0, 'every file was taken, and the text file was never queued');
    } finally {
      env.cleanup();
      fs.rmSync(files, { recursive: true, force: true });
      await suite.close?.();
    }
  });
});
