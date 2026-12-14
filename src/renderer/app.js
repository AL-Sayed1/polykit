(() => {
  const polykit = window.polykit;
  const $ = (id) => document.getElementById(id);

  const state = {
    view: 'dashboard',
    moodleTab: 'courses',
    moodleAuth: false,
    scheduleLinked: false,
    // Set by addons that connect a campus portal (sidebar account card wording).
    campusLinked: false,
    campusLinkedLabel: '',
    user: null,
    campusUser: '',
    settings: null,
    dashboard: null,
    quizzes: [],
    notifications: null,
    assignments: [],
    courses: [],
    allCourses: [],
    courseWorkspaceTabById: new Map(),
    favouriteCourseIds: new Set(),
    inboxMode: 'messages',
    inboxSearch: '',
    selectedConversationId: null,
    grades: null,
    selectedGradesCourseId: 'all',
    announcements: [],
    classSchedule: null,
    attendance: null,
    academics: null,
    classScheduleSource: '',
    selectedAssignId: null,
    selectedCourseId: null,
    courseContentsById: new Map(),
    materialIndexLoading: false,
    materialIndexLoaded: false,
    quizFilter: 'all',
    mcpConfig: null,
    moodleUpdates: [],
    moodleUpdatesSeenAt: Number(localStorage.getItem('polykit_updates_seen_at') || 0) || 0,
    moodleBadges: [],
    friendSchedule: (() => {
      try {
        const raw = JSON.parse(localStorage.getItem('polykit_friend_sched') || 'null');
        return raw && Array.isArray(raw.blocks) ? raw : null;
      } catch {
        return null;
      }
    })(),

    // Pins, Tasks & Calendar Integrations
    pinnedIds: [],
    todos: [],
    outlook: { mode: 'desktop', icsFeedUrl: '', feedIntervalMinutes: 30, lastFeedSyncAt: null },
    importedCalendars: [],
    icsSubscriptions: [],
    calendarEvents: [],

    // Interactive Calendar Page
    calViewMode: window.PolyKitPrefs.get(window.PolyKitPrefs.KEYS.calMode) || 'month',
    calCursorDate: new Date(),
    calSelectedDate: '',
    calLayers: (() => {
      try {
        const parsed = window.PolyKitPrefs.getJSON(window.PolyKitPrefs.KEYS.calLayers, null);
        if (parsed && typeof parsed === 'object') {
          return {
            tasks: parsed.tasks !== false,
            schedule: parsed.schedule !== false,
            moodle: parsed.moodle !== false,
            ics: parsed.ics !== false,
            // Addon layers keep their on/off choice too (src/renderer/core/addonSlots.js).
            ...Object.fromEntries(Object.entries(parsed).filter(([k, v]) => k.startsWith('addon:') && typeof v === 'boolean')),
          };
        }
      } catch {
        // ignore
      }
      return { tasks: true, schedule: true, moodle: true, ics: true };
    })(),
    calSubColor: '#58B2BA',
    taskFilter: 'active',
    taskSearch: '',
    taskDueFilter: 'all',
    taskPriorityFilter: 'all',
    taskSourceFilter: 'all',
    editingTaskId: null,
    newTaskLinkedDeckIds: new Set(),
    editTaskLinkedDeckIds: new Set(),
    stagedFilesByAssign: new Map(),
    onlineTextByAssign: new Map(),
    pendingSubmitAssignId: null,

    // Study Hub & Offline Vault
    studyDecks: [],
    selectedDeckId: null,
    selectedDeck: null,
    editingDeckId: null,
    editingCardId: null,
    editingCardDeckId: null,
    studyScope: 'all',
    studyCourseFilter: '',
    studyTagFilter: '',
    selectedMultiDeckIds: new Set(),
    studyCombineMode: false,
    studyHubStats: null,
    studyQueueCards: [],
    studyQueueMeta: null,
    studyQueueMode: 'due',
    studyInitialized: false,
    studyNeedsRefresh: false,
    studyMode: 'practice',
    studyTypeFilters: new Set(),
    studyTypeMenuOpen: false,
    studyDecksExpanded: false,
    studyCombineHadSelection: false,
    studyFullscreen: false,
    arcadeFullscreen: false,
    selectedBankCardKeys: new Set(),
    studyQueueIndex: 0,
    studyOrder: [],
    practiceRevealed: false,
    practicePreview: null,
    practiceSuggestedRating: null,
    practiceSessionReviews: 0,
    studySessionCorrect: 0,
    studySessionTotal: 0,
    studySessionAnswered: new Map(),
    examOrder: [],
    examIndex: 0,
    examAnswers: new Map(),
    examFlagged: new Set(),
    examSelfGrades: new Map(),
    examSyncedIds: new Set(),
    examCalcInstances: new Map(),
    examSubmittedAt: null,
    examViewingAttempt: null,
    examActiveAttemptId: null,
    examSubmitted: false,
    kipCustomTab: 'wardrobe',
    kipCustomSpeech: '',
    kipCustomChanged: false,
    kipCustomPokeFace: null,
    pendingExamConfirmAction: null,
    studyScopeKey: '',
    companionQuipIndex: 0,
    stale: new Set(), // data shown from the saved copy that still needs one refetch
    companionLastLevel: null,
    companionSceneKey: '',
    companionRenderedMood: '',
    companionTempMood: '',
    companionTempMoodUntil: 0,
    pendingKipLevelUp: null,
    companionCustom: window.PolyKitCompanion ? window.PolyKitCompanion.loadKipCustomization(99) : { phosphorTheme: 'amber', accessories: {}, windowScene: 'auto', arcadeFlair: 'classic' },
    companionClassTargetTs: null,
    companionExamTargetTs: null,
    companionUi: window.PolyKitCompanion ? window.PolyKitCompanion.loadUiState() : { vibe: 'study', lampOn: true, weather: 'rain', speakerOn: true, pokeFace: null, pokeStreak: 0, dialStep: 0 },
    companionActiveSpeech: '',
    companionSpeechOverrideUntil: 0,
    companionLastCtx: null,
    companionLastMood: 'due_study',
    lastSyncedAt: 0,
    pomodoro: {
      active: false,
      paused: false,
      phase: 'focus', // 'focus' | 'short_break' | 'long_break'
      cycle: 1,
      completedToday: 0,
      remainingSec: 25 * 60,
      totalSec: 25 * 60,
      endTs: 0,
      label: '',
      justCompletedUntil: 0,
      breakGameUnlocked: false,
      assignedBreakGameId: null,
      config: {
        focus_minutes: 25,
        short_break_minutes: 5,
        long_break_minutes: 15,
        cycles_before_long_break: 4,
        alert_sound: 'marimba',
        alert_volume: 80,
        desktop_notification: true,
        auto_start_break: true,
        auto_start_focus: false,
      },
    },
    examStartedAt: 0,
    examElapsedSec: 0,
    examTimerId: null,
    examReviewFilter: 'all',
    vaultStatus: { courses: {}, totalFiles: 0, courseList: [], totalBytes: 0, filesDir: '', defaultDir: '', isCustomDir: false },
    bbbRooms: [],
    courseTeachersByCourseId: new Map(),
    courseSectionHtmlCache: new Map(),
    pendingCourseForumId: 0,
    pendingCourseForumCmid: 0,
    activeCourseContext: null,
  };

  const IS_MAC = polykit?.platform === 'darwin';
  const OS_LABEL = IS_MAC ? 'MACOS' : polykit?.platform === 'linux' ? 'LINUX' : 'WINDOWS';
  const MOD_KEY = IS_MAC ? '⌘' : 'Ctrl';

  const Keys = window.PolyKitShortcutState;

  function fmtShortcut(parts) {
    return Keys.labelForToken(parts.join('+'));
  }

  // A static token shows the current keys of the action it is the default for (core/shortcutState.js).
  function formatKbdToken(token) {
    return Keys.labelForToken(token);
  }

  function applyPlatformShortcutLabels() {
    if (IS_MAC) document.body.classList.add('platform-darwin');

    // An unbound action leaves no hint behind in the toolbar.
    const hinted = (text, id) => (Keys.binding(id) ? `${text} (${Keys.label(id)})` : text);
    const tbHint = $('toolbar-cmd-k');
    if (tbHint) {
      tbHint.textContent = Keys.label('nav.spotlight');
      tbHint.classList.toggle('hidden', !Keys.binding('nav.spotlight'));
    }
    const spotBtn = $('btn-spotlight');
    if (spotBtn) spotBtn.title = hinted('Quick jump & file search', 'nav.spotlight');
    const syncBtn = $('btn-sync-all');
    if (syncBtn) syncBtn.title = hinted('Refresh & sync all portals', 'general.sync');
    const pomoBtn = $('btn-pomodoro');
    if (pomoBtn) pomoBtn.title = hinted('Pomodoro Timer', 'study.pomodoro');

    const osKicker = $('help-kbd-os-kicker');
    if (osKicker) osKicker.textContent = `KEYBOARD SHORTCUTS · ${OS_LABEL}`;

    document.querySelectorAll('[data-kbd]').forEach((el) => {
      el.textContent = formatKbdToken(el.dataset.kbd);
    });

    document.querySelectorAll('[data-shortcut]').forEach((el) => {
      el.textContent = Keys.label(el.dataset.shortcut);
    });

    document.querySelectorAll('[data-global-shortcut]').forEach((el) => {
      el.textContent = Keys.globalLabel(el.dataset.globalShortcut);
    });

    document.querySelectorAll('[data-title-tpl]').forEach((el) => {
      // Sidebar pages show the keys they really have, so a key moved in Settings or by an addon reads right.
      const viewAction = el.classList.contains('nav-btn') && el.dataset.view ? `view.${el.dataset.view}` : '';
      if (viewAction && window.PolyKitShortcuts?.getAction?.(viewAction)) {
        el.setAttribute('title', hinted(el.dataset.titleTpl.replace(/ \(\{KBD:[^}]+\}\)$/, ''), viewAction));
        return;
      }
      const rendered = el.dataset.titleTpl
        .replace(/\{MOD\}/g, MOD_KEY)
        .replace(/\{KBD:([^}]+)\}/g, (_, tok) => formatKbdToken(tok));
      el.setAttribute('title', rendered);
    });

    const zoomDesc = $('settings-zoom-desc');
    if (zoomDesc) {
      const [zIn, zOut, zReset] = ['nav.zoomIn', 'nav.zoomOut', 'nav.zoomReset'].map((id) => esc(Keys.label(id)));
      zoomDesc.innerHTML = `Scale the entire PolyKit workspace (70%–150%), or use <code class="mono">${zIn}</code> / <code class="mono">${zOut}</code> and <code class="mono">${zReset}</code> to reset.`;
    }
    const autostartDesc = $('settings-autostart-desc');
    if (autostartDesc) autostartDesc.textContent = `Launch PolyKit automatically when you log in to ${IS_MAC ? 'macOS' : polykit?.platform === 'linux' ? 'your Linux desktop' : 'Windows'}.`;
    const bgDesc = $('settings-bg-desc');
    if (bgDesc) {
      const where = IS_MAC
        ? 'running when you close or quit it (with the menu bar item on, only Quit in its menu bar menu stops it)'
        : 'running in the Windows system tray when closing the window';
      bgDesc.textContent = `Keep PolyKit ${where} so timers, MCP, and notifications continue working.`;
    }
    const vaultOpenBtn = $('btn-set-vault-open-dir');
    if (vaultOpenBtn) {
      vaultOpenBtn.textContent = `Open in ${window.PolyKitPlatform.fileManagerName()}`;
    }
  }

  function syncBackgroundSettingRow() {
    const winBgRow = $('settings-win-bg-row');
    if (!winBgRow) return;
    const plat = polykit?.platform;
    const supported = !plat || plat === 'win32' || plat === 'darwin';
    winBgRow.classList.toggle('hidden', !supported);
  }

  applyPlatformShortcutLabels();
  Keys.onChange(applyPlatformShortcutLabels);
  Keys.connect(polykit?.shortcuts);
  syncBackgroundSettingRow();

  // =========================================================================
  // UTILITIES & COURSE PALETTE
  // =========================================================================
  const COURSE_COLORS = [
    'var(--course-c0)',
    'var(--course-c1)',
    'var(--course-c2)',
    'var(--course-c3)',
    'var(--course-c4)',
    'var(--course-c5)',
  ];
  const CAL_PALETTE = [
    { bg: 'var(--course-c0-bg)', border: 'var(--course-c0)', text: 'var(--text-primary)' },
    { bg: 'var(--course-c1-bg)', border: 'var(--course-c1)', text: 'var(--text-primary)' },
    { bg: 'var(--course-c2-bg)', border: 'var(--course-c2)', text: 'var(--text-primary)' },
    { bg: 'var(--course-c3-bg)', border: 'var(--course-c3)', text: 'var(--text-primary)' },
    { bg: 'var(--course-c4-bg)', border: 'var(--course-c4)', text: 'var(--text-primary)' },
    { bg: 'var(--course-c5-bg)', border: 'var(--course-c5)', text: 'var(--text-primary)' },
  ];

  function courseColor(code) {
    const s = String(code || 'POLY').toUpperCase().replace(/[^A-Z0-9]/g, '');
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return COURSE_COLORS[h % COURSE_COLORS.length];
  }

  // Single source: src/shared/escape.js (also used by studyQuestionWidgets.js and features/*).
  function esc(str) {
    return window.PolyKitEscape.esc(str);
  }

  function safeText(val, fallback = '—') {
    if (val === null || val === undefined) return fallback;
    const s = String(val).trim();
    if (!s || s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined') return fallback;
    return s;
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  let toastTimer = null;
  function toast(msg, opts = null) {
    const el = $('toast');
    if (!el) return;
    el.classList.remove('has-action');
    if (opts && opts.actionLabel && typeof opts.onAction === 'function') {
      el.innerHTML = `<span>${esc(msg)}</span><button type="button" class="btn btn-xs btn-ghost toast-action-btn">${esc(opts.actionLabel)}</button>`;
      el.classList.add('has-action');
      const actBtn = el.querySelector('.toast-action-btn');
      if (actBtn) {
        actBtn.onclick = async () => {
          el.classList.remove('show', 'has-action');
          if (toastTimer) clearTimeout(toastTimer);
          await opts.onAction();
        };
      }
    } else {
      el.textContent = msg;
    }
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    const ms = Number(opts?.duration) > 0 ? Number(opts.duration) : (opts?.actionLabel ? 5500 : 2800);
    toastTimer = setTimeout(() => el.classList.remove('show', 'has-action'), ms);
  }

  async function copyText(text, msg = 'Copied to clipboard') {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
    }
    toast(msg);
  }

  function formatHours(h) {
    if (h === null || h === undefined) return 'No due date';
    if (h < 0) return `Overdue ${Math.abs(Math.round(h))}h`;
    if (h < 24) return `${Number(h).toFixed(1)}h left`;
    const d = Math.floor(h / 24);
    const rem = Math.round(h % 24);
    return rem > 0 ? `${d}d ${rem}h left` : `${d}d left`;
  }

  function formatQuietDays(h) {
    if (h === null || h === undefined) return 'No due date';
    const d = Math.floor(h / 24);
    return `in ${d}d`;
  }

  // NOTE: app.js historically declared formatHhmm twice; the later (calendar) body always won
  // via function-declaration hoisting. Only that effective body is kept here (Stage 8).
  function formatHhmm(hhmm) {
    const s = String(hhmm || '').trim();
    if (!/^\d{4}$/.test(s)) return s;
    return `${s.slice(0, 2)}:${s.slice(2, 4)}`;
  }

  function formatEpoch(ts) {
    if (!ts) return '—';
    const d = new Date(Number(ts) * 1000);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function statusPill(assign) {
    const st = assign.submission_status;
    if (assign.nosubmissions) return `<span class="pill pill-neutral">Info Only</span>`;
    if (!st) return `<span class="pill pill-neutral">Checking...</span>`;
    if (st.grading_status === 'graded' && st.grade) {
      return `<span class="pill pill-submitted">Graded · ${esc(st.grade)}</span>`;
    }
    if (st.status === 'submitted') {
      return `<span class="pill pill-submitted">Submitted</span>`;
    }
    if (st.status === 'draft') {
      return `<span class="pill pill-draft">Draft Saved</span>`;
    }
    const h = assign.hours_left;
    if (h !== null && h !== undefined) {
      if (h < 0) return `<span class="pill pill-urgent">Not Submitted · Overdue</span>`;
      if (h <= 48) return `<span class="pill pill-urgent">Not Submitted · ${formatHours(h)}</span>`;
      return `<span class="pill pill-neutral">Not Submitted · ${formatQuietDays(h)}</span>`;
    }
    return `<span class="pill pill-neutral">Not Submitted</span>`;
  }

  function humanStatusLabel(st) {
    if (!st) return 'Not Submitted';
    if (st.status === 'submitted') return st.is_team ? 'Submitted (Group)' : 'Submitted';
    if (st.status === 'draft') return 'Draft Saved';
    return 'Not Submitted';
  }

  // =========================================================================
  // APP CONTEXT, VIEW REGISTRY & FEATURE WIRING (Stage 8)
  // =========================================================================
  // Views come from src/shared/views.js; features (src/renderer/features/*.js) receive `ctx`
  // and reach back into app.js through ctx.api (see core/features.js for the mechanism).
  const VIEW_REGISTRY = window.PolyKitViewRegistry.createViewRegistry(window.PolyKitViews.VIEWS);
  const APP_TIMERS = window.PolyKitTimers.getTimerScope('app');
  const appCtx = window.PolyKitFeatures.createAppContext({ polykit, state, $, esc, toast, views: VIEW_REGISTRY });
  const FEAT = appCtx.features;
  const appApi = appCtx.api;
  // Today widgets (features/today/widgetRegistry.js): each Today card is an independently mountable unit.
  const TODAY_WIDGETS = window.PolyKitTodayWidgets.getRegistry('today');
  TODAY_WIDGETS.setContext(appCtx);

  // <polykit:api-bindings> — generated by scripts/refactor/extract-feature.js; do not hand-edit.
  Object.assign(appApi, {
    applyAppZoom,
    applyPlatformShortcutLabels,
    applyThemeDom,
    armOutlookFeedAutoSync,
    bindMoodleLinks,
    closeArcadeSheet,
    closePomodoroSheet,
    closeTaskCreateSheet,
    computeCompanionProgress,
    copyAssignmentAiPrompt,
    copyText,
    courseColor,
    esc,
    findAssignmentById,
    findNextUniversityClass,
    fmtShortcut,
    formatBytes,
    formatCountdownMs,
    formatEpoch,
    formatExamDuration,
    formatExamSubmittedAt,
    formatHhmm,
    formatHours,
    formatPlainTextAsHtml,
    formatPomoTime,
    formatPulseCountdown,
    getFilteredStudyCards,
    humanStatusLabel,
    hydrateMoodleImages,
    isAnyModalOpen,
    isEditableTarget,
    isPinned,
    loadAssignments,
    loadCalendarEvents,
    loadCourseMaterials,
    loadMoodleDashboard,
    loadMoodleQuizzes,
    loadSettingsView,
    loadStudyHub,
    loadTasksState,
    openDocPreview,
    openPomodoroSheet,
    openStudyScope,
    openArcadeMenu,
    openTaskCreateSheet,
    pausePomodoroTimer,
    refreshActiveStudyScope,
    refreshCourseDatalist,
    refreshHubStatsOnly,
    renderAssignMasterList,
    renderCalendarView,
    renderCourseParticipantsTab,
    renderDashboard,
    renderDashboardInstructors,
    renderDeskCompanionCard,
    renderExamResults,
    renderStudyMode,
    renderTasksView,
    resetPomodoroTimer,
    resumePomodoroTimer,
    safeText,
    sanitizeMoodleHtml,
    savePomodoroConfig,
    selectAssignment,
    sendTodoToOutlook,
    setArcadeFullscreen,
    setStudyFullscreen,
    skipPomodoroPhase,
    startExamSession,
    startPomodoroPhase,
    statusPill,
    stopExamTimer,
    switchMoodleTab,
    switchView,
    syncAllPortals,
    syncBackgroundSettingRow,
    syncPomodoroFromSettings,
    toast,
    toggleTodoCompleted,
    updateTasksBadge,
    updateZoomUiLabel,
    wireDynamicTriggers,
    wireMoodleSplitSidebar,
  });
  Object.defineProperties(appApi, {
    $: { get: () => $, enumerable: true },
    APP_TIMERS: { get: () => APP_TIMERS, enumerable: true },
    CAL_PALETTE: { get: () => CAL_PALETTE, enumerable: true },
    FEAT: { get: () => FEAT, enumerable: true },
    IS_MAC: { get: () => IS_MAC, enumerable: true },
    MOD_KEY: { get: () => MOD_KEY, enumerable: true },
    TODAY_WIDGETS: { get: () => TODAY_WIDGETS, enumerable: true },
    VIEW_REGISTRY: { get: () => VIEW_REGISTRY, enumerable: true },
    appZoomFactor: { get: () => FEAT.shell.appZoomFactor, set: (v) => { FEAT.shell.appZoomFactor = v; }, enumerable: true },
    arcadeController: { get: () => FEAT.arcadeGlue.arcadeController, set: (v) => { FEAT.arcadeGlue.arcadeController = v; }, enumerable: true },
    buildOutlookMailComposeUrl: { get: () => FEAT.todayInstructors.buildOutlookMailComposeUrl, enumerable: true },
    checkPendingKipCelebration: { get: () => FEAT.todayKipCompanion.checkPendingKipCelebration, enumerable: true },
    closeBbbRecordingsSheet: { get: () => FEAT.todayInstructors.closeBbbRecordingsSheet, enumerable: true },
    closeDocPreview: { get: () => FEAT.moodleContent.closeDocPreview, enumerable: true },
    closeExamConfirmModal: { get: () => FEAT.studyExam.closeExamConfirmModal, enumerable: true },
    closeExamHistoryModal: { get: () => FEAT.studyExamHistory.closeExamHistoryModal, enumerable: true },
    closeFriendOverlapSheet: { get: () => FEAT.todayTimetable.closeFriendOverlapSheet, enumerable: true },
    closeInstructorPopover: { get: () => FEAT.todayInstructors.closeInstructorPopover, enumerable: true },
    closeKipCustomizeModal: { get: () => FEAT.todayKipCustomize.closeKipCustomizeModal, enumerable: true },
    closeLoginSheet: { get: () => FEAT.dataLoaders.closeLoginSheet, enumerable: true },
    closeMessageUserSheet: { get: () => FEAT.moodleInbox.closeMessageUserSheet, enumerable: true },
    closeStudyDeleteConfirmModal: { get: () => FEAT.studyGuards.closeStudyDeleteConfirmModal, enumerable: true },
    closeStudyExamLinkModal: { get: () => FEAT.studyGuards.closeStudyExamLinkModal, enumerable: true },
    closeSubmitConfirmSheet: { get: () => FEAT.moodleAssignments.closeSubmitConfirmSheet, enumerable: true },
    extractDisplayName: { get: () => FEAT.dataLoaders.extractDisplayName, enumerable: true },
    getDeckExamHistoryList: { get: () => FEAT.studyExamHistory.getDeckExamHistoryList, enumerable: true },
    getExamCards: { get: () => FEAT.studyExam.getExamCards, enumerable: true },
    getLinkedActiveExamsForDeck: { get: () => FEAT.studyGuards.getLinkedActiveExamsForDeck, enumerable: true },
    initOrRenderExamMode: { get: () => FEAT.studyExam.initOrRenderExamMode, enumerable: true },
    instructorInitials: { get: () => FEAT.todayInstructors.instructorInitials, enumerable: true },
    loadAnnouncements: { get: () => FEAT.moodleAnnouncements.loadAnnouncements, enumerable: true },
    loadChecklistPanel: { get: () => FEAT.moodleActivities.loadChecklistPanel, enumerable: true },
    loadChoicePanel: { get: () => FEAT.moodleActivities.loadChoicePanel, enumerable: true },
    loadFeedbackPanel: { get: () => FEAT.moodleActivities.loadFeedbackPanel, enumerable: true },
    loadGrades: { get: () => FEAT.moodleGrades.loadGrades, enumerable: true },
    loadInboxTab: { get: () => FEAT.moodleInbox.loadInboxTab, enumerable: true },
    loadOublogPanel: { get: () => FEAT.moodleActivities.loadOublogPanel, enumerable: true },
    loadRecentUpdates: { get: () => FEAT.todayMoodleUpdates.loadRecentUpdates, enumerable: true },
    loadUserBadges: { get: () => FEAT.todayKipCompanion.loadUserBadges, enumerable: true },
    openExamHistoryModal: { get: () => FEAT.studyExamHistory.openExamHistoryModal, enumerable: true },
    openInstructorPopover: { get: () => FEAT.todayInstructors.openInstructorPopover, enumerable: true },
    openKipCustomizeModal: { get: () => FEAT.todayKipCustomize.openKipCustomizeModal, enumerable: true },
    openQuizBankPicker: { get: () => FEAT.studyQuizImport.openQuizBankPicker, enumerable: true },
    openSpotlight: { get: () => FEAT.spotlight.openSpotlight, enumerable: true },
    openStudyCardModal: { get: () => FEAT.studyCardEditor.openStudyCardModal, enumerable: true },
    openStudyDeleteConfirmModal: { get: () => FEAT.studyGuards.openStudyDeleteConfirmModal, enumerable: true },
    openStudyExamLinkModal: { get: () => FEAT.studyGuards.openStudyExamLinkModal, enumerable: true },
    polykit: { get: () => polykit, enumerable: true },
    pushTopbarSummary: { get: () => FEAT.dataLoaders.pushTopbarSummary, enumerable: true },
    renderCourseForumsTab: { get: () => FEAT.moodleAnnouncements.renderCourseForumsTab, enumerable: true },
    renderCourseGradesTab: { get: () => FEAT.moodleGrades.renderCourseGradesTab, enumerable: true },
    renderCoursesList: { get: () => FEAT.moodleCourses.renderCoursesList, enumerable: true },
    renderDashboardTodos: { get: () => FEAT.todayQuickTasks.renderDashboardTodos, enumerable: true },
    renderExamHistoryBar: { get: () => FEAT.studyExamHistory.renderExamHistoryBar, enumerable: true },
    renderExamQuestion: { get: () => FEAT.studyExam.renderExamQuestion, enumerable: true },
    renderFriendOverlapBar: { get: () => FEAT.todayTimetable.renderFriendOverlapBar, enumerable: true },
    renderQuestionnairePanel: { get: () => FEAT.moodleActivities.renderQuestionnairePanel, enumerable: true },
    renderQuizzesTab: { get: () => FEAT.moodleQuizzes.renderQuizzesTab, enumerable: true },
    renderSettingsCalendarIntegrations: { get: () => FEAT.settings.renderSettingsCalendarIntegrations, enumerable: true },
    renderStudyBankList: { get: () => FEAT.studyDecks.renderStudyBankList, enumerable: true },
    renderStudyPractice: { get: () => FEAT.studyPractice.renderStudyPractice, enumerable: true },
    renderUpdatesList: { get: () => FEAT.todayMoodleUpdates.renderUpdatesList, enumerable: true },
    resetStudySessionStats: { get: () => FEAT.studyPractice.resetStudySessionStats, enumerable: true },
    resolveCourseInstructors: { get: () => FEAT.todayInstructors.resolveCourseInstructors, enumerable: true },
    setSidebarCollapsed: { get: () => FEAT.shell.setSidebarCollapsed, enumerable: true },
    setTheme: { get: () => FEAT.shell.setTheme, enumerable: true },
    state: { get: () => state, enumerable: true },
    syncExamHistoryButtons: { get: () => FEAT.studyExamHistory.syncExamHistoryButtons, enumerable: true },
    togglePinAssignment: { get: () => FEAT.todayCore.togglePinAssignment, enumerable: true },
    toggleQuickTheme: { get: () => FEAT.spotlight.toggleQuickTheme, enumerable: true },
    toggleSidebar: { get: () => FEAT.shell.toggleSidebar, enumerable: true },
    triggerManualSync: { get: () => FEAT.dataLoaders.triggerManualSync, enumerable: true },
  });
  // </polykit:api-bindings>

  // =========================================================================
  // DYNAMIC MOUSE-RESIZABLE & COLLAPSIBLE SIDEBAR
  // =========================================================================
  // Extracted to src/renderer/features/shell.js (Stage 12). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('shell', appCtx);
  function updateZoomUiLabel() {
    return FEAT.shell.updateZoomUiLabel.apply(this, arguments);
  }
  function applyAppZoom() {
    return FEAT.shell.applyAppZoom.apply(this, arguments);
  }
  function applyThemeDom() {
    return FEAT.shell.applyThemeDom.apply(this, arguments);
  }
  function switchView() {
    return FEAT.shell.switchView.apply(this, arguments);
  }

  // =========================================================================
  // INTERFACE ZOOM CONTROL (ELECTRON ZOOM + SETTINGS)
  // =========================================================================
  // Extracted to src/renderer/features/shell.js (Stage 12); runs with "DYNAMIC MOUSE-RESIZABLE & COLLAPSIBLE SIDEBAR".

  // =========================================================================
  // THEME & WINDOW CONTROLS
  // =========================================================================
  // Extracted to src/renderer/features/shell.js (Stage 12); runs with "DYNAMIC MOUSE-RESIZABLE & COLLAPSIBLE SIDEBAR".

  // =========================================================================
  // NAVIGATION
  // =========================================================================
  // Extracted to src/renderer/features/shell.js (Stage 12); runs with "DYNAMIC MOUSE-RESIZABLE & COLLAPSIBLE SIDEBAR".

  // =========================================================================
  // AUTH & PORTAL HYDRATION
  // =========================================================================
  // Extracted to src/renderer/features/dataLoaders.js (Stage 12). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('dataLoaders', appCtx);
  function updateGreeting() {
    return FEAT.dataLoaders.updateGreeting.apply(this, arguments);
  }
  function loadTasksState() {
    return FEAT.dataLoaders.loadTasksState.apply(this, arguments);
  }
  function updateTasksBadge() {
    return FEAT.dataLoaders.updateTasksBadge.apply(this, arguments);
  }
  function armHourlyAutoSync() {
    return FEAT.dataLoaders.armHourlyAutoSync.apply(this, arguments);
  }
  function syncAllPortals() {
    return FEAT.dataLoaders.syncAllPortals.apply(this, arguments);
  }
  function loadMoodleDashboard() {
    return FEAT.dataLoaders.loadMoodleDashboard.apply(this, arguments);
  }
  function loadMoodleQuizzes() {
    return FEAT.dataLoaders.loadMoodleQuizzes.apply(this, arguments);
  }
  function findNextUniversityClass() {
    return FEAT.dataLoaders.findNextUniversityClass.apply(this, arguments);
  }
  function formatCountdownMs() {
    return FEAT.dataLoaders.formatCountdownMs.apply(this, arguments);
  }
  function formatPulseCountdown() {
    return FEAT.dataLoaders.formatPulseCountdown.apply(this, arguments);
  }

  // =========================================================================
  // DATA LOADERS (MOODLE & CLASS SCHEDULE)
  // =========================================================================
  // Extracted to src/renderer/features/dataLoaders.js (Stage 12); runs with "AUTH & PORTAL HYDRATION".

  // =========================================================================
  // TODAY: DASHBOARD CORE (WIDGET LOOP, PINNING HELPERS, DYNAMIC TRIGGERS)
  // =========================================================================
  // Extracted to src/renderer/features/today/index.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayCore', appCtx);
  function isPinned() {
    return FEAT.todayCore.isPinned.apply(this, arguments);
  }
  function findAssignmentById() {
    return FEAT.todayCore.findAssignmentById.apply(this, arguments);
  }
  function renderDashboard() {
    return FEAT.todayCore.renderDashboard.apply(this, arguments);
  }
  function wireDynamicTriggers() {
    return FEAT.todayCore.wireDynamicTriggers.apply(this, arguments);
  }

  // =========================================================================
  // TODAY WIDGET: GREETING & DATE
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/greeting.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayGreeting', appCtx);

  // =========================================================================
  // TODAY WIDGET: CONNECT BANNERS
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/connectBanners.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayConnectBanners', appCtx);

  // =========================================================================
  // TODAY WIDGET: STAT CARDS
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/statCards.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayStatCards', appCtx);

  // =========================================================================
  // TODAY WIDGET: UP NEXT SPOTLIGHT HERO
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/spotlightHero.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todaySpotlightHero', appCtx);

  // =========================================================================
  // TODAY WIDGET: PINNED ASSIGNMENTS STRIP
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/pinnedStrip.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayPinnedStrip', appCtx);

  // =========================================================================
  // TODAY: INSTRUCTOR CARDS, OUTLOOK COMPOSE & LIVE CLASS / RECORDINGS DRAWER
  // =========================================================================
  // Extracted to src/renderer/features/today/instructors.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayInstructors', appCtx);
  function renderDashboardInstructors() {
    return FEAT.todayInstructors.renderDashboardInstructors.apply(this, arguments);
  }

  // =========================================================================
  // TODAY WIDGET: UNIVERSITY TIMETABLE (PNG EXPORT, FRIEND OVERLAP, INSTRUCTORS STRIP)
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/timetable.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayTimetable', appCtx);

  // =========================================================================
  // TODAY WIDGET: QUICK TASKS
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/quickTasks.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayQuickTasks', appCtx);

  // =========================================================================
  // TODAY WIDGET: UPCOMING DEADLINES & QUIZZES
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/deadlines.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayDeadlines', appCtx);

  // =========================================================================
  // TODAY WIDGET: ANNOUNCEMENTS
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/announcements.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayAnnouncements', appCtx);

  // =========================================================================
  // TODAY WIDGET: MOODLE UPDATES
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/moodleUpdates.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayMoodleUpdates', appCtx);

  // =========================================================================
  // TODAY WIDGET: KIP COMPANION (SCENE, SPEECH, XP ROW, CELEBRATIONS, PULSE TILES)
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/kipCompanion.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayKipCompanion', appCtx);
  function computeCompanionProgress() {
    return FEAT.todayKipCompanion.computeCompanionProgress.apply(this, arguments);
  }
  function renderDeskCompanionCard() {
    return FEAT.todayKipCompanion.renderDeskCompanionCard.apply(this, arguments);
  }

  // =========================================================================
  // TODAY: KIP CUSTOMIZE SHEET (PHOSPHOR, ACCESSORIES, WINDOW SCENE)
  // =========================================================================
  // Extracted to src/renderer/features/today/kipCustomize.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayKipCustomize', appCtx);

  // =========================================================================
  // TODAY WIDGET: MILESTONES
  // =========================================================================
  // Extracted to src/renderer/features/today/widgets/milestones.js (Stage 15). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('todayMilestones', appCtx);

  // Today bento grid: places the cards above from the saved layout (runs after every widget is registered).
  window.PolyKitFeatures.create('todayBento', appCtx);
  window.PolyKitFeatures.create('todayKipPet', appCtx);

  // =========================================================================
  // HELP & GUIDE: PRODUCT SHOWCASE, PLAYBOOKS & FEATURE DIRECTORY
  // =========================================================================
  // Extracted to src/renderer/features/help.js (Stage 9). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('help', appCtx);

  // =========================================================================
  // TASKS VIEW (SEARCH, MULTI-FILTERS & READ-ONLY CALENDAR PREVIEW)
  // =========================================================================
  // Extracted to src/renderer/features/tasks.js (Stage 10). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('tasks', appCtx);
  function refreshCourseDatalist() {
    return FEAT.tasks.refreshCourseDatalist.apply(this, arguments);
  }
  function toggleTodoCompleted() {
    return FEAT.tasks.toggleTodoCompleted.apply(this, arguments);
  }
  function sendTodoToOutlook() {
    return FEAT.tasks.sendTodoToOutlook.apply(this, arguments);
  }
  function renderTasksView() {
    return FEAT.tasks.renderTasksView.apply(this, arguments);
  }
  function loadCalendarEvents() {
    return FEAT.tasks.loadCalendarEvents.apply(this, arguments);
  }
  function openTaskCreateSheet() {
    return FEAT.tasks.openTaskCreateSheet.apply(this, arguments);
  }
  function closeTaskCreateSheet() {
    return FEAT.tasks.closeTaskCreateSheet.apply(this, arguments);
  }

  // =========================================================================
  // INTERACTIVE CALENDAR PAGE
  // =========================================================================
  // Extracted to src/renderer/features/calendar.js (Stage 10). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('calendar', appCtx);
  function renderCalendarView() {
    return FEAT.calendar.renderCalendarView.apply(this, arguments);
  }
  function armOutlookFeedAutoSync() {
    return FEAT.calendar.armOutlookFeedAutoSync.apply(this, arguments);
  }

  // =========================================================================
  // MOODLE HUB (PINNING + DIRECT IN-APP SUBMISSION + 6 TABS)
  // =========================================================================
  // Extracted to src/renderer/features/moodle/layout.js (Stage 13). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('moodleLayout', appCtx);
  function wireMoodleSplitSidebar() {
    return FEAT.moodleLayout.wireMoodleSplitSidebar.apply(this, arguments);
  }
  function switchMoodleTab() {
    return FEAT.moodleLayout.switchMoodleTab.apply(this, arguments);
  }

  // =========================================================================
  // MOODLE HUB: RICH CONTENT (SANITIZER, VIDEO EMBEDS, LINKS, IMAGES) & DOCUMENT PREVIEW
  // =========================================================================
  // Extracted to src/renderer/features/moodle/content.js (Stage 13). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('moodleContent', appCtx);
  function formatPlainTextAsHtml() {
    return FEAT.moodleContent.formatPlainTextAsHtml.apply(this, arguments);
  }
  function sanitizeMoodleHtml() {
    return FEAT.moodleContent.sanitizeMoodleHtml.apply(this, arguments);
  }
  function bindMoodleLinks() {
    return FEAT.moodleContent.bindMoodleLinks.apply(this, arguments);
  }
  function hydrateMoodleImages() {
    return FEAT.moodleContent.hydrateMoodleImages.apply(this, arguments);
  }
  function openDocPreview() {
    return FEAT.moodleContent.openDocPreview.apply(this, arguments);
  }

  // =========================================================================
  // MOODLE HUB: DIRECT MESSAGES, INBOX & COURSE PARTICIPANTS
  // =========================================================================
  // Extracted to src/renderer/features/moodle/inbox.js (Stage 13). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('moodleInbox', appCtx);
  function renderCourseParticipantsTab() {
    return FEAT.moodleInbox.renderCourseParticipantsTab.apply(this, arguments);
  }

  // =========================================================================
  // MOODLE HUB: ASSIGNMENTS & GUARDED DIRECT SUBMISSION
  // =========================================================================
  // Extracted to src/renderer/features/moodle/assignments.js (Stage 13). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('moodleAssignments', appCtx);
  function copyAssignmentAiPrompt() {
    return FEAT.moodleAssignments.copyAssignmentAiPrompt.apply(this, arguments);
  }
  function loadAssignments() {
    return FEAT.moodleAssignments.loadAssignments.apply(this, arguments);
  }
  function renderAssignMasterList() {
    return FEAT.moodleAssignments.renderAssignMasterList.apply(this, arguments);
  }
  function selectAssignment() {
    return FEAT.moodleAssignments.selectAssignment.apply(this, arguments);
  }

  // =========================================================================
  // MOODLE HUB: COURSES, STARRING & COURSE WORKSPACE
  // =========================================================================
  // Extracted to src/renderer/features/moodle/courses.js (Stage 13). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('moodleCourses', appCtx);
  function loadCourseMaterials() {
    return FEAT.moodleCourses.loadCourseMaterials.apply(this, arguments);
  }

  // =========================================================================
  // MOODLE HUB: INLINE ACTIVITY PANELS (CHOICE, FEEDBACK, QUESTIONNAIRE, CHECKLIST, OU BLOG)
  // =========================================================================
  // Extracted to src/renderer/features/moodle/activities.js (Stage 13). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('moodleActivities', appCtx);

  // =========================================================================
  // MOODLE HUB: COURSE FORUMS & ANNOUNCEMENTS
  // =========================================================================
  // Extracted to src/renderer/features/moodle/announcements.js (Stage 13). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('moodleAnnouncements', appCtx);

  // =========================================================================
  // MOODLE HUB: QUIZZES
  // =========================================================================
  // Extracted to src/renderer/features/moodle/quizzes.js (Stage 13). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('moodleQuizzes', appCtx);

  // =========================================================================
  // MOODLE HUB: GRADES
  // =========================================================================
  // Extracted to src/renderer/features/moodle/grades.js (Stage 13). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('moodleGrades', appCtx);

  // =========================================================================
  // IDE (MCP) & NOTIFICATIONS
  // =========================================================================
  // Extracted to src/renderer/features/ide.js (Stage 9). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('ide', appCtx);

  // =========================================================================
  // SETTINGS VIEW
  // =========================================================================
  // Extracted to src/renderer/features/settings.js (Stage 12). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('settings', appCtx);
  window.PolyKitFeatures.create('settingsShortcuts', appCtx);
  window.PolyKitFeatures.create('settingsLayout', appCtx);
  function loadSettingsView() {
    return FEAT.settings.loadSettingsView.apply(this, arguments);
  }
  function renderSettingsOfflineVault() {
    return FEAT.settings.renderSettingsOfflineVault.apply(this, arguments);
  }

  // =========================================================================
  // CUSTOMIZABLE POMODORO FOCUS TIMER & TOPBAR RING
  // =========================================================================
  // Extracted to src/renderer/features/pomodoro.js (Stage 11). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('pomodoro', appCtx);
  function syncPomodoroFromSettings() {
    return FEAT.pomodoro.syncPomodoroFromSettings.apply(this, arguments);
  }
  function formatPomoTime() {
    return FEAT.pomodoro.formatPomoTime.apply(this, arguments);
  }
  function applyPomodoroSettings() {
    return FEAT.pomodoro.applyPomodoroSettings.apply(this, arguments);
  }
  function savePomodoroConfig() {
    return FEAT.pomodoro.savePomodoroConfig.apply(this, arguments);
  }
  function startPomodoroPhase() {
    return FEAT.pomodoro.startPomodoroPhase.apply(this, arguments);
  }
  function pausePomodoroTimer() {
    return FEAT.pomodoro.pausePomodoroTimer.apply(this, arguments);
  }
  function resumePomodoroTimer() {
    return FEAT.pomodoro.resumePomodoroTimer.apply(this, arguments);
  }
  function skipPomodoroPhase() {
    return FEAT.pomodoro.skipPomodoroPhase.apply(this, arguments);
  }
  function resetPomodoroTimer() {
    return FEAT.pomodoro.resetPomodoroTimer.apply(this, arguments);
  }
  function openPomodoroSheet() {
    return FEAT.pomodoro.openPomodoroSheet.apply(this, arguments);
  }
  function closePomodoroSheet() {
    return FEAT.pomodoro.closePomodoroSheet.apply(this, arguments);
  }

  // =========================================================================
  // KIP'S POMODORO BREAK ARCADE & FREE-PLAY MENU
  // =========================================================================
  // Extracted to src/renderer/features/arcadeGlue.js (Stage 11). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('arcadeGlue', appCtx);
  function setArcadeFullscreen() {
    return FEAT.arcadeGlue.setArcadeFullscreen.apply(this, arguments);
  }
  function closeArcadeSheet() {
    return FEAT.arcadeGlue.closeArcadeSheet.apply(this, arguments);
  }
  function openArcadeMenu() {
    return FEAT.arcadeGlue.openArcadeMenu.apply(this, arguments);
  }

  // =========================================================================
  // SPOTLIGHT COMMAND PALETTE (Cmd/Ctrl + K) & SIDEBAR SHORTCUT (Cmd/Ctrl + \)
  // =========================================================================
  // Extracted to src/renderer/features/spotlight.js (Stage 11). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('spotlight', appCtx);
  window.PolyKitFeatures.create('shortcutDispatcher', appCtx);
  function isEditableTarget() {
    return FEAT.spotlight.isEditableTarget.apply(this, arguments);
  }
  function isAnyModalOpen() {
    return FEAT.spotlight.isAnyModalOpen.apply(this, arguments);
  }

  // =========================================================================
  // PHASE B: STUDY HUB & MULTI-TYPE QUESTION BANKS
  // =========================================================================
  // Extracted to src/renderer/features/study/hub.js (Stage 14). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('studyHub', appCtx);
  window.PolyKitFeatures.create('notebook', appCtx);
  function getFilteredStudyCards() {
    return FEAT.studyHub.getFilteredStudyCards.apply(this, arguments);
  }
  function refreshHubStatsOnly() {
    return FEAT.studyHub.refreshHubStatsOnly.apply(this, arguments);
  }
  function loadStudyHub() {
    return FEAT.studyHub.loadStudyHub.apply(this, arguments);
  }
  function refreshActiveStudyScope() {
    return FEAT.studyHub.refreshActiveStudyScope.apply(this, arguments);
  }
  function openStudyScope() {
    return FEAT.studyHub.openStudyScope.apply(this, arguments);
  }
  function setStudyFullscreen() {
    return FEAT.studyHub.setStudyFullscreen.apply(this, arguments);
  }
  function renderStudyMode() {
    return FEAT.studyHub.renderStudyMode.apply(this, arguments);
  }

  // =========================================================================
  // STUDY HUB: PRACTICE QUEUE & FSRS RATINGS
  // =========================================================================
  // Extracted to src/renderer/features/study/practice.js (Stage 14). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('studyPractice', appCtx);

  // =========================================================================
  // EXAM MODE (TIMED, NO FEEDBACK UNTIL FINAL SUBMIT)
  // =========================================================================
  // Extracted to src/renderer/features/study/exam.js (Stage 14). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('studyExam', appCtx);
  function stopExamTimer() {
    return FEAT.studyExam.stopExamTimer.apply(this, arguments);
  }
  function formatExamDuration() {
    return FEAT.studyExam.formatExamDuration.apply(this, arguments);
  }
  function formatExamSubmittedAt() {
    return FEAT.studyExam.formatExamSubmittedAt.apply(this, arguments);
  }
  function startExamSession() {
    return FEAT.studyExam.startExamSession.apply(this, arguments);
  }
  function renderExamResults() {
    return FEAT.studyExam.renderExamResults.apply(this, arguments);
  }

  // =========================================================================
  // EXAM MODE: 3-ATTEMPT HISTORY BAR & MODAL
  // =========================================================================
  // Extracted to src/renderer/features/study/examHistory.js (Stage 14). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('studyExamHistory', appCtx);

  // =========================================================================
  // STUDY HUB: DECKS, MERGE, REMINDERS, QUESTION BANK & AI POPULATE PROMPT
  // =========================================================================
  // Extracted to src/renderer/features/study/decks.js (Stage 14). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('studyDecks', appCtx);

  // =========================================================================
  // STUDY HUB: QUIZ BANK PICKER (MOODLE QUIZ IMPORT)
  // =========================================================================
  // Extracted to src/renderer/features/study/quizImport.js (Stage 14). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('studyQuizImport', appCtx);

  // =========================================================================
  // STUDY HUB: CARD EDITOR (MULTI-TYPE CARD CREATOR)
  // =========================================================================
  // Extracted to src/renderer/features/study/cardEditor.js (Stage 14). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('studyCardEditor', appCtx);

  // =========================================================================
  // STUDY HUB: TYPE-TO-CONFIRM DELETE & EXAM PRIORITY LINK FLOW
  // =========================================================================
  // Extracted to src/renderer/features/study/guards.js (Stage 14). The factory runs HERE so the
  // moved top-level wiring keeps its original order; hoisted stubs keep existing call sites unchanged.
  window.PolyKitFeatures.create('studyGuards', appCtx);

  // =========================================================================
  // BOOTSTRAP
  // =========================================================================
  async function bootstrap() {
    await window.PolyKitCompanionStorage.hydrate(polykit?.companion).catch(() => false);
    if (window.PolyKitCompanion) {
      state.companionCustom = window.PolyKitCompanion.loadKipCustomization(99);
      state.companionUi = window.PolyKitCompanion.loadUiState();
    }
    window.PolyKitSettingsTimetable?.attach(appCtx);
    window.PolyKitSettingsAddons?.attach(appCtx);
    window.PolyKitSettingsUpdates?.attach(appCtx);
    window.PolyKitSettingsStudy?.attach(appCtx);
    window.PolyKitSettingsMaintenance?.attach(appCtx);
    window.PolyKitSettingsBackup?.attach(appCtx);
    window.PolyKitOpenFiles?.attach(appCtx);
    // Addons load before the Today grid so their widgets, views and login methods are in place.
    if (window.PolyKitAddons) await window.PolyKitAddons.load(appCtx).catch(() => null);
    await FEAT.todayBento.init();
    updateGreeting();
    await window.PolyKitSettingsMaintenance?.openStartPage();
    // Files opened from the file manager wait until Today and every import are ready.
    window.PolyKitOpenFiles?.start().catch(() => {});
    if (polykit?.vault?.status) {
      polykit.vault.status().then((vs) => {
        if (vs?.success) state.vaultStatus = vs;
      }).catch(() => {});
    }
    if (polykit?.vault?.onUpdated) {
      polykit.vault.onUpdated((payload) => {
        if (payload?.status) {
          state.vaultStatus = payload.status;
          if (state.view === 'moodle' && state.moodleTab === 'courses' && state.selectedCourseId) {
            loadCourseMaterials(state.selectedCourseId, null, false);
          }
          if (state.view === 'settings') {
            renderSettingsOfflineVault();
          }
        }
      });
    }
    if (polykit?.moodle?.onWebSessionUpdated) {
      polykit.moodle.onWebSessionUpdated((info) => {
        const wsBody = $('course-ws-body');
        if (
          info?.cmid &&
          state.view === 'moodle' &&
          state.moodleTab === 'courses' &&
          wsBody &&
          typeof wsBody._refreshWebActivity === 'function'
        ) {
          wsBody._refreshWebActivity(Number(info.cmid), info.modname);
        }
      });
    }
    if (polykit?.theme?.get) {
      const initialTheme = await polykit.theme.get();
      applyThemeDom(initialTheme);
    }
    if (FEAT.shell.appZoomFactor !== 1) {
      applyAppZoom(FEAT.shell.appZoomFactor, false);
    } else {
      updateZoomUiLabel(1);
    }
    await syncAllPortals(false);
    armHourlyAutoSync();
  }

  bootstrap();
})();
