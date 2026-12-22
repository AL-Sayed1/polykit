'use strict';

// Phase 1: general-purpose, LMS-agnostic addon hooks (courseworkSchema, fileSources, netHeaderRules,
// notifier alert sources, surfaceActions, generic Hub/account/spotlight/capability slots, addonHost hooks).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const Schema = require('../../src/shared/courseworkSchema');
const { createFileSources } = require('../../src/main/fileSources');
const { createNetHeaderRules } = require('../../src/main/netHeaderRules');
const { DeadlineNotifier } = require('../../src/services/notifier');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createAddonHost } = require('../../src/main/addonHost');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m121-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('courseworkSchema normalizes multi-LMS entities namespaced by providerId', () => {
  const c = Schema.normalizeCourse('canvas', { id: 101, code: 'CS101', name: '<b>Intro</b>', progress: 75, starred: true });
  assert.equal(c.providerId, 'canvas');
  assert.equal(c.key, 'canvas:101');
  assert.equal(c.title, 'Intro');
  assert.equal(c.starred, true);

  const a = Schema.normalizeAssignment('moodle', { id: 9, course_id: 1, course_shortname: 'IT101', name: 'Lab 1', duedate: 1800000000, status: 'pending' });
  assert.equal(a.key, 'moodle:9');
  assert.equal(a.courseCode, 'IT101');
  assert.equal(a.dueAt, 1800000000);

  const t = Schema.normalizeTeacher('canvas', { name: 'Dr. Ada', email: 'not-an-email' });
  assert.equal(t.email, '');

  assert.throws(() => Schema.normalizeCourse('BAD ID', { id: 1 }), /Invalid coursework providerId/);
});

test('fileSources enforces unique ids, origin checks, and rollback cleanup', () => {
  const reg = createFileSources();
  const off = reg.register('moodle-addon', {
    id: 'moodle',
    label: 'Moodle',
    allowedOrigin: () => 'https://moodle.example.edu',
    matchesUrl: (u) => u.includes('/pluginfile.php/'),
    buildDownloadRequest: (ref) => ({ url: ref.fileurl }),
  });
  assert.throws(() => reg.register('other', { id: 'moodle', buildDownloadRequest: () => ({}) }), /already registered/);
  assert.equal(reg.findForUrl('https://moodle.example.edu/pluginfile.php/1/a.pdf')?.id, 'moodle');
  assert.equal(reg.sameAllowedOrigin(reg.get('moodle'), 'https://moodle.example.edu/pluginfile.php/1/a.pdf'), true);
  assert.equal(reg.sameAllowedOrigin(reg.get('moodle'), 'https://evil.example/pluginfile.php/1/a.pdf'), false);
  off();
  assert.equal(reg.get('moodle'), null);
});

test('netHeaderRules only allows Referer on https patterns and preserves existing headers', () => {
  const rules = createNetHeaderRules();
  rules.addRule('moodle-addon', {
    urls: ['https://player.vimeo.com/*'],
    setHeaders: () => ({ Referer: 'https://moodle.example.edu/course/1', Authorization: 'Bearer EVIL' }),
  });
  const out = rules.apply('https://player.vimeo.com/video/123', { Accept: '*/*' });
  assert.equal(out.Referer, 'https://moodle.example.edu/');
  assert.equal(out.Authorization, undefined);
  assert.equal(rules.apply('https://player.vimeo.com/video/123', { Referer: 'https://existing.test/' }).Referer, 'https://existing.test/');
  rules.removeByAddon('moodle-addon');
  assert.equal(rules.hasRules(), false);
});

test('DeadlineNotifier polls registered addon sources independently of Moodle auth', async () => {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'notif-'));
  const sent = [];
  const notifier = new DeadlineNotifier(
    { isAuthenticated: false, config: { notifier: { enabled: true, thresholds_hours: [24], addon_categories: {} } } },
    { statePath: path.join(dataDir, 'notified.json'), notifyFn: (title, body) => sent.push({ title, body }) }
  );
  notifier.registerSource({
    addonId: 'canvas',
    id: 'assignments',
    defaultOn: true,
    check: async () => [{ key: 'a-1:24', title: 'Canvas Due', body: 'Essay due soon' }],
  });
  const first = await notifier.checkOnce(true);
  assert.equal(first.length, 1);
  assert.equal(sent.length, 1);
  const second = await notifier.checkOnce(true);
  assert.equal(second.length, 0, 'dedup prevents repeat notifications');
});

test('StudyDeckStore.mergeImportedQuestions creates LMS-agnostic decks', () => {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'study-'));
  const store = new StudyDeckStore({ dataDir });
  const res = store.mergeImportedQuestions({
    courseCode: 'CS101',
    cards: [{ type: 'flashcard', prompt: 'What is BFS?', answerText: 'Breadth-first search' }],
    tags: ['canvas-import'],
  });
  assert.equal(res.added, 1);
  assert.deepEqual(res.deck.tags, ['canvas-import']);
  assert.match(res.deck.description, /Imported question bank/);
});

test('addonSlots supports surfaceActions, courseworkProviders, hubTabs, spotlightScopes, accounts, and capabilities', () => {
  delete require.cache[require.resolve('../../src/renderer/core/addonSlots')];
  require('../../src/renderer/core/addonSlots');
  const slots = globalThis.PolyKitAddonSlots;
  slots.removeByAddon('test-lms');

  slots.addSurfaceAction({
    key: 'test-lms:pull-quiz',
    addonId: 'test-lms',
    surface: 'study.sidebar.create',
    label: 'Pull Quiz',
    order: 10,
    when: (ctx) => Boolean(ctx?.connected),
    run: () => {},
  });
  assert.equal(slots.surfaceActions('study.sidebar.create', { connected: false }).length, 0);
  assert.equal(slots.surfaceActions('study.sidebar.create', { connected: true }).length, 1);
  assert.throws(() => slots.addSurfaceAction({ key: 'x:y', addonId: 'x', surface: 'not-a-surface', label: 'X', run: () => {} }), /Unknown surface/);

  slots.addCourseworkProvider({
    id: 'canvas',
    addonId: 'test-lms',
    label: 'Canvas',
    capabilities: ['courses'],
    getData: () => [{ id: 1, code: 'MATH201', name: 'Linear Algebra' }],
  });
  const courses = slots.courseworkData('courses');
  assert.equal(courses.length, 1);
  assert.equal(courses[0].key, 'canvas:1');

  slots.addHubTab({ id: 'test-lms-tab', addonId: 'test-lms', label: 'Extra', after: '', panel: {}, onShow: null, onHide: null });
  slots.addSpotlightScope({ key: 'test-lms:hw', addonId: 'test-lms', id: 'hw', aliases: ['assign'], label: 'Homework', description: '', search: () => [] });
  slots.addCourseProvider('test-lms', () => [{ code: 'MATH201', title: 'Linear Algebra' }]);
  slots.addAccountProvider({ key: 'test-lms:acc', addonId: 'test-lms', id: 'acc', label: 'Canvas', description: '', isConnected: () => true });
  slots.provideCapability('test-lms', 'coursework-hub', { showTab: () => 'ok' });
  assert.equal(slots.getCapability('coursework-hub').showTab(), 'ok');
  assert.equal(slots.spotlightCourses().length, 1);

  slots.removeByAddon('test-lms');
  assert.equal(slots.surfaceActions('study.sidebar.create', { connected: true }).length, 0);
  assert.equal(slots.courseworkData('courses').length, 0);
  assert.equal(slots.getCapability('coursework-hub'), null);
});

test('addonHost exposes generic Phase 1 main-process hooks with rollback', async () => {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'host-'));
  const dir = path.join(dataDir, 'addons', 'lms-probe');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({
    id: 'lms-probe',
    name: 'LMS Probe',
    version: '1.0.0',
    main: 'main.js',
    notifications: [{ id: 'due', label: 'Due alerts', default: true }],
  }));
  fs.writeFileSync(path.join(dir, 'main.js'), `
    exports.activate = (api) => {
      api.log.redact('supersecret123');
      api.fileSources.register({ id: 'lms-probe', buildDownloadRequest: (r) => ({ url: r.url }) });
      api.net.addHeaderRule({ urls: ['https://player.vimeo.com/*'], setHeaders: { Referer: 'https://lms.example/' } });
      api.notifier.addSource({ id: 'due', check: async () => [] });
      api.study.addImportSource({ id: 'bank', importSelection: async () => ({ cards: [] }) });
      api.study.registerQuestionParser('qti', 'choice', () => null);
      api.capabilities.provide('lms-probe.cap', { ok: true });
      globalThis.__lmsCap = api.capabilities.get('lms-probe.cap');
      // What an LMS addon does with a parser another addon registered.
      globalThis.__lmsParser = [api.study.getQuestionParser('QTI', 'choice'), api.study.getQuestionParser('qti', 'essay')];
    };
  `);
  const registeredSources = [];
  const host = createAddonHost({
    store: { getUserDataDir: () => dataDir, loadConfig: () => ({}), saveConfig() {} },
    appVersion: '3.1.0',
    env: {},
    getNotifier: () => ({ registerSource: (s) => { registeredSources.push(s); return () => {}; } }),
  });
  host.loadAll();
  await host.activateAll();
  assert.equal(globalThis.__lmsCap?.ok, true);
  assert.equal(host.fileSources.get('lms-probe')?.id, 'lms-probe');
  assert.equal(host.netHeaderRules.hasRules(), true);
  assert.equal(registeredSources.length, 1);
  assert.equal(host.importSources().length, 1);
  assert.equal(typeof host.getQuestionParser('qti', 'choice'), 'function');
  assert.equal(typeof globalThis.__lmsParser[0], 'function');
  assert.equal(globalThis.__lmsParser[1], null);
  delete globalThis.__lmsCap;
  delete globalThis.__lmsParser;
});

test('search filters that only an addon can answer are offered while one is there to answer', () => {
  const parser = require('../../src/renderer/spotlightFilters');
  const tokens = (has) => parser.filterDefsFor(has)[0].items.map((it) => it.token);
  const bare = parser.addonFilters({ spotlightScopes: () => [], courseworkProviders: () => [] });
  assert.deepEqual(tokens(bare), ['files:', 'course:', 'task:', 'tag:', 'is:pending', 'is:overdue']);
  assert.equal(parser.filterDefsFor(bare)[0].items.find((it) => it.token === 'is:pending').desc, 'Tasks still to do');
  assert.equal(parser.offersQuery('\`assign:\`', bare), false);
  assert.equal(parser.offersQuery('is:pending ', bare), true);

  const full = parser.addonFilters({
    spotlightScopes: () => [{ id: 'materials', aliases: ['material'] }, { id: 'quiz', aliases: ['quizzes'] }],
    courseworkProviders: () => [{ id: 'x', capabilities: ['assignments'] }],
  });
  assert.deepEqual(full, { materials: true, assignments: true, quizzes: true });
  assert.equal(tokens(full).length, 9);
});

test('courseworkHubs lists every signed-in hub that can open a tab, so callers can ask which', () => {
  require('../../src/renderer/core/addonSlots');
  const slots = globalThis.PolyKitAddonSlots;
  const opened = [];
  slots.provideCapability('lms-a', 'coursework-hub', { label: 'First LMS', isConnected: () => true, showTab: (t) => opened.push(`a:${t}`) });
  slots.provideCapability('lms-b', 'coursework-hub', { isConnected: () => true, hasTab: (t) => t === 'files', showTab: (t) => opened.push(`b:${t}`) });
  slots.provideCapability('lms-c', 'coursework-hub', { isConnected: () => false, showTab: (t) => opened.push(`c:${t}`) });
  assert.deepEqual(slots.courseworkHubs('announcements').map((h) => h.label), ['First LMS']);
  assert.deepEqual(slots.courseworkHubs('files').map((h) => h.label), ['First LMS', 'lms-b']);
  slots.courseworkHubs('files')[1].showTab('files');
  assert.deepEqual(opened, ['b:files']);
  for (const id of ['lms-a', 'lms-b', 'lms-c']) slots.removeByAddon(id);
  assert.deepEqual(slots.courseworkHubs('files'), []);
});
