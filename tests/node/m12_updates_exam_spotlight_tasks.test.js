const test = require('node:test');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const configStore = require('../../src/services/configStore');
const { StudyDeckStore, MAX_EXAM_HISTORY_PER_DECK } = require('../../src/services/studyDeckStore');
const studyWidgets = require('../../src/renderer/studyQuestionWidgets');
const spotlightParser = require('../../src/renderer/spotlightParser');
const { createElectronMockHarness } = require('../e2e/helpers/electronRunner');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function makeTempDir(prefix = 'polykit-m12-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Settings defaults: autostart & close_to_tray enabled by default and macOS background keep-alive supported', async () => {
  const tmp = makeTempDir('polykit-m12-cfg-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;
  const harness = createElectronMockHarness({ dataDir: tmp, platform: 'darwin' });

  try {
    const store = configStore.createConfigStore({ dataDir: tmp });
    const def = store.loadConfig();
    assert.equal(def.autostart, true);
    assert.equal(def.close_to_tray, true);

    const savedFalse = store.saveConfig({ autostart: false, close_to_tray: false });
    assert.equal(savedFalse.autostart, false);
    assert.equal(savedFalse.close_to_tray, false);

    // Reset back to defaults and test Electron main (Windows-only close-to-tray)
    store.saveConfig({ autostart: true, close_to_tray: true });
    const mainMod = harness.loadMain();
    assert.equal(mainMod.shouldMinimizeToTrayOnClose({ close_to_tray: true }, 'darwin'), true);
    assert.equal(mainMod.shouldMinimizeToTrayOnClose({ close_to_tray: true }, 'win32'), true);
    assert.equal(mainMod.shouldMinimizeToTrayOnClose({ close_to_tray: false }, 'win32'), false);

    const safe = await harness.invokeIpc('settings:get');
    assert.equal(safe.autostart, true);
    assert.equal(safe.close_to_tray, true);
  } finally {
    harness.restore();
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Calculated formula questions preserve frozen numbers across exam attempt, grading, and review', () => {
  const card = {
    id: 'calc_q_1',
    type: 'calculated',
    prompt: 'Calculate area for width {w} and height {h}.',
    formula: '{w} * {h}',
    tolerance: 0.01,
    unit: 'cm2',
    variables: [
      { name: 'w', min: 2, max: 50, decimals: 0 },
      { name: 'h', min: 2, max: 50, decimals: 0 },
    ],
  };

  const inst = studyWidgets.instantiateCalculated(card, true);
  const frozenSnap = {
    vars: { ...inst.vars },
    renderedPrompt: inst.renderedPrompt,
    expected: inst.expected,
    tolerance: inst.tolerance,
    unit: inst.unit,
    formula: inst.formula,
  };
  const calcMap = new Map([[card.id, frozenSnap]]);
  const answers = new Map([[card.id, String(frozenSnap.expected)]]);
  const selfGrades = new Map();

  // Simulate card object getting refreshed/replaced without _calcInstance before grading
  const freshCardCopy = { ...card };
  delete freshCardCopy._calcInstance;

  const gradeRes = studyWidgets.gradeExamType(freshCardCopy, answers, selfGrades, calcMap);
  assert.equal(gradeRes.kind, 'correct');
  assert.deepEqual(gradeRes.calcInstance.vars, frozenSnap.vars);
  assert.equal(gradeRes.calcInstance.expected, frozenSnap.expected);

  // Prompt rendering uses exact frozen numbers, never raw {w}/{h} or new random numbers
  const html = studyWidgets.renderCardPromptHtml(freshCardCopy, { calcVars: frozenSnap.vars });
  assert.equal(html.includes('{w}'), false);
  assert.equal(html.includes('{h}'), false);
  assert.equal(html.includes(String(frozenSnap.vars.w)), true);
  assert.equal(html.includes(String(frozenSnap.vars.h)), true);

  // Also check bare identifier formulas & case-insensitive lookup
  assert.equal(studyWidgets.evaluateFormula('W * h + 1', { w: 4, h: 5 }), 21);
});

test('StudyDeckStore persists up to 3 recent exam attempts per deck, supports self-grade updates, and omits from exportDeck', async () => {
  const tmp = makeTempDir('polykit-m12-study-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;
  const harness = createElectronMockHarness({ dataDir: tmp, platform: 'win32' });

  try {
    const store = new StudyDeckStore({ dataDir: tmp });
    const deck = store.createDeck({
      title: 'IT7001 Midterms',
      courseCode: 'IT7001',
      cards: [
        { type: 'mcq', prompt: 'Q1?', options: ['A', 'B'], correctIndices: [0] },
        { type: 'flashcard', prompt: 'Explain CAP', answerText: 'Consistency, Availability, Partition tolerance' },
      ],
    });

    assert.equal(MAX_EXAM_HISTORY_PER_DECK, 3);
    for (let i = 1; i <= 4; i++) {
      store.saveExamAttempt(deck.id, {
        id: `att_${i}`,
        submittedAt: `2026-12-0${i}T10:00:00.000Z`,
        elapsedSec: 60 * i,
        flaggedIds: ['card_x'],
        items: [
          {
            cardId: deck.cards[0].id,
            origIdx: 0,
            cardSnapshot: deck.cards[0],
            userAns: [i % 2 === 0 ? 0 : 1],
            kind: i % 2 === 0 ? 'correct' : 'wrong',
          },
          {
            cardId: deck.cards[1].id,
            origIdx: 1,
            cardSnapshot: deck.cards[1],
            userAns: 'My notes',
            selfGrade: null,
            kind: 'self',
          },
        ],
      });
    }

    const hist = store.getExamHistory(deck.id);
    assert.equal(hist.length, 3);
    assert.deepEqual(
      hist.map((h) => h.id),
      ['att_4', 'att_3', 'att_2']
    );
    assert.equal(hist[0].elapsedSec, 240);
    assert.equal(hist[0].scorePct, 100);

    // Self-grade the flashcard on att_3 and verify score updates cleanly
    const upd = store.updateExamAttemptSelfGrade(deck.id, 'att_3', deck.cards[1].id, true);
    assert.equal(upd.attempt.correctCount, 1);
    assert.equal(upd.attempt.wrongCount, 1);
    assert.equal(upd.attempt.scorePct, 50);

    const listed = store.listDecks().find((d) => d.id === deck.id);
    assert.equal(listed.examAttemptCount, 3);
    assert.equal(listed.lastExamAttempt.id, 'att_4');

    const exported = store.exportDeck(deck.id);
    assert.equal('examHistory' in exported, false);

    // Verify IPC round-trip
    harness.loadMain();
    const ipcHist = await harness.invokeIpc('study:getExamHistory', deck.id);
    assert.equal(ipcHist.success, true);
    assert.equal(ipcHist.history.length, 3);

    const ipcSave = await harness.invokeIpc('study:saveExamAttempt', deck.id, {
      id: 'att_5',
      elapsedSec: 95,
      items: [{ cardId: deck.cards[0].id, origIdx: 0, cardSnapshot: deck.cards[0], userAns: [0], kind: 'correct' }],
    });
    assert.equal(ipcSave.success, true);
    assert.equal(ipcSave.history.length, 3);
    assert.equal(ipcSave.history[0].id, 'att_5');
  } finally {
    harness.restore();
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Spotlight parser: singular/plural aliasing, filter insertion, natural-language +task/+exam & +pomo', () => {
  // 1. Singular/plural aliasing & word: untouched
  assert.equal(spotlightParser.parseSpotlightQuery('file: normalization').scope, 'files');
  assert.equal(spotlightParser.parseSpotlightQuery('files: normalization').scope, 'files');
  assert.equal(spotlightParser.parseSpotlightQuery('material: week 2').scope, 'materials');
  assert.equal(spotlightParser.parseSpotlightQuery('materials: week 2').scope, 'materials');
  assert.equal(spotlightParser.parseSpotlightQuery('assignment: essay').scope, 'assignments');
  assert.equal(spotlightParser.parseSpotlightQuery('quizzes: lab').scope, 'quizzes');
  assert.equal(spotlightParser.parseSpotlightQuery('tasks: revision').scope, 'tasks');
  assert.equal(spotlightParser.parseSpotlightQuery('courses: IT7001').courseFilter, 'it7001');
  assert.equal(spotlightParser.parseSpotlightQuery('course:IT7001').courseFilter, 'it7001');
  assert.equal(spotlightParser.parseSpotlightQuery('course:').scope, 'courses');
  assert.equal(spotlightParser.applyFilterTokenToQuery('', 'course:'), 'course:');
  const wordParsed = spotlightParser.parseSpotlightQuery('word: hello');
  assert.equal(wordParsed.scope, null);
  assert.deepEqual(wordParsed.terms, ['word:', 'hello']);

  // 2. Graphical filter click fills input smartly
  assert.equal(spotlightParser.applyFilterTokenToQuery('', 'files:'), 'files: ');
  assert.equal(spotlightParser.applyFilterTokenToQuery('materials: sql', 'files:'), 'files: sql');
  assert.equal(spotlightParser.applyFilterTokenToQuery('IT7001', 'is:overdue'), 'IT7001 is:overdue ');

  // 3. +task, + , and +exam detection & order-independent parsing
  const courses = [
    { shortname: 'IT7001-2026', fullname: 'Advanced Database Management Systems' },
    { shortname: 'IT6012', fullname: 'Network Security' },
  ];
  const refNow = new Date(2026, 11, 7, 10, 0, 0); // Monday Dec 7, 2026

  const cmdPlusSpace = spotlightParser.detectSpotlightCommand('+ IT7001 midterm exam tomorrow 2pm !high');
  assert.equal(cmdPlusSpace.kind, 'task');
  assert.equal(cmdPlusSpace.forceExam, false);
  const parsedExamAuto = spotlightParser.parseSpotlightTaskInput(cmdPlusSpace.body, {
    forceExam: cmdPlusSpace.forceExam,
    courses,
    now: refNow,
  });
  assert.equal(parsedExamAuto.isExam, true);
  assert.equal(parsedExamAuto.examDetectedBy, 'keyword');
  assert.equal(parsedExamAuto.courseCode, 'IT7001');
  assert.equal(parsedExamAuto.dueDate, '2026-12-08');
  assert.equal(parsedExamAuto.dueTime, '14:00');
  assert.equal(parsedExamAuto.priority, 'high');
  assert.equal(parsedExamAuto.title, 'Midterm exam');

  // Varied word order & course nickname matching
  const reordered = spotlightParser.parseSpotlightTaskInput('!low Friday at 9:30am finalize database lab report', {
    forceExam: false,
    courses,
    now: refNow,
  });
  assert.equal(reordered.isExam, false);
  assert.equal(reordered.courseCode, 'IT7001');
  assert.equal(reordered.dueDate, '2026-12-11');
  assert.equal(reordered.dueTime, '09:30');
  assert.equal(reordered.priority, 'low');
  assert.equal(reordered.title, 'Finalize database lab report');

  // +exam forces Exam even without exam keyword
  const cmdForcedExam = spotlightParser.detectSpotlightCommand('+exam security viva Dec 15 16:00');
  assert.equal(cmdForcedExam.kind, 'task');
  assert.equal(cmdForcedExam.forceExam, true);
  const parsedForced = spotlightParser.parseSpotlightTaskInput(cmdForcedExam.body, {
    forceExam: cmdForcedExam.forceExam,
    courses,
    now: refNow,
  });
  assert.equal(parsedForced.isExam, true);
  assert.equal(parsedForced.courseCode, 'IT6012');
  assert.equal(parsedForced.dueDate, '2026-12-15');
  assert.equal(parsedForced.dueTime, '16:00');

  // 4. +pomo / +pomodoro parsing
  const savedPomo = { focus_minutes: 25, short_break_minutes: 5, long_break_minutes: 15, cycles_before_long_break: 4 };
  const pDefault = spotlightParser.parseSpotlightPomoInput('', savedPomo);
  assert.deepEqual(pDefault, {
    label: '',
    presetName: '',
    focus_minutes: 25,
    short_break_minutes: 5,
    long_break_minutes: 15,
    cycles_before_long_break: 4,
  });

  const pSlash = spotlightParser.parseSpotlightPomoInput('50/10 IT6012 revision', savedPomo);
  assert.equal(pSlash.focus_minutes, 50);
  assert.equal(pSlash.short_break_minutes, 10);
  assert.equal(pSlash.label, 'IT6012 revision');

  const pDeep = spotlightParser.parseSpotlightPomoInput('deep 6 cycles System Design', savedPomo);
  assert.equal(pDeep.presetName, 'Deep');
  assert.equal(pDeep.focus_minutes, 50);
  assert.equal(pDeep.short_break_minutes, 10);
  assert.equal(pDeep.long_break_minutes, 20);
  assert.equal(pDeep.cycles_before_long_break, 6);
  assert.equal(pDeep.label, 'System Design');

  const pSprint = spotlightParser.parseSpotlightPomoInput('sprint 20m long break IT7001 week 4', savedPomo);
  assert.equal(pSprint.focus_minutes, 15);
  assert.equal(pSprint.short_break_minutes, 3);
  assert.equal(pSprint.long_break_minutes, 20);
  assert.equal(pSprint.label, 'IT7001 week 4');
});

test('Spotlight parser: dynamic course matching (prefixes, 2-letter terms, typos, anti-noise), composite dates & natural Pomodoro', () => {
  const polyCourses = [
    { shortname: 'IT6011', fullname: 'Introduction to Information Security' },
    { shortname: 'CM6025', fullname: 'AI Literacy' },
    { shortname: 'BS6002', fullname: 'Microeconomics and Business Finance' },
    { shortname: 'MA5001', fullname: 'Calculus and Statistics' },
    { shortname: 'HR6010', fullname: 'Human Resource Management' },
    { shortname: 'IT6020', fullname: 'Operating Systems' },
    { shortname: 'DM6015', fullname: 'UI/UX Design Principles' },
  ];
  const refNow = new Date(2026, 11, 7, 10, 0, 0); // Monday Dec 7, 2026

  // 1. User Screenshot 1: "sunday next week at 4 PM"
  const shot1 = spotlightParser.parseSpotlightTaskInput(
    'Information Security Final sunday next week at 4 PM',
    { courses: polyCourses, now: refNow }
  );
  assert.equal(shot1.isExam, true);
  assert.equal(shot1.courseCode, 'IT6011');
  assert.equal(shot1.dueDate, '2026-12-20');
  assert.equal(shot1.dueTime, '16:00');
  assert.equal(shot1.title, 'Information Security Final');

  // 2. User Screenshot 2: "first sunday next month at 4 PM"
  const shot2 = spotlightParser.parseSpotlightTaskInput(
    'Information Security Final first sunday next month at 4 PM',
    { courses: polyCourses, now: refNow }
  );
  assert.equal(shot2.isExam, true);
  assert.equal(shot2.courseCode, 'IT6011');
  assert.equal(shot2.dueDate, '2027-01-03');
  assert.equal(shot2.dueTime, '16:00');
  assert.equal(shot2.title, 'Information Security Final');

  // 3. User Screenshot 3: "+pomo 20 minutes 10 minutes rest to study for information security final"
  const savedPomo = { focus_minutes: 25, short_break_minutes: 5, long_break_minutes: 15, cycles_before_long_break: 4 };
  const shot3 = spotlightParser.parseSpotlightPomoInput(
    '20 minutes 10 minutes rest to study for information security final',
    savedPomo
  );
  assert.equal(shot3.focus_minutes, 20);
  assert.equal(shot3.short_break_minutes, 10);
  assert.equal(shot3.long_break_minutes, 15);
  assert.equal(shot3.label, 'Information security final');

  // 4. Genuine 2-letter academic terms (AI, HR, OS, UI/UX)
  const aiTask = spotlightParser.parseSpotlightTaskInput('ai quiz prep tomorrow', { courses: polyCourses, now: refNow });
  assert.equal(aiTask.courseCode, 'CM6025');
  const hrTask = spotlightParser.parseSpotlightTaskInput('hr presentation Friday', { courses: polyCourses, now: refNow });
  assert.equal(hrTask.courseCode, 'HR6010');
  const osTask = spotlightParser.parseSpotlightTaskInput('os lab assignment', { courses: polyCourses, now: refNow });
  assert.equal(osTask.courseCode, 'IT6020');
  const uxTask = spotlightParser.parseSpotlightTaskInput('ux wireframe review', { courses: polyCourses, now: refNow });
  assert.equal(uxTask.courseCode, 'DM6015');

  // 5. Dynamic prefix & 1-edit fuzzy matching without hardcoded synonym lists
  const finTask = spotlightParser.parseSpotlightTaskInput('fin worksheet due in 3 days', { courses: polyCourses, now: refNow });
  assert.equal(finTask.courseCode, 'BS6002');
  assert.equal(finTask.dueDate, '2026-12-10');
  const calcTask = spotlightParser.parseSpotlightTaskInput('calc homework Monday', { courses: polyCourses, now: refNow });
  assert.equal(calcTask.courseCode, 'MA5001');
  const typoTask = spotlightParser.parseSpotlightTaskInput('securty reading notes', { courses: polyCourses, now: refNow });
  assert.equal(typoTask.courseCode, 'IT6011');

  // 6. Contextual pronoun guard & restored real course word + multi-word abbreviation matching
  const pronounTask = spotlightParser.parseSpotlightTaskInput('fix it before Lab 5 on page 250 Part 1/2', {
    courses: polyCourses,
    now: refNow,
  });
  assert.equal(pronounTask.courseCode, '');
  assert.equal(pronounTask.dueDate, '');
  assert.equal(pronounTask.dueTime, '');
  assert.equal(pronounTask.title, 'Fix it before Lab 5 on page 250 Part 1/2');

  const realCourses = [
    ...polyCourses,
    { shortname: 'IT6001', fullname: 'IT6001 - Information Technology' },
    { shortname: 'IT6012', fullname: 'IT6012 - Web Application Development' },
    { shortname: 'IT6013', fullname: 'IT6013 - Information Systems' },
  ];
  const pronounAgainstItCourse = spotlightParser.parseSpotlightTaskInput('fix it before friday', {
    courses: realCourses,
    now: refNow,
  });
  assert.equal(pronounAgainstItCourse.courseCode, '');

  const webDevTask = spotlightParser.parseSpotlightTaskInput('web development final exam tomorrow', {
    courses: realCourses,
    now: refNow,
  });
  assert.equal(webDevTask.courseCode, 'IT6012');
  assert.equal(webDevTask.isExam, true);

  const infoSecFull = spotlightParser.parseSpotlightTaskInput('information security final next sunday at 4 pm', {
    courses: realCourses,
    now: refNow,
  });
  assert.equal(infoSecFull.courseCode, 'IT6011');
  assert.equal(infoSecFull.isExam, true);

  const infoSecAbbr = spotlightParser.parseSpotlightTaskInput('info sec final tomorrow', {
    courses: realCourses,
    now: refNow,
  });
  assert.equal(infoSecAbbr.courseCode, 'IT6011');

  const upperItTask = spotlightParser.parseSpotlightTaskInput('review IT notes tomorrow', {
    courses: realCourses,
    now: refNow,
  });
  assert.equal(upperItTask.courseCode, 'IT6001');

  const lab101 = spotlightParser.parseSpotlightTaskInput('finish lab101 setup at room 204', {
    courses: polyCourses,
    now: refNow,
  });
  assert.equal(lab101.courseCode, '');

  // 7. Additional composite dates & Pomodoro natural phrases
  const monthEnd = spotlightParser.parseSpotlightTaskInput('submit proposal end of next month at 5:30pm', {
    courses: polyCourses,
    now: refNow,
  });
  assert.equal(monthEnd.dueDate, '2027-01-31');
  assert.equal(monthEnd.dueTime, '17:30');
  assert.equal(monthEnd.title, 'Submit proposal');

  const pomoHours = spotlightParser.parseSpotlightPomoInput('1h 30m focus with 15m break and 25m long rest 3 cycles', savedPomo);
  assert.equal(pomoHours.focus_minutes, 90);
  assert.equal(pomoHours.short_break_minutes, 15);
  assert.equal(pomoHours.long_break_minutes, 25);
  assert.equal(pomoHours.cycles_before_long_break, 3);
  assert.equal(pomoHours.label, '');

  const pomoDeepLearning = spotlightParser.parseSpotlightPomoInput('deep learning notes', savedPomo);
  assert.equal(pomoDeepLearning.focus_minutes, 25);
  assert.equal(pomoDeepLearning.presetName, '');
  assert.equal(pomoDeepLearning.label, 'Deep learning notes');
});

test('Renderer DOM & Help contracts: Tasks modal, Spotlight Filter popover, Exam history & Help docs', () => {
  const html = readSourceGroup('html');
  const appJs = readSourceGroup('renderer');

  // Tasks page cleanup: Add Task button + on-demand modal + shortcut preserved
  assert.equal(html.includes('id="btn-tasks-open-add"'), true);
  assert.equal(html.includes('id="task-create-sheet"'), true);
  assert.equal(appJs.includes('openTaskCreateSheet'), true);
  assert.equal(appJs.includes("'general.newTask': newTask"), true);

  // Study Hub Exam History bar
  assert.equal(html.includes('id="study-exam-history-bar"'), true);
  assert.equal(appJs.includes('renderExamHistoryBar'), true);

  // Spotlight short placeholder + Filter button & menu (no always-visible spotlight-hints)
  assert.equal(html.includes('id="btn-spotlight-filter"'), true);
  assert.equal(html.includes('id="spotlight-filter-menu"'), true);
  assert.equal(html.includes('id="spotlight-hints"'), false);
  assert.equal(html.includes('placeholder="Search PolyKit, or type +task / +note / +pomo..."'), true);

  // Help (PolyKit Docs) covers Pomodoro & Spotlight commands. The docs are drawn from features/help/pages/*.js, so the
  // Spotlight launchers are ['launch', ...] blocks that help.js renders as [data-launch-sp] buttons.
  assert.equal(appJs.includes("id: 'pomodoro'"), true);
  assert.equal(appJs.includes("title: 'Pomodoro and the Break Arcade'"), true);
  assert.equal(appJs.includes('data-launch-sp="${esc(q)}"'), true);
  assert.equal(appJs.includes("openSpotlight(launcher.dataset.launchSp)"), true);
  for (const q of ['+pomo ', '+task ', '+note ']) {
    assert.equal(appJs.includes(`['${q}', `), true, `Missing Spotlight launcher ${q} in the docs`);
  }
});
