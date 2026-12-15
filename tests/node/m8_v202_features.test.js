const test = require('node:test');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('fs');
const os = require('os');
const path = require('path');

const configStore = require('../../src/services/configStore');
const { createTodoStore } = require('../../src/services/todoStore');
const { MoodleClient } = require('../../src/services/moodleClient');
const { DeadlineNotifier } = require('../../src/services/notifier');
const { createCampusData } = require('../../src/main/campusData');
const { normalizeClassSchedule } = require('../../src/shared/classSchedule');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function makeTempDir(prefix = 'polykit-m8-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('StudyDeckStore v2.0.2: deck priorities, paused exclusion, exam pacing, merge/delete & bulk card actions', () => {
  const tmp = makeTempDir();
  try {
    const cfg = configStore.createConfigStore({ dataDir: tmp, safeStorage: null });
    cfg.saveConfig({ study: { daily_new_limit: 4, daily_review_limit: 100 } });

    const todoStore = createTodoStore({ configStore: cfg });
    const now = new Date('2026-06-01T09:00:00Z');
    const examDueDate = '2026-06-05'; // 4 days ahead

    let store = new StudyDeckStore({
      dataDir: tmp,
      configStore: cfg,
      getExamTasks: () => todoStore.listTodos(),
    });

    const makeCards = (prefix, count, opts = {}) =>
      Array.from({ length: count }, (_, i) => ({
        type: opts.type || 'mcq',
        prompt: `${prefix} Question ${i + 1}`,
        options: ['A', 'B', 'C'],
        correctIndices: [0],
      }));

    const examDeckA = store.createDeck({
      title: 'Networking Exam Deck A',
      courseCode: 'IT7001',
      priority: 'exam',
      tags: ['midterm'],
      cards: makeCards('ExamA', 4),
    });
    const examDeckB = store.createDeck({
      title: 'Security Exam Deck B',
      courseCode: 'IT7001',
      priority: 'exam',
      tags: ['midterm'],
      cards: makeCards('ExamB', 4),
    });
    const studyDeck = store.createDeck({
      title: 'Regular Study Deck',
      courseCode: 'IT6012',
      priority: 'studying',
      cards: makeCards('Reg', 3),
    });
    const maintDeck = store.createDeck({
      title: 'Maintaining Deck',
      courseCode: 'GS5102',
      priority: 'maintaining',
      cards: makeCards('Maint', 3),
    });
    const pausedDeck = store.createDeck({
      title: 'Paused Old Deck',
      courseCode: 'CS4000',
      priority: 'paused',
      cards: makeCards('Paused', 5),
    });

    // Link both ExamA and ExamB to an Exam task -> intelligent balanced multi-deck pacing
    const { todo: examTask } = todoStore.createTodo({
      title: 'IT7001 Final Exam',
      courseCode: 'IT7001',
      dueDate: examDueDate,
      isExam: true,
      linkedDeckIds: [examDeckA.id, examDeckB.id],
    });
    assert.equal(examTask.isExam, true);
    assert.deepEqual(examTask.linkedDeckIds, [examDeckA.id, examDeckB.id]);

    // Paused deck should be excluded from Daily Review scope='all' & hub due/new stats
    const hub = store.getHubStats(now);
    assert.equal(hub.totalDecks, 5);
    assert.equal(hub.totalCards, 19);
    // Paused has 5 new cards -> excluded from global newCount (4 + 4 + 3 + 3 = 14)
    assert.equal(hub.newCount, 14);

    // Multi-deck queue interleaves ExamA and ExamB round-robin and excludes paused & maintaining new cards
    const queue = store.buildStudyQueue({ scope: 'all', mode: 'fsrs', now });
    assert.ok(queue.decksUsed.every((d) => d.priority !== 'paused'));
    assert.equal(queue.examSummary.length, 1);
    assert.equal(queue.examSummary[0].examTitle, 'IT7001 Final Exam');

    // Exam cards take precedence over regular/maintaining new cards and interleave A/B
    const examItemDecks = queue.items.slice(0, 4).map((c) => c.deckId);
    assert.ok(examItemDecks.includes(examDeckA.id));
    assert.ok(examItemDecks.includes(examDeckB.id));
    assert.equal(queue.items.some((c) => c.deckId === maintDeck.id), false);
    assert.equal(queue.items.some((c) => c.deckId === pausedDeck.id), false);

    // Previewing review shows tightened intervals for exam vs normal studying
    const examPreview = store.previewReview(examDeckA.id, examDeckA.cards[0].id, now);
    assert.equal(examPreview.length, 4);
    // Review one card, verify bulkCardAction('reset_fsrs') resets it back to State.New (0), then bulk delete
    store.reviewCard(studyDeck.id, studyDeck.cards[0].id, 3, now);
    let refreshedStudy = store.getDeck(studyDeck.id);
    assert.notEqual(refreshedStudy.cards[0].fsrs.state, 0);

    const resetRes = store.bulkCardAction({
      action: 'reset_fsrs',
      items: [{ deckId: studyDeck.id, cardId: refreshedStudy.cards[0].id }],
    });
    assert.equal(resetRes.updatedCount, 1);
    refreshedStudy = store.getDeck(studyDeck.id);
    assert.equal(refreshedStudy.cards[0].fsrs.state, 0);

    const delCardRes = store.bulkCardAction({
      action: 'delete',
      items: [{ deckId: studyDeck.id, cardId: refreshedStudy.cards[1].id }],
    });
    assert.equal(delCardRes.updatedCount, 1);
    assert.equal(store.getDeck(studyDeck.id).cards.length, 2);

    // Merge duplicate enrichment: second import without image preserves/adds missing backgroundImage & promptImage
    const imgDeck = store.createDeck({
      title: 'Diagram Deck',
      courseCode: 'IT7001',
      cards: [{
        type: 'ddimageortext',
        prompt: 'Architecture Layers Reference Topology Labeling Exercise',
        dragItems: [{ id: 'd1', text: 'Layer 7', group: 1 }],
        dropzones: [{ id: 'z1', x: 10, y: 20, correctItemId: 'd1' }],
      }],
    });
    const mergeImgRes = store.mergeQuizQuestions({
      targetDeckId: imgDeck.id,
      cards: [{
        type: 'ddimageortext',
        prompt: 'Architecture Layers Reference Topology Labeling Exercise',
        backgroundImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        promptImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        dragItems: [{ id: 'd1', text: 'Layer 7', group: 1, image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }],
        dropzones: [{ id: 'z1', x: 10, y: 20, correctItemId: 'd1' }],
      }],
      dedupe: true,
    });
    assert.equal(mergeImgRes.updated, 1);
    assert.ok(mergeImgRes.deck.cards[0].backgroundImage);
    assert.ok(mergeImgRes.deck.cards[0].promptImage);

    // Merge decks + delete decks
    const merged = store.mergeDecks({
      deckIds: [examDeckA.id, examDeckB.id],
      title: 'Merged IT7001 Exam Bank',
      deleteSources: true,
    });
    assert.equal(merged.mergedFromCount, 2);
    assert.equal(merged.deck.priority, 'exam');
    assert.equal(merged.cardCount, 8);
    assert.equal(store.getDeck(examDeckA.id), null);

    const delDeckRes = store.deleteDecks([pausedDeck.id]);
    assert.equal(delDeckRes.deletedCount, 1);
    assert.equal(store.getDeck(pausedDeck.id), null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('todoStore persists isExam & deduplicated linkedDeckIds cleanly', () => {
  const tmp = makeTempDir();
  try {
    const cfg = configStore.createConfigStore({ dataDir: tmp, safeStorage: null });
    const todoStore = createTodoStore({ configStore: cfg });

    const { todo: created } = todoStore.createTodo({
      title: 'Algorithms Midterm',
      courseCode: 'IT6010',
      dueDate: '2026-07-10',
      dueTime: '10:00',
      isExam: true,
      linkedDeckIds: ['deck_a', 'deck_b', 'deck_a', ''],
    });
    assert.equal(created.isExam, true);
    assert.deepEqual(created.linkedDeckIds, ['deck_a', 'deck_b']);

    const { todo: updated } = todoStore.updateTodo(created.id, {
      linkedDeckIds: ['deck_b', 'deck_c'],
      isExam: false,
    });
    assert.equal(updated.isExam, false);
    assert.deepEqual(updated.linkedDeckIds, ['deck_b', 'deck_c']);

    const reloaded = todoStore.listTodos().find((t) => t.id === created.id);
    assert.equal(reloaded.isExam, false);
    assert.deepEqual(reloaded.linkedDeckIds, ['deck_b', 'deck_c']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('configStore + DeadlineNotifier desktopMode defaults & per-category push notifications', async () => {
  const tmp = makeTempDir();
  try {
    const cfgStore = configStore.createConfigStore({ dataDir: tmp, safeStorage: null });
    const def = cfgStore.loadConfig();
    assert.equal(def.autostart, true);
    assert.equal(def.close_to_tray, true);
    assert.deepEqual(def.notifier.thresholds_hours, [48, 24, 6, 2]);
    assert.equal(def.notifier.class_lead_minutes, 15);
    assert.equal(def.notifier.task_lead_hours, 24);
    assert.deepEqual(def.notifier.categories, {
      tasks: true,
      classes: true,
      assignments: false,
      quizzes: false,
    });
    assert.deepEqual(def.notifier.addon_categories, {});

    const partialSaved = cfgStore.saveConfig({
      autostart: false,
      notifier: { categories: { quizzes: true } },
    });
    assert.equal(partialSaved.autostart, false);
    assert.equal(partialSaved.notifier.categories.tasks, true);
    assert.equal(partialSaved.notifier.categories.quizzes, true);
    assert.equal(partialSaved.notifier.categories.assignments, false);

    const restoredAuto = cfgStore.saveConfig({ autostart: true });
    assert.equal(restoredAuto.autostart, true);

    // Test DeadlineNotifier in desktopMode: true
    const todoStore = createTodoStore({ configStore: cfgStore });
    // Fixed now: Monday 2026-06-01 08:50 AM local
    const now = new Date(2026, 5, 1, 8, 50, 0);
    const pad = (n) => String(n).padStart(2, '0');
    const dueIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

    todoStore.createTodo({
      title: 'Revise OSI Model',
      courseCode: 'IT7001',
      dueDate: dueIso,
      dueTime: '09:30', // 40m away
      isExam: true,
    });

    const realNowSec = Math.floor(Date.now() / 1000);
    const client = new MoodleClient({ configStore: cfgStore });
    client.config.token = 'tok';
    client.getAssignments = async () => [
      {
        id: 101,
        course_shortname: 'IT7001',
        name: 'Lab Report',
        duedate: realNowSec + 3600 * 3,
        duedate_formatted: 'Today',
        submission_status: { status: 'new' },
      },
    ];
    client.getQuizzes = async () => [
      {
        id: 202,
        course_shortname: 'IT7001',
        name: 'Unit 4 Quiz',
        timeclose: realNowSec + 3600 * 4,
      },
    ];

    // The class comes from a timetable in the shape every timetable is saved in (src/shared/classSchedule.js).
    const campus = createCampusData({ store: { getUserDataDir: () => tmp } });
    campus.updateSection('schedule', normalizeClassSchedule({
      courses: [{ id: 'c1', subject: 'IT', courseNumber: '7001', title: 'Networks', meetings: [{ days: ['MON', 'WED'], beginTime: '0900', endTime: '1000', room: 'Room 104' }] }],
    }));
    const emitted = [];
    const notifier = new DeadlineNotifier(client, {
      statePath: path.join(tmp, 'notified.json'),
      notifyFn: (title, body) => emitted.push({ title, body }),
      todoStore,
      desktopMode: true,
      getCampusSnapshot: campus.readAlertSnapshot,
    });

    // Local alerts: Exam task + Class in 10m fire once
    const firstLocal = notifier.checkLocalAlerts(true, now);
    const categoriesFired = new Set(firstLocal.map((x) => x.category));
    assert.equal(categoriesFired.has('tasks'), true);
    assert.equal(categoriesFired.has('classes'), true);
    assert.equal(emitted.length, 2);
    assert.ok(emitted.some((e) => e.body === 'IT 7001 at 09:00 · Room 104'), JSON.stringify(emitted));

    // Repeat call deduplicates both
    const repeatLocal = notifier.checkLocalAlerts(true, now);
    assert.equal(repeatLocal.length, 0);

    // checkOnce with default desktop categories has assignments OFF, quizzes ON (from config above)
    const remoteFirst = await notifier.checkOnce(true);
    assert.equal(remoteFirst.some((x) => x.category === 'assignments'), false);
    assert.equal(remoteFirst.some((x) => x.category === 'quizzes'), true);

    // Enable assignments and confirm assignment alert fires
    notifier.updateSettings({ categories: { assignments: true } });
    const remoteSecond = await notifier.checkOnce(true);
    assert.equal(remoteSecond.some((x) => x.category === 'assignments'), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Renderer index.html v2.0.2 DOM contracts (Moodle cleanup, Study controls, Tasks & Settings)', () => {
  const html = readSourceGroup('html');

  // Removed Moodle redundant buttons
  assert.equal(html.includes('id="btn-copy-ics"'), false);
  assert.equal(html.includes('id="btn-open-moodle-web"'), false);

  // Added Moodle collapsible/resizable sidebar + centered bar
  assert.equal(html.includes('id="moodle-courses-resizer"'), true);
  assert.equal(html.includes('id="btn-moodle-courses-collapse"'), true);
  assert.equal(html.includes('id="btn-moodle-courses-expand"'), true);

  // Added Study Hub v2.0.2 controls
  assert.equal(html.includes('id="btn-study-type-dropdown"'), true);
  assert.equal(html.includes('id="study-type-menu"'), true);
  assert.equal(html.includes('id="study-deck-priority-select"'), true);
  assert.equal(html.includes('id="study-exam-pacing-banner"'), true);
  assert.equal(html.includes('id="btn-study-multi-merge"'), true);
  assert.equal(html.includes('id="btn-study-multi-delete"'), true);
  assert.equal(html.includes('id="study-merge-sheet"'), true);
  assert.equal(html.includes('id="study-bank-bulk-bar"'), true);

  // Added Tasks exam controls & Settings autostart/push notifications
  assert.equal(html.includes('id="task-is-exam-input"'), true);
  assert.equal(html.includes('id="task-linked-decks-wrap"'), true);
  assert.equal(html.includes('id="set-autostart-enabled"'), true);
  assert.equal(html.includes('id="settings-notifications-card"'), true);
  assert.equal(html.includes('id="set-notif-cat-tasks"'), true);
  assert.equal(html.includes('id="set-notif-cat-classes"'), true);
  assert.equal(html.includes('id="set-notif-cat-assignments"'), true);
  assert.equal(html.includes('id="set-notif-cat-quizzes"'), true);
});
