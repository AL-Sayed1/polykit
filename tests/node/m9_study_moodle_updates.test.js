const test = require('node:test');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const configStore = require('../../src/services/configStore');
const { StudyDeckStore, VALID_TYPES } = require('../../src/services/studyDeckStore');
const { MoodleClient } = require('../../src/services/moodleClient');

const REPO_ROOT = path.resolve(__dirname, '../..');

function makeTempDir(prefix = 'polykit-m9-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('MoodleClient.getQuizAttemptReview preserves promptHtml/templateHtml, strips scripts/icons, and skips description', async () => {
  const tmp = makeTempDir('polykit-m9-html-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;

  try {
    const store = configStore.createConfigStore({ configPath: path.join(tmp, 'config.json') });
    store.saveConfig({ moodle: { base_url: 'http://localhost:8080', token: 'tok123' } });
    const client = new MoodleClient({ configStore: store });

    client.call = async (wsfunction) => {
      assert.equal(wsfunction, 'mod_quiz_get_attempt_review');
      return {
        grade: 10,
        questions: [
          {
            slot: 1,
            type: 'ddwtos',
            html: `
              <div class="qtext">
                <p>Sequence diagram table:</p>
                <div style="border: 1px solid #333; padding: 6px;">
                  <table>
                    <thead><tr><th>#</th><th>From -> To</th><th>Message</th></tr></thead>
                    <tbody>
                      <tr style="background-color: #3f1d28; color: #f87171;">
                        <td>7</td>
                        <td>[5] -> [3]</td>
                        <td><span class="place1 drop active group1 readonly">&nbsp;<span class="accesshide">Blank 1</span></span> <i class="icon fa-check"></i></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <script>alert('xss')</script>
              </div>
              <div class="answercontainer"><span class="draghome group1">EmployeeInfo</span></div>
              <div class="rightanswer">The correct answer is: [EmployeeInfo]</div>
            `,
          },
          {
            slot: 2,
            type: 'multichoice',
            html: `
              <div class="qtext"><p onclick="evil()">Line 1</p><p>Line 2</p></div>
              <div class="answer"><div class="r0"><input type="radio"/><div class="ml-1">Opt A</div></div></div>
              <div class="rightanswer">The correct answer is: Opt A</div>
            `,
          },
          {
            slot: 3,
            type: 'description',
            html: '<div class="qtext">Context block to ignore</div>',
          },
        ],
      };
    };

    const rev = await client.getQuizAttemptReview(101, true);
    assert.equal(rev.questions.length, 2);
    assert.equal(rev.questions[0].type, 'ddwtos');
    assert.match(rev.questions[0].templateHtml, /<table/i);
    assert.match(rev.questions[0].templateHtml, /background-color:\s*#3f1d28/i);
    assert.match(rev.questions[0].templateHtml, /\{\{1\}\}/);
    assert.equal(rev.questions[0].templateHtml.includes('<script'), false);
    assert.equal(rev.questions[0].templateHtml.includes('fa-check'), false);

    assert.equal(rev.questions[1].type, 'mcq');
    assert.match(rev.questions[1].promptHtml, /<p>Line 1<\/p><p>Line 2<\/p>/i);
    assert.equal(rev.questions[1].promptHtml.includes('onclick'), false);
  } finally {
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('MoodleClient.getNotificationsAndMessages resolves person names from conversation members', async () => {
  const tmp = makeTempDir('polykit-m9-inbox-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;

  try {
    const store = configStore.createConfigStore({ configPath: path.join(tmp, 'config.json') });
    store.saveConfig({ moodle: { base_url: 'http://localhost:8080', token: 'tok123' } });
    const client = new MoodleClient({ configStore: store });

    client.call = async (wsfunction) => {
      if (wsfunction === 'core_webservice_get_site_info') {
        return { userid: 100, username: 'mockstudent', fullname: 'Student User' };
      }
      if (wsfunction === 'core_message_get_unread_notification_count') return 0;
      if (wsfunction === 'message_popup_get_popup_notifications') return { notifications: [] };
      if (wsfunction === 'core_message_get_conversations') {
        return {
          conversations: [
            {
              id: 11,
              name: '',
              subname: 'IT6011',
              type: 1,
              isread: false,
              unreadcount: 2,
              members: [
                { id: 100, fullname: 'Student User' },
                { id: 201, fullname: 'Dr. Fatima Al-Mansoor' },
              ],
              messages: [{ id: 1, useridfrom: 201, text: 'Dear Students, note...', timecreated: 1700000000 }],
            },
            {
              id: 12,
              name: null,
              type: 2,
              isread: true,
              unreadcount: 0,
              members: [
                { id: 100, fullname: 'Student User' },
                { id: 202, fullname: 'Ali Hasan' },
                { id: 203, fullname: 'Sara Ahmed' },
              ],
              messages: [],
            },
            {
              id: 13,
              name: '',
              type: 3,
              isread: true,
              unreadcount: 0,
              members: [{ id: 100, fullname: 'Student User' }],
              messages: [],
            },
          ],
        };
      }
      return {};
    };

    const res = await client.getNotificationsAndMessages(true);
    assert.equal(res.conversations.length, 3);
    assert.equal(res.conversations[0].name, 'Dr. Fatima Al-Mansoor');
    assert.equal(res.conversations[0].subname, 'IT6011');
    assert.equal(res.conversations[1].name, 'Ali Hasan, Sara Ahmed');
    assert.equal(res.conversations[2].name, 'Student User (Personal)');
  } finally {
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('StudyDeckStore removes description type and preserves promptHtml/templateHtml across normalize, merge, export & import', () => {
  assert.equal(VALID_TYPES.has('description'), false);
  // CodeRunner (K2) sits beside the Moodle core types.
  assert.equal(VALID_TYPES.has('coderunner'), true);

  const tmp1 = makeTempDir('polykit-m9-st1-');
  const tmp2 = makeTempDir('polykit-m9-st2-');
  try {
    const cfg1 = configStore.createConfigStore({ dataDir: tmp1, safeStorage: null });
    const store1 = new StudyDeckStore({ dataDir: tmp1, configStore: cfg1 });
    const deck = store1.createDeck({
      title: 'Rich HTML Deck',
      courseCode: 'IT7002',
      cards: [
        {
          type: 'ddwtos',
          prompt: 'Fill table {{1}}',
          promptHtml: '<p><strong>Sequence Diagram</strong></p>',
          template: 'Message: {{1}}',
          templateHtml: '<table><tr><td>Message:</td><td>{{1}}</td></tr></table>',
          gaps: [{ index: 1, group: 1, answer: 'init()' }],
          choices: [{ text: 'init()', group: 1 }],
        },
      ],
    });
    assert.equal(deck.cards.length, 1);
    assert.equal(deck.cards[0].promptHtml, '<p><strong>Sequence Diagram</strong></p>');
    assert.equal(deck.cards[0].templateHtml, '<table><tr><td>Message:</td><td>{{1}}</td></tr></table>');

    // Legacy description cards are filtered out on load
    const raw = JSON.parse(fs.readFileSync(store1.filePath, 'utf8'));
    raw.decks[0].cards.push({ id: 'legacy_desc', type: 'description', prompt: 'Old context' });
    fs.writeFileSync(store1.filePath, JSON.stringify(raw, null, 2), 'utf8');
    const reloaded = store1.getDeck(deck.id);
    assert.equal(reloaded.cards.length, 1);
    assert.equal(reloaded.cards.some((c) => c.type === 'description'), false);

    // Export & import preserves promptHtml and templateHtml
    const exported = store1.exportDeck(deck.id);
    const cfg2 = configStore.createConfigStore({ dataDir: tmp2, safeStorage: null });
    const store2 = new StudyDeckStore({ dataDir: tmp2, configStore: cfg2 });
    const imported = store2.importDeck(exported);
    assert.equal(imported.cards[0].promptHtml, '<p><strong>Sequence Diagram</strong></p>');
    assert.equal(imported.cards[0].templateHtml, '<table><tr><td>Message:</td><td>{{1}}</td></tr></table>');
  } finally {
    fs.rmSync(tmp1, { recursive: true, force: true });
    fs.rmSync(tmp2, { recursive: true, force: true });
  }
});

test('Renderer contracts: Study Hub, Moodle Hub, Inbox, and Tasks UI updates are wired cleanly', () => {
  const html = readSourceGroup('html');
  const appJs = readSourceGroup('renderer');
  const widgetsJs = fs.readFileSync(path.join(REPO_ROOT, 'src', 'renderer', 'studyQuestionWidgets.js'), 'utf8');
  const css = readSourceGroup('styles');

  // 1. Description removed from Study Hub UI
  assert.equal(html.includes('value="description"'), false);
  assert.equal(widgetsJs.includes("description: 'Description'"), false);

  // 2. Select button replaces Combine button
  assert.equal(html.includes('id="btn-study-combine-toggle"'), false);
  assert.equal(html.includes('id="btn-study-select-toggle"'), true);
  assert.equal(appJs.includes('btn-study-select-toggle'), true);

  // 3. Full Screen focus mode + Exam Flagging
  assert.equal(html.includes('id="btn-study-fullscreen"'), true);
  assert.equal(html.includes('id="study-focus-bar"'), true);
  assert.equal(html.includes('id="btn-study-exit-fullscreen"'), true);
  assert.equal(html.includes('id="study-exam-flagged-pill"'), true);
  assert.equal(appJs.includes('id="btn-exam-flag"'), true);
  assert.equal(appJs.includes('examFlagged'), true);
  assert.equal(css.includes('body.study-fullscreen'), true);

  // 4. Unified widgets, rich HTML sanitizer, click-to-select D&D, and image zoom lightbox
  assert.equal(widgetsJs.includes('sanitizeStudyHtml'), true);
  assert.equal(widgetsJs.includes('openImageZoomLightbox'), true);
  assert.equal(widgetsJs.includes('renderQuestionWidget'), true);
  assert.equal(widgetsJs.includes('study-canvas-zoom-btn'), true);
  assert.equal(widgetsJs.includes('is-target-ready'), true);
  assert.equal(widgetsJs.includes('study-zone-key-grid'), true);

  // 5. Consistent collapsible/resizable sidebars across Moodle Hub & Inbox + person name resolution
  for (const id of [
    'moodle-courses-sidebar',
    'moodle-assignments-sidebar',
    'moodle-quizzes-sidebar',
    'moodle-grades-sidebar',
    'btn-moodle-assignments-collapse',
    'btn-moodle-assignments-expand',
    'btn-moodle-quizzes-collapse',
    'btn-moodle-quizzes-expand',
    'btn-moodle-grades-collapse',
    'btn-moodle-grades-expand',
  ]) {
    assert.equal(html.includes(`id="${id}"`), true, `Missing ${id} in index.html`);
  }
  assert.equal(appJs.includes('moodle-inbox-sidebar'), true);
  assert.equal(appJs.includes('getConversationDisplayName'), true);
  assert.equal(appJs.includes('wireMoodleSplitSidebar'), true);

  // 6. Tasks exam deck multi-select dropdown (replacing flat checkboxes)
  assert.equal(html.includes('id="task-linked-decks-dropdown-host"'), true);
  assert.equal(html.includes('id="task-linked-decks-list"'), false);
  assert.equal(appJs.includes('renderTaskDeckDropdown'), true);
  assert.equal(appJs.includes('renderTaskDeckCheckboxes'), false);

  // 7. Responsiveness rules
  assert.equal(css.includes('container-name: studyview'), true);
  assert.equal(css.includes('@container studyview'), true);
});

test('Request 2 contracts: Final simulator removed, type-DELETE & exam-link safeguards & Desk Companion', () => {
  const html = readSourceGroup('html');
  const appJs = readSourceGroup('renderer');
  const css = readSourceGroup('styles');

  // 1. Final exam simulator removed from Moodle Grades
  assert.equal(html.includes('id="grades-final-simulator"'), false);
  assert.equal(appJs.includes('renderFinalExamSimulator'), false);
  assert.equal(appJs.includes('Final Exam Simulator'), false);


  // 3. Unified Study Deck 30-day Trash + permanent purge safeguard
  assert.equal(appJs.includes('openStudyDeleteConfirmModal'), true);
  assert.equal(appJs.includes('trashSelectedDecks'), true);
  assert.equal(appJs.includes('destroyTrashedDeck'), true);

  // 4. Exam priority requires linked exam task
  assert.equal(html.includes('id="study-exam-link-sheet"'), true);
  assert.equal(html.includes('id="sexam-existing-select"'), true);
  assert.equal(html.includes('id="sexam-title"'), true);
  assert.equal(html.includes('id="sexam-date"'), true);
  assert.equal(html.includes('id="btn-confirm-sexam"'), true);
  assert.equal(appJs.includes('openStudyExamLinkModal'), true);
  assert.equal(appJs.includes('getLinkedActiveExamsForDeck'), true);

  // 5. Streaks & Milestones replaced by full-bleed Warm-Studio CRT Desk Companion + Next Up & Study Pulse
  assert.equal(html.includes('id="dash-milestones-card"'), false);
  assert.equal(html.includes('Streaks &amp; Milestones'), false);
  assert.equal(html.includes('<span>Desk Companion</span>'), false);
  assert.equal(html.includes('src="./deskCompanion.js"'), true);
  assert.equal(html.includes('id="dash-companion-card"'), true);
  assert.equal(html.includes('id="dash-companion-avatar"'), true);
  assert.equal(html.includes('id="dash-companion-speech"'), true);
  assert.equal(html.includes('id="dash-pulse-next-class"'), true);
  assert.equal(html.includes('id="dash-pulse-next-exam"'), true);
  assert.equal(html.includes('id="dash-pulse-study"'), true);
  assert.equal(html.includes('id="btn-dash-start-review"'), true);

  for (const mood of [
    'exam_coffee',
    'urgent_sweat',
    'late_sleep',
    'addon_warn',
    'due_study',
    'chill_headphones',
  ]) {
    assert.equal(appJs.includes(mood), true, `Missing companion mood ${mood}`);
  }
  assert.equal(appJs.includes('PolyKitCompanion'), true);
  assert.equal(appJs.includes('triggerCompanionHit'), true);
  assert.equal(appJs.includes('findTodayNextClass'), true);
  assert.equal(appJs.includes('findNearestUpcomingExam'), true);
  assert.equal(css.includes('.dash-companion-layout'), true);
  assert.equal(css.includes('@keyframes crt-squish'), true);

  // 6. Warm-Studio CRT Companion module: 100+ unique messages, zero em/en dashes, full prop interactivity
  const companion = require(path.join(REPO_ROOT, 'src', 'renderer', 'deskCompanion.js'));
  const stats = companion.getMessageCatalogStats();
  assert.equal(stats.total > 100, true, `Expected >100 unique messages, got ${stats.total}`);
  assert.equal(stats.emDashCount, 0, 'Message bank must contain zero em dashes or en dashes');

  const sampleCtx = {
    dueCards: 12,
    examDeckCards: 5,
    deckCount: 3,
    reviewedToday: 8,
    streakDays: 4,
    urgentCount: 1,
    urgentTitle: 'Lab Report',
    nextExam: { title: 'IT7001 Final', courseCode: 'IT7001' },
    examHoursLeft: 38,
    examTag: '38h',
    todayClass: { course: 'IT 6011', location: 'Building 5 5.05', inProgress: false },
    classCountdown: 'in 25m',
    tightestAtt: { course: 'IT 6011', pct: 18.5, skipsLeft: 2 },
    isLateNight: true,
    hr: 1,
    hasSchedule: true,
  };
  for (const hit of ['screen', 'dial', 'lamp', 'mug', 'speaker', 'window', 'notes', 'tassel']) {
    const nextUi = companion.applyInteraction(hit, companion.loadUiState());
    const msg = companion.pickInteractionMessage(hit, sampleCtx, nextUi);
    assert.equal(typeof msg === 'string' && msg.length > 0, true, `Missing message for hit ${hit}`);
    assert.equal(/[\u2014\u2013]/.test(msg), false, `Found em/en dash in hit ${hit}: ${msg}`);
  }
  const svg = companion.buildCompanionSceneSvg({ mood: 'exam_coffee', vibe: 'lofi', lampOn: true, weather: 'rain', speakerOn: true });
  for (const hit of ['screen', 'dial', 'lamp', 'mug', 'speaker', 'window', 'notes', 'tassel']) {
    assert.equal(svg.includes(`data-comp-hit="${hit}"`), true, `Missing SVG hit target ${hit}`);
  }

  // 7. Reverted original P + graduation cap App Icon preserved while CRT Desk Companion stays active
  const logoSvg = fs.readFileSync(path.join(REPO_ROOT, 'assets', 'logo.svg'), 'utf8');
  assert.equal(logoSvg.includes('ivoryG'), true);
  assert.equal(logoSvg.includes('pkCrtBody'), false);
  for (const asset of ['icon.png', 'icon.ico', 'icon.icns']) {
    const st = fs.statSync(path.join(REPO_ROOT, 'assets', asset));
    assert.equal(st.size > 5000, true, `Expected non-empty ${asset}`);
  }

  // 8. Native Full Screen IPC + Centered Full-Width CSS + External Diagram Zoom/Reset Topbar
  const mainJs = readSourceGroup('main');
  const preloadJs = readSourceGroup('preload');
  const widgetsJs = fs.readFileSync(path.join(REPO_ROOT, 'src', 'renderer', 'studyQuestionWidgets.js'), 'utf8');
  assert.equal(mainJs.includes("'window:setFullscreen'"), true);
  assert.equal(mainJs.includes("'window:fullscreenChanged'"), true);
  assert.equal(preloadJs.includes('setFullscreen:'), true);
  assert.equal(preloadJs.includes('onFullscreenChanged:'), true);
  assert.equal(appJs.includes('polykit?.window?.setFullscreen'), true);
  assert.equal(css.includes('body.study-fullscreen #view-study'), true);
  assert.equal(css.includes('justify-content: center'), true);

  assert.equal(widgetsJs.includes('study-diagram-frame'), true);
  assert.equal(widgetsJs.includes('study-diagram-topbar'), true);
  assert.equal(widgetsJs.includes('study-canvas-reset-btn'), true);
  assert.equal(widgetsJs.includes('btn-study-zoom-in'), true);
  assert.equal(widgetsJs.includes('fitMult'), true);
  assert.equal(css.includes('.study-diagram-frame'), true);
  assert.equal(css.includes('.study-diagram-topbar'), true);
  assert.equal(/\.study-canvas-zoom-btn\s*\{[^}]*position:\s*absolute/i.test(css), false);
});

test('Release contracts: Help showcase, icon-only footer & Interface Zoom', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));

  const releaseNotesDir = path.join(REPO_ROOT, '.github', 'release-notes');
  const noteFiles = fs.readdirSync(releaseNotesDir).filter((f) => /^v\d+\.\d+\.\d+\.md$/.test(f));
  assert.ok(noteFiles.length > 0, 'Expected at least one .github/release-notes/vX.Y.Z.md file');
  const releaseNotesPath = path.join(releaseNotesDir, `v${pkg.version}.md`);
  if (fs.existsSync(releaseNotesPath)) {
    assert.ok(fs.readFileSync(releaseNotesPath, 'utf8').trim().length > 0, `Empty .github/release-notes/v${pkg.version}.md`);
  }

  const html = readSourceGroup('html');
  const css = readSourceGroup('styles');
  const appJs = readSourceGroup('renderer');
  const mainJs = readSourceGroup('main');
  const preloadJs = readSourceGroup('preload');

  // 1. Sidebar footer buttons show Settings/Help labels when expanded and hide them when collapsed
  const footerMatch = html.match(/<div class="sidebar-footer-actions">([\s\S]*?)<\/div>/);
  assert.ok(footerMatch, 'Missing .sidebar-footer-actions in index.html');
  assert.equal(footerMatch[1].includes('footer-icon-btn'), true);
  assert.equal(footerMatch[1].includes('nav-label'), true);
  assert.equal(css.includes('.sidebar-footer-actions .footer-icon-btn'), true);
  assert.equal(css.includes('.app-shell.sidebar-collapsed .sidebar-footer-actions .footer-icon-btn .nav-label'), true);

  // 2. Settings Interface Zoom replaces Sidebar Layout reset button
  assert.equal(html.includes('btn-set-reset-sidebar'), false);
  assert.equal(appJs.includes('btn-set-reset-sidebar'), false);
  for (const id of ['settings-zoom-controls', 'btn-set-zoom-out', 'set-zoom-pct', 'btn-set-zoom-in', 'btn-set-zoom-reset']) {
    assert.equal(html.includes(id), true, `Missing Zoom UI element #${id}`);
  }
  assert.equal(mainJs.includes("'window:getZoom'"), true);
  assert.equal(mainJs.includes("'window:setZoom'"), true);
  assert.equal(mainJs.includes("'window:zoomChanged'"), true);
  assert.equal(preloadJs.includes('getZoom:'), true);
  assert.equal(preloadJs.includes('setZoom:'), true);
  assert.equal(preloadJs.includes('onZoomChanged:'), true);
  assert.equal(appJs.includes('ZOOM_STORAGE_KEY'), true);
  assert.equal(appJs.includes('applyAppZoom'), true);

  // 3. Help is PolyKit Docs: a page rail with search, one page per feature and live demos (no old sandbox)
  assert.equal(html.includes('help-att-slider'), false);
  assert.equal(html.includes('help-sandbox-stage'), false);
  for (const id of [
    'help-search-input',
    'btn-help-search-clear',
    'help-doc-nav',
    'help-search-results',
    'help-doc-article',
    'help-doc-toc',
  ]) {
    assert.equal(html.includes(`id="${id}"`), true, `Missing Help docs element #${id}`);
  }
  assert.equal(appJs.includes('PolyKitHelpDocs'), true);
  assert.equal(appJs.includes('PolyKitHelpShowcase'), true);
  assert.equal(appJs.includes("Show.define('kip-dragout'"), true);
  assert.equal(appJs.includes('openSpotlight(initialQuery'), true);
  assert.equal(css.includes('@scope (.pk-docs)'), true);
  assert.equal(css.includes('@scope (.pk-show)'), true);
});

test('Keyboard shortcuts overhaul, Help copy cleanup & macOS View accelerators', () => {
  const html = readSourceGroup('html');
  const css = readSourceGroup('styles');
  const appJs = readSourceGroup('renderer');
  const topbarJs = fs.readFileSync(path.join(REPO_ROOT, 'src', 'main', 'topbar.js'), 'utf8');

  // 1. Removed cringe copy. Help is now PolyKit Docs: the workflows became numbered ['steps', ...] blocks on each
  //    feature page, and the shortcut showcase became the Keyboard shortcuts page (features/help/pages/power.js).
  const pagesJs = fs.readdirSync(path.join(REPO_ROOT, 'src', 'renderer', 'features', 'help', 'pages'))
    .map((f) => fs.readFileSync(path.join(REPO_ROOT, 'src', 'renderer', 'features', 'help', 'pages', f), 'utf8'))
    .join('\n');
  assert.equal(html.includes('How Top Students Use PolyKit'), false);
  assert.equal(pagesJs.includes('How Top Students Use PolyKit'), false);
  assert.equal(pagesJs.includes("['steps', ["), true);
  assert.equal(pagesJs.includes("id: 'keyboard-shortcuts'"), true);
  assert.equal(css.includes('.pk-doc-sc-group'), true);

  // 2. Sidebar hover tooltips: workspace pages carry their title, and sidebarPages.js adds the Mod+N of the place
  //    each page is in (pages can be moved). Settings and Help keep fixed keys with OS templates.
  for (const tip of [
    'data-nav-title="Today"',
    'data-nav-title="Tasks"',
    'data-nav-title="Calendar"',
    'data-nav-title="Moodle Hub"',
    'data-nav-title="Study Hub &amp; Question Banks"',
    'data-nav-title="AI Integration &amp; MCP"',
    'data-title-tpl="Settings ({KBD:Mod+,})"',
    'data-title-tpl="Help &amp; Guide ({KBD:Mod+/})"',
  ]) {
    assert.equal(html.includes(tip), true, `Missing sidebar shortcut template ${tip}`);
  }

  // 2b. No OS-agnostic mixed shortcut strings in Help; every key it shows is OS-aware. The Keyboard shortcuts page
  //     lists the live registry: each action as <kbd data-shortcut> (current keys) and each fixed key as <kbd data-kbd>.
  assert.equal(pagesJs.includes('⌘'), false, 'Found static ⌘ symbol in the Help pages');
  assert.equal(appJs.includes('Ctrl+K / Cmd+K'), false);
  assert.equal(appJs.includes('Ctrl/Cmd+K'), false);
  assert.equal(appJs.includes('function shortcutsBlock(category)'), true);
  assert.equal(appJs.includes('<kbd data-shortcut="${esc(a.id)}">'), true);
  assert.equal(appJs.includes('`<kbd data-kbd="${esc(k)}">'), true);
  for (const category of ['navigation', 'study', 'notebooks', 'general', 'kip']) {
    assert.equal(pagesJs.includes(`['shortcuts', '${category}']`), true, `Keyboard shortcuts page misses ${category}`);
  }
  for (const token of ['nav.prevTab', 'nav.nextTab', 'key:Mod+,', 'view.help', 'nav.spotlight', 'general.sync', 'general.newTask']) {
    assert.equal(pagesJs.includes(`['${token}', `), true, `Missing key row ${token} on the Keyboard shortcuts page`);
  }
  const Docs = require('../../src/shared/helpDocs.js');
  const { PAGE_KEY_COUNT } = require('../../src/shared/shortcuts.js');
  require('../../src/renderer/features/help/pages/power.js');
  const kbdPage = Docs.get('keyboard-shortcuts');
  const keyRows = kbdPage.sections.flatMap((s) => s.blocks.filter((b) => b[0] === 'keys').flatMap((b) => b[1]));
  const expectedTabRange = `key:Mod+1–${PAGE_KEY_COUNT}`;
  assert.equal(keyRows.some((row) => row[0] === expectedTabRange), true, `Missing key row ${expectedTabRange} on the Keyboard shortcuts page`);
  // Every key the old shortcut showcase listed is still on that page, through the registry it now reads.
  const Sc = require('../../src/shared/shortcuts.js');
  const listedKeys = new Set([
    ...Object.values(Sc.resolveBindings({}, 'win32')),
    ...Sc.CONTEXT_KEYS.flatMap((c) => c.keys),
  ]);
  for (const token of [
    'Mod+[',
    'Mod+]',
    'Mod+,',
    'Mod+/',
    'Mod+K',
    'Mod+\\',
    'Mod+Shift+S',
    'Mod+Shift+N',
    'Mod+Shift+D',
    'Mod+Shift+L',
    'Mod+Shift+F',
    'Mod+=',
    'Mod+-',
    'Mod+0',
    'Alt+1–3',
    'Alt+1–6',
    'Alt+[',
    'Alt+]',
  ]) {
    assert.equal(listedKeys.has(token), true, `Missing OS-aware token ${token}`);
  }

  // 3. Renderer shortcut wiring, OS formatter & e.code parity (⌘ + ⌥) + Study Hub modifier guard
  // Stage 8: the workspace cycle order is derived from src/shared/views.js via the view registry.
  assert.deepEqual(
    [...require('../../src/shared/views.js').WORKSPACE_TAB_ORDER],
    ['dashboard', 'tasks', 'calendar', 'moodle', 'study', 'ide']
  );
  // Previous/next page and Mod+1–9 follow the sidebar as arranged, falling back to the registry order.
  assert.equal(appJs.includes('const pageOrder = () => pkRoot.PolyKitSidebarPages?.get()?.visible() || VIEW_REGISTRY.workspaceTabOrder();'), true);
  // Moodle Hub tabs: the built-in six, then any an addon adds (Alt+number follows the tabs on screen).
  assert.equal(appJs.includes("const moodleTabOrder = () => appCtx.features.moodleLayout?.moodleTabIds?.() || ['courses', 'assignments', 'quizzes', 'grades', 'announcements', 'inbox'];"), true);
  assert.equal(appJs.includes('const MOODLE_TAB_ORDER = moodleTabOrder();'), true);
  for (const snippet of [
    'const IS_MAC =',
    'const OS_LABEL =',
    'function formatKbdToken(',
    'function applyPlatformShortcutLabels(',
    "code.match(/^Digit([1-8])$/)",
    "code === 'BracketLeft'",
    "code === 'BracketRight'",
    'else if (!mod && !e.altKey && !isEditableTarget(e.target) && !isAnyModalOpen())',
    'if (e.altKey && !mod && !isAnyModalOpen())',
    'function focusCurrentViewSearch()',
    'function toggleQuickTheme()',
    'if (e.ctrlKey || e.metaKey || e.altKey) return;',
    // The Help key cards (welcome page, features/help/pages/start.js) are part of the renderer source.
    'help-key-settings',
    'help-key-theme',
    'help-key-sync',
    'help-key-new-task',
  ]) {
    assert.equal(appJs.includes(snippet), true, `Missing app.js shortcut handler snippet: ${snippet}`);
  }

  // 4. macOS Application Menu View accelerators match workspace order + Help & Sync All
  const menu = require('../../src/main/topbar.js').buildApplicationMenuTemplate().flatMap((m) => m.submenu);
  const views = require('../../src/shared/views.js').VIEWS;
  for (const v of views) assert.ok(menu.some((i) => i.accelerator === v.accelerator), `Missing menu accelerator ${v.accelerator}`);
  assert.ok(menu.some((i) => i.label === 'Sync All' && i.accelerator === 'CmdOrCtrl+Shift+S'));
  assert.equal(topbarJs.includes('shortcuts.resolveBindings'), true);
});


