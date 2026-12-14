const test = require('node:test');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const configStore = require('../../src/services/configStore');
const { StudyDeckStore, Rating, State } = require('../../src/services/studyDeckStore');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function makeTempDir(prefix = 'polykit-study-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('configStore persists study & FSRS config across unrelated partial saves', () => {
  const tmp = makeTempDir();
  try {
    const store = configStore.createConfigStore({ dataDir: tmp, safeStorage: null });
    const customWeights = [
      0.4, 0.6, 2.4, 5.8, 4.93, 0.94, 0.86, 0.01, 1.49, 0.14, 0.94,
      2.18, 0.05, 0.34, 1.26, 0.29, 2.61, 0.5, 0.6, 0.7, 0.8,
    ];

    const defaults = store.loadConfig();
    assert.equal(defaults.study.default_mode, 'practice');
    assert.equal(defaults.study.default_queue, 'due');

    const savedStudy = store.saveConfig({
      study: {
        fsrs: {
          request_retention: 0.94,
          maximum_interval: 180,
          enable_fuzz: false,
          enable_short_term: true,
          w: customWeights,
        },
        daily_new_limit: 35,
        daily_review_limit: 350,
        default_scope: 'decks',
        default_course: 'it7001',
        default_deck_ids: ['deck_a', 'deck_b', 'deck_a'],
        default_mode: 'exam',
        default_queue: 'all',
        quiz_import_mode: 'existing',
        quiz_import_dedupe: false,
      },
    });

    assert.equal(savedStudy.study.fsrs.request_retention, 0.94);
    assert.equal(savedStudy.study.fsrs.maximum_interval, 180);
    assert.equal(savedStudy.study.fsrs.enable_fuzz, false);
    assert.equal(savedStudy.study.fsrs.w.length, 21);
    assert.equal(savedStudy.study.daily_new_limit, 35);
    assert.equal(savedStudy.study.daily_review_limit, 350);
    assert.equal(savedStudy.study.default_scope, 'decks');
    assert.equal(savedStudy.study.default_course, 'IT7001');
    assert.deepEqual(savedStudy.study.default_deck_ids, ['deck_a', 'deck_b']);
    assert.equal(savedStudy.study.default_mode, 'exam');
    assert.equal(savedStudy.study.default_queue, 'all');
    assert.equal(savedStudy.study.quiz_import_mode, 'existing');
    assert.equal(savedStudy.study.quiz_import_dedupe, false);

    // Subsequent unrelated saveConfig({ theme }) must NOT clobber study settings
    const afterTheme = store.saveConfig({ theme: 'light' });
    assert.equal(afterTheme.theme, 'light');
    assert.equal(afterTheme.study.fsrs.request_retention, 0.94);
    assert.equal(afterTheme.study.fsrs.w.length, 21);
    assert.equal(afterTheme.study.default_course, 'IT7001');
    assert.equal(afterTheme.study.default_mode, 'exam');
    assert.equal(afterTheme.study.default_queue, 'all');
    assert.deepEqual(afterTheme.study.default_deck_ids, ['deck_a', 'deck_b']);
    assert.equal(afterTheme.study.quiz_import_dedupe, false);

    // Invalid weight length is rejected cleanly to []
    const afterBadWeights = store.saveConfig({ study: { fsrs: { w: [1, 2, 3] } } });
    assert.deepEqual(afterBadWeights.study.fsrs.w, []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('StudyDeckStore FSRS scheduling, review logs, daily limits, and resetCardFsrs', () => {
  const tmp = makeTempDir();
  try {
    const cfgStore = configStore.createConfigStore({ dataDir: tmp, safeStorage: null });
    cfgStore.saveConfig({
      study: {
        fsrs: { request_retention: 0.92, enable_fuzz: false, enable_short_term: true },
        daily_new_limit: 1,
        daily_review_limit: 5,
      },
    });
    const deckStore = new StudyDeckStore({ dataDir: tmp, configStore: cfgStore });
    const deck = deckStore.createDeck({
      title: 'IT7001 Core Concepts',
      courseCode: 'IT7001',
      tags: ['midterm', 'week1'],
      cards: [
        { type: 'flashcard', prompt: 'What is normalization?', answerText: 'Organizing tables to reduce redundancy' },
        { type: 'mcq', prompt: 'Which normal form removes transitive deps?', options: ['1NF', '2NF', '3NF'], correctIndices: [2] },
      ],
    });

    const t0 = new Date('2026-12-06T09:00:00Z');
    const q1 = deckStore.buildStudyQueue({ scope: 'all', mode: 'fsrs', now: t0 });
    // Daily new limit is 1 -> only 1 new card in queue even though 2 exist
    assert.equal(q1.totalMatching, 2);
    assert.equal(q1.items.length, 1);
    assert.equal(q1.items[0].preview.length, 4);

    const preview = deckStore.previewReview(deck.id, deck.cards[0].id, t0);
    assert.deepEqual(
      preview.map((p) => p.label),
      ['Again', 'Hard', 'Good', 'Easy']
    );

    const revRes = deckStore.reviewCard(deck.id, deck.cards[0].id, Rating.Easy, t0);
    assert.ok(revRes.card.fsrs.state !== State.New);
    assert.equal(revRes.todayCounts.reviewedToday, 1);
    assert.equal(revRes.todayCounts.newToday, 1);
    assert.equal(revRes.todayCounts.streakDays, 1);
    // Seven days, oldest first, ending today.
    assert.deepEqual(revRes.todayCounts.lastDays.map((d) => d.count), [0, 0, 0, 0, 0, 0, 1]);

    // After reviewing 1 new card, remainingNew is 0 -> no more new cards today
    const q2 = deckStore.buildStudyQueue({ scope: 'all', mode: 'fsrs', now: new Date('2026-12-06T09:05:00Z') });
    assert.equal(q2.limits.remainingNew, 0);
    assert.equal(q2.items.length, 0);

    // Practice Ahead (includeUpcoming: true) still attaches 4-grade previews
    const qAhead = deckStore.buildStudyQueue({
      scope: 'all',
      mode: 'fsrs',
      includeUpcoming: true,
      now: new Date('2026-12-06T09:05:00Z'),
    });
    assert.equal(qAhead.items.length, 2);
    assert.equal(qAhead.items[0].preview.length, 4);

    // Reset card FSRS back to New
    const resetCard = deckStore.resetCardFsrs(deck.id, deck.cards[0].id);
    assert.equal(resetCard.fsrs.state, State.New);
    assert.equal(resetCard.fsrs.reps, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('StudyDeckStore resolves all, course, tag, decks, single/deck scopes and cardTypes cleanly', () => {
  const tmp = makeTempDir();
  try {
    const cfgStore = configStore.createConfigStore({ dataDir: tmp, safeStorage: null });
    const deckStore = new StudyDeckStore({ dataDir: tmp, configStore: cfgStore });

    const d1 = deckStore.createDeck({
      title: 'IT7001 Week 1',
      courseCode: 'IT7001',
      tags: ['midterm'],
      cards: [{ type: 'flashcard', prompt: 'Q1', answerText: 'A1' }],
    });
    const d2 = deckStore.createDeck({
      title: 'IT7001 Week 2',
      courseCode: 'IT7001',
      tags: ['final'],
      cards: [{ type: 'mcq', prompt: 'Q2', options: ['A', 'B'], correctIndices: [0] }],
    });
    const d3 = deckStore.createDeck({
      title: 'IT6011 Networking',
      courseCode: 'IT6011',
      tags: ['midterm'],
      cards: [{ type: 'truefalse', prompt: 'Q3', options: ['True', 'False'], correctIndices: [0], answerText: 'True' }],
    });

    assert.equal(deckStore.buildStudyQueue({ scope: 'all', mode: 'practice' }).items.length, 3);
    assert.equal(deckStore.buildStudyQueue({ scope: 'course', courseCode: 'IT7001', mode: 'practice' }).items.length, 2);
    assert.equal(deckStore.buildStudyQueue({ scope: 'tag', tag: 'midterm', mode: 'practice' }).items.length, 2);
    assert.equal(deckStore.buildStudyQueue({ scope: 'decks', deckIds: [d2.id, d3.id], mode: 'practice' }).items.length, 2);
    assert.equal(deckStore.buildStudyQueue({ scope: 'deck', deckIds: [d1.id], mode: 'practice' }).items.length, 1);
    assert.equal(deckStore.buildStudyQueue({ scope: 'single', deckIds: [d2.id], mode: 'practice' }).items.length, 1);

    // Both array and string cardTypes work
    assert.equal(deckStore.buildStudyQueue({ scope: 'all', mode: 'practice', cardTypes: ['mcq'] }).items.length, 1);
    assert.equal(deckStore.buildStudyQueue({ scope: 'all', mode: 'practice', cardTypes: 'truefalse' }).items.length, 1);
    assert.equal(deckStore.buildStudyQueue({ scope: 'all', mode: 'practice', cardTypes: 'all' }).items.length, 3);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('StudyDeckStore mergeQuizQuestions targets existing decks, deduplicates, enriches ungraded cards, and updates meta', () => {
  const tmp = makeTempDir();
  try {
    const cfgStore = configStore.createConfigStore({ dataDir: tmp, safeStorage: null });
    const deckStore = new StudyDeckStore({ dataDir: tmp, configStore: cfgStore });

    const existing = deckStore.createDeck({
      title: 'IT7001 Master Bank',
      courseCode: 'IT7001',
      tags: ['quiz-bank'],
      cards: [
        {
          type: 'mcq',
          prompt: 'What does ACID stand for in databases?',
          options: ['Atomicity, Consistency, Isolation, Durability', 'Other'],
          correctIndices: [],
          answerText: '',
        },
      ],
    });

    const mergeRes = deckStore.mergeQuizQuestions({
      targetDeckId: existing.id,
      courseCode: 'IT7001',
      dedupe: true,
      cards: [
        {
          type: 'mcq',
          prompt: 'Question 1: What does ACID stand for in databases?',
          options: ['Atomicity, Consistency, Isolation, Durability', 'Other'],
          correctIndices: [0],
          answerText: 'Atomicity, Consistency, Isolation, Durability',
          explanation: 'Standard transaction properties.',
          source: { kind: 'moodle_quiz', quizId: 10, quizName: 'Quiz 1', attemptNumber: 2 },
        },
        {
          type: 'shortanswer',
          prompt: 'Name the SQL command to retrieve rows.',
          answerText: 'SELECT',
          source: { kind: 'moodle_quiz', quizId: 10, quizName: 'Quiz 1', attemptNumber: 2 },
        },
      ],
    });

    assert.equal(mergeRes.deck.id, existing.id);
    assert.equal(mergeRes.added, 1);
    assert.equal(mergeRes.updated, 1);
    assert.equal(mergeRes.total, 2);

    const updatedDeck = deckStore.editDeck(existing.id, {
      action: 'update_meta',
      title: 'IT7001 Master Bank Updated',
      courseCode: 'IT7001',
      tags: ['quiz-bank', 'exam-prep'],
      description: 'Merged Moodle quiz attempts',
    });
    assert.equal(updatedDeck.title, 'IT7001 Master Bank Updated');
    assert.deepEqual(updatedDeck.tags, ['quiz-bank', 'exam-prep']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('All redesigned Study Hub, Quiz Picker, and Friendly Settings DOM IDs exist in index.html', () => {
  const html = readSourceGroup('html');
  const appJs = readSourceGroup('renderer');
  const requiredIds = [
    'view-study',
    'btn-study-daily-review',
    'study-global-new-pill',
    'study-global-learn-pill',
    'study-global-due-pill',
    'study-today-meta',
    'btn-study-select-toggle',
    'study-deck-search',
    'study-course-filter',
    'study-tag-filter',
    'btn-study-select-visible',
    'btn-study-scope-filtered',
    'study-multi-bar',
    'btn-study-multi-go',
    'btn-study-multi-clear',
    'study-active-decks-chips',
    'btn-study-mode-practice',
    'btn-study-mode-exam',
    'btn-study-mode-bank',
    'study-queue-segmented',
    'btn-study-queue-due',
    'btn-study-queue-all',
    'study-practice-pane',
    'study-practice-stage',
    'study-practice-rating-bar',
    'study-practice-key-hints',
    'study-practice-nav-row',
    'study-exam-sync-schedule',
    'scard-target-deck-wrap',
    'scard-target-deck',
    'quiz-bank-picker-sheet',
    'qbank-dest-mode',
    'qbank-target-deck-wrap',
    'qbank-target-deck',
    'qbank-new-title-wrap',
    'qbank-deck-title',
    'btn-qbank-select-all',
    'btn-qbank-clear-all',
    'settings-study-card',
    'set-fsrs-retention',
    'set-fsrs-max-interval',
    'set-study-new-limit',
    'set-study-rev-limit',
    'set-study-default-scope',
    'set-study-default-course',
    'set-study-default-decks-wrap',
    'set-study-default-decks-list',
    'set-study-default-mode',
    'set-study-default-queue',
    'set-study-quiz-target',
    'set-fsrs-weights',
    'set-fsrs-weights-hint',
    'set-fsrs-fuzz',
    'set-fsrs-shortterm',
    'set-study-quiz-dedupe',
    'btn-set-fsrs-reset',
    'btn-set-study-save',
  ];

  for (const id of requiredIds) {
    assert.ok(html.includes(`id="${id}"`), `Expected id="${id}" in src/renderer/index.html`);
  }
  assert.equal(/FSRS Practice/i.test(html), false, 'User-facing HTML must not contain "FSRS Practice" branding');
  assert.equal(/study-deck-multi-chk/.test(appJs), false, 'Old external deck checkboxes must be removed');
  assert.ok((html.match(/class="info-tip"/g) || []).length >= 10, 'Settings Study controls should expose (?) .info-tip tooltips');

  // Guard against unclosed container tags hiding sibling views (#view-moodle inside #workspace-scroll)
  const cheerio = require('cheerio');
  assert.equal((html.match(/<main\b/gi) || []).length, 1);
  assert.equal((html.match(/<\/main>/gi) || []).length, 1);
  assert.equal((html.match(/<section\b/gi) || []).length, (html.match(/<\/section>/gi) || []).length);
  assert.equal((html.match(/<div\b/gi) || []).length, (html.match(/<\/div>/gi) || []).length);
  const $doc = cheerio.load(html);
  assert.equal($doc('#workspace-scroll #view-moodle').length, 0, '#view-moodle must NOT nest inside #workspace-scroll');
  assert.equal($doc('.main-column > #workspace-scroll').length, 1, '#workspace-scroll must be a direct child of .main-column');
  assert.equal($doc('.main-column > #view-moodle').length, 1, '#view-moodle must be a direct child of .main-column');
});
