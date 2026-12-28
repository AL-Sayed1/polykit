'use strict';

// An addon asks Study Hub cards over its own stage (api.study.queue, api.study.mountQuestion) in the real app: every
// kind of answer is marked, the keyboard stays in the question, and only a rated card is reviewed, once.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createMockPortalSuite } = require('./helpers/mockServers');
const { installFetchRewriter } = require('./helpers/fetchRewriter');
const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');
const { buildPackage } = require('../../src/services/addonPackage');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');

const CARDS = [
  { type: 'flashcard', prompt: 'What makes ATP?', answerText: 'The mitochondria' },
  { type: 'mcq', prompt: 'Which two are plants?', options: ['Moss', 'Yeast', 'Fern', 'E. coli'], correctIndices: [0, 2] },
  { type: 'shortanswer', prompt: 'Plant cell wall material?', answerText: 'Cellulose', acceptedAnswers: ['Cellulose'] },
  { type: 'numerical', prompt: '4.5 km in metres?', numericAnswer: 4500, tolerance: 1 },
  { type: 'ordering', prompt: 'Order the phases', items: ['Prophase', 'Metaphase', 'Anaphase', 'Telophase'], gradingMode: 'relative' },
  { type: 'essay', prompt: 'What does photosynthesis need?', answerText: '- Light\n- Water\n- Carbon dioxide\n- Chlorophyll' },
];

const APP = `PolyKitAddons.register('quiz-demo', (api) => {
  window.__quiz = { api, gameKeys: [] };
  api.views.add({ id: 'quiz-demo', title: 'Quiz Demo', html: '<div class="card">Quiz</div>' });
  window.__quiz.play = () => {
    const stage = api.stage.open({ label: 'Quiz', html: '<div id="quiz-demo-host" class="card" style="width:560px"></div>', onDismiss: () => false });
    stage.element.addEventListener('keydown', (e) => window.__quiz.gameKeys.push(e.key));
    return stage;
  };
});`;

describe('Tier 3: Study Hub cards asked by an addon', () => {
  it('T3-SP-01: the question panel marks every kind of answer, keeps the keyboard and saves one review per rating', async () => {
    const suite = await createMockPortalSuite();
    const restoreFetch = installFetchRewriter(suite.rewriteMap, { blockExternal: true });
    const env = createHermeticEnv();
    const addon = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-quiz-demo-'));
    try {
      const store = new StudyDeckStore({ dataDir: env.dataDir });
      const deck = store.createDeck({ title: 'Sample biology', courseCode: 'BIO101', cards: CARDS });
      const ids = Object.fromEntries(deck.cards.map((c) => [c.type, c.id]));
      fs.writeFileSync(path.join(addon, 'addon.json'), JSON.stringify({ id: 'quiz-demo', name: 'Quiz Demo', version: '1.0.0', polykit: '>=4.3.1', renderer: { scripts: ['app.js'] } }));
      fs.writeFileSync(path.join(addon, 'app.js'), APP);
      const staged = path.join(env.dataDir, 'addons', '.staged');
      fs.mkdirSync(staged, { recursive: true });
      fs.writeFileSync(path.join(staged, 'quiz-demo.pkaddon'), buildPackage(addon));

      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const until = async (what, fn) => { for (let i = 0; i < 60; i += 1) { const v = fn(); if (v) return v; await sleep(50); } throw new Error('never happened: ' + what); };
        await until('the addon', () => window.__quiz);
        const { api, play, gameKeys } = window.__quiz;
        const deckId = ${JSON.stringify(deck.id)};
        const ids = ${JSON.stringify(ids)};
        const out = { answers: {}, rated: {} };

        // Practice is open behind the stage, with a card waiting for Space.
        api.views.show('study');
        (await until('the review button', () => [...document.querySelectorAll('button')].find((b) => /^Start Daily Review/.test(b.textContent.trim()) && b.offsetParent))).click();
        await until('practice', () => document.querySelector('#study-practice-stage #btn-practice-reveal')?.offsetParent);
        const queue = await api.study.queue({ deckIds: [deckId] });
        out.queue = queue.cards.map((c) => c.type + ':' + c.marking);
        const stage = play();
        const host = document.getElementById('quiz-demo-host');
        const key = (k, code = k) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true }));

        let panel;
        async function ask(type) {
          panel?.close();
          panel = await api.study.mountQuestion(host, { deckId, cardId: ids[type],
            onAnswer: (r) => { out.answers[type] = [r.score, r.tag]; },
            onRated: (r) => { (out.rated[type] = out.rated[type] || []).push([r.score, r.tag, r.rating, r.marking]); } });
          panel.focus();
          return panel.element;
        }
        const $ = (sel) => panel.element.querySelector(sel);
        const suggested = () => $('.is-suggested')?.dataset.rating;
        const done = (type) => until(type + ' rated', () => out.rated[type]);

        // Flashcard: Space shows it, a number rates it, and nothing reaches the game or Practice.
        await ask('flashcard');
        out.badge = $('.study-type-badge').textContent;
        // With the focus on the page itself, Practice's own keys have to wait for the stage too.
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
        key(' ', 'Space');
        out.flashShown = !$('#study-fc-answer').classList.contains('hidden');
        out.practiceUntouched = !document.querySelector('#study-practice-rating-bar .study-fsrs-rate-btn');
        key('1');
        key('1');
        await done('flashcard');
        key('3');
        await sleep(200);

        // Multi-answer: one of two right is half.
        await ask('mcq');
        [...panel.element.querySelectorAll('.study-mcq-opt')][0].click();
        $('#btn-study-check-mcq').click();
        out.mcqSuggested = suggested();
        out.partly = $('.study-qp-mark').textContent;
        out.enterRates = document.activeElement === panel.element;
        key('Enter');
        await done('mcq');

        // One letter off: nothing is rated until the person says whether it was a typo.
        await ask('shortanswer');
        out.fieldFocused = document.activeElement === $('#study-short-input');
        $('#study-short-input').value = 'celulose';
        key('Enter');
        key('3');
        await sleep(100);
        out.askedTypo = $('.study-qp-mark').textContent.includes('Cellulose') && !out.answers.shortanswer && !out.rated.shortanswer;
        $('[data-typo="yes"]').click();
        out.typoSuggested = suggested();
        key('3');
        await done('shortanswer');

        await ask('numerical');
        $('#study-num-input').value = '4.5';
        $('#study-num-input').focus();
        key('Enter');
        key('1');
        await done('numerical');

        // Relative order: Show Correct Order without an answer is a skip.
        await ask('ordering');
        $('#btn-practice-reveal').click();
        key('1');
        await done('ordering');

        // Essay: a model answer written as a list becomes a checklist.
        await ask('essay');
        $('#study-essay-draft').value = 'Light and water';
        $('#btn-practice-reveal').click();
        const ticks = [...panel.element.querySelectorAll('.study-qp-points input')];
        out.points = ticks.length;
        ticks[0].click(); ticks[1].click(); ticks[3].click();
        out.essaySuggested = suggested();
        panel.element.focus();
        key('2');
        await done('essay');

        // Closing without a rating reviews nothing; Escape still reaches the stage's owner.
        await ask('flashcard');
        key(' ', 'Space');
        key('Escape');
        await sleep(100);
        out.stageStillOpen = stage.isOpen();
        panel.close();
        out.gameKeys = gameKeys;
        out.missing = await api.study.mountQuestion(host, { deckId, cardId: 'nope' }).then(() => '', (err) => err.message);
        stage.close();
        await sleep(900);
        out.practiceKeyAfter = Boolean(document.querySelector('#study-practice-stage'));
        out.left = (await api.study.queue({ deckIds: [deckId] })).cards.length;
        const status = document.getElementById('study-daily-limits-pill');
        out.limits = status ? status.textContent : '';
        return out;
      })()`;

      const smoke = await runElectronSmoke({ dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, rewriteMap: suite.rewriteMap, offscreen: true, script, timeoutMs: 60000 });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      const out = smoke.report.customResult;
      assert.ok(out?.rated, JSON.stringify(smoke.report).slice(0, 3000));

      assert.deepEqual(out.queue, ['flashcard:self', 'mcq:auto', 'shortanswer:auto', 'numerical:auto', 'ordering:auto', 'essay:self']);
      assert.equal(out.flashShown, true);
      assert.equal(out.practiceUntouched, true, 'Space in the panel does not answer the card behind the stage');
      assert.deepEqual(out.rated.flashcard, [[0, 'missed', 1, 'self']], 'rated once, however often a key is pressed');
      assert.deepEqual(out.answers.flashcard, [null, '']);
      assert.deepEqual(out.answers.mcq, [0.5, 'partly']);
      assert.equal(out.partly, 'Partly right: 1 of 2.');
      assert.equal(out.mcqSuggested, '1', 'a partly right answer still suggests Again');
      assert.deepEqual(out.rated.mcq, [[0.5, 'partly', 1, 'auto']]);
      assert.equal(out.fieldFocused, true);
      assert.equal(out.askedTypo, true);
      assert.equal(out.typoSuggested, '3');
      assert.deepEqual(out.rated.shortanswer, [[1, 'typo', 3, 'auto']]);
      assert.deepEqual(out.answers.numerical, [0, 'scale']);
      assert.deepEqual(out.answers.ordering, [0, 'skipped']);
      assert.equal(out.points, 4);
      assert.equal(out.essaySuggested, '1');
      assert.deepEqual(out.rated.essay, [[0.75, 'partly', 2, 'self']]);
      assert.equal(out.stageStillOpen, true);
      assert.deepEqual(out.gameKeys, ['Escape'], 'the question keeps plain keys; Escape goes on');
      assert.match(out.missing, /there is no card "nope"/);

      const saved = new StudyDeckStore({ dataDir: env.dataDir }).getDeck(deck.id);
      assert.deepEqual(saved.cards.map((c) => c.stats?.reviews || 0), [1, 1, 1, 1, 1, 1], 'one review for each rated card');
      assert.deepEqual([...(smoke.report.pageErrors || [])], []);
    } finally {
      restoreFetch();
      env.cleanup();
      fs.rmSync(addon, { recursive: true, force: true });
      await suite.close();
    }
  });
});
