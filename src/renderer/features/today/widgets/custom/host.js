// Today widget: AI-built widgets. Approved code runs in <iframe sandbox="allow-scripts"> loaded from
// polykit-widget://, with data and actions only through the bridge. Never add allow-same-origin.
(function attachPolyKitWidgetHost(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;

  const PUSH_MS = 2000;
  const THEME_TOKENS = [
    '--bg-canvas', '--bg-card', '--bg-card-subtle', '--bg-elevated', '--bg-input', '--bg-hover',
    '--text-primary', '--text-secondary', '--text-tertiary', '--border-hairline', '--border-strong',
    '--accent', '--accent-hover', '--accent-soft', '--accent-on', '--ai', '--ai-soft',
    '--green', '--green-soft', '--amber', '--amber-soft', '--red', '--red-soft',
    '--font-sans', '--font-mono', '--font-display',
  ];
  const instances = new Map(); // instance id -> { bridge, frame, watchdog, pushTimer }

  const themeName = () => (root.document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');

  function themeMessage() {
    const style = root.getComputedStyle(root.document.documentElement);
    const tokens = {};
    for (const name of THEME_TOKENS) tokens[name] = style.getPropertyValue(name).trim();
    return { type: 'theme', theme: themeName(), tokens };
  }

  function randomChannel() {
    const bytes = root.crypto.getRandomValues(new Uint8Array(16));
    return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function dataSources(w) {
    const { state, features } = w;
    const slots = root.PolyKitAddonSlots;
    const legacyAssignments = state.assignments || [];
    const seenAssign = new Set(legacyAssignments.map((a) => String(a.id)));
    const assignments = [
      ...legacyAssignments,
      ...(slots?.courseworkData?.('assignments') || []).filter((a) => !seenAssign.has(String(a.id))),
    ];
    const legacyQuizzes = state.quizzes || [];
    const seenQuiz = new Set(legacyQuizzes.map((q) => String(q.id)));
    const quizzes = [
      ...legacyQuizzes,
      ...(slots?.courseworkData?.('assessments') || []).filter((q) => !seenQuiz.has(String(q.id))),
    ];
    const legacyCourses = (state.allCourses?.length ? state.allCourses : state.courses || [])
      .map((c) => ({ ...c, isfavourite: c.isfavourite || state.favouriteCourseIds.has(Number(c.id)) }));
    const seenCourse = new Set(legacyCourses.map((c) => String(c.id)));
    const courses = [
      ...legacyCourses,
      ...(slots?.courseworkData?.('courses') || []).filter((c) => !seenCourse.has(String(c.id))),
    ];
    const legacyGrades = Array.isArray(state.grades) ? state.grades : [];
    const seenGrade = new Set(legacyGrades.map((g) => String(g.course_id ?? g.courseId ?? '')));
    const grades = [
      ...legacyGrades,
      ...(slots?.courseworkData?.('grades') || []).filter((g) => !seenGrade.has(String(g.courseId))),
    ];
    return {
      assignments,
      dashboard: state.dashboard,
      quizzes,
      classSchedule: state.classSchedule,
      todos: state.todos,
      studyHubStats: state.studyHubStats,
      studyDecks: state.studyDecks,
      pomodoro: state.pomodoro,
      kip: features.todayKipCompanion?.computeCompanionProgress(),
      courses,
      grades,
    };
  }

  async function getData(w, scope) {
    if (scope === 'grades' && !w.state.grades && w.state.moodleAuth && w.polykit?.moodle?.grades) {
      const res = await w.polykit.moodle.grades(false).catch(() => null);
      if (res?.grades) w.state.grades = res.grades;
    }
    return root.PolyKitWidgetScopes.buildScope(scope, await dataSources(w));
  }

  // Everything a widget can make PolyKit do. Arguments are checked against the app's own data.
  async function runAction(w, record, name, arg) {
    // Only in response to a click or key press inside this widget: it cannot move the user around by
    // itself, or ride on a click made elsewhere in PolyKit.
    const focused = w.root.ownerDocument.activeElement === instances.get(w.instanceId)?.frame;
    if (!focused || (root.navigator.userActivation && !root.navigator.userActivation.isActive)) {
      throw new Error('Actions must start from a user click');
    }
    const { state, features, polykit } = w;
    const title = record.title;
    if (name === 'navigate') {
      if (!root.PolyKitWidgetPackage.NAVIGABLE_VIEWS.includes(arg)) throw new Error('Unknown page');
      features.shell.switchView(arg);
    } else if (name === 'open-deck') {
      const decks = state.studyHubStats?.decks || state.studyDecks || [];
      if (!decks.some((d) => d.id === arg)) throw new Error('Unknown deck');
      features.shell.switchView('study');
      await features.studyHub.loadStudyHub();
      await features.studyHub.openStudyScope({ scope: 'deck', deckId: arg, mode: 'practice' });
    } else if (name === 'open-task') {
      if (!state.todos.some((t) => t.id === arg)) throw new Error('Unknown task');
      state.editingTaskId = arg;
      features.shell.switchView('tasks');
      features.tasks.renderTasksView();
    } else if (name === 'open-course') {
      const idStr = String(arg ?? '').trim();
      const cwCourse = (root.PolyKitAddonSlots?.courseworkData?.('courses') || [])
        .find((c) => String(c.id) === idStr || c.key === idStr);
      if (cwCourse && root.PolyKitAddonSlots?.courseworkOpenItem?.({ providerId: cwCourse.providerId, kind: 'courses', id: cwCourse.id })) {
        return true;
      }
      const id = Number(arg);
      const courses = state.allCourses?.length ? state.allCourses : state.courses || [];
      if (!courses.some((c) => Number(c.id) === id)) throw new Error('Unknown course');
      const hub = root.PolyKitAddonSlots?.getCapability?.('coursework-hub');
      if (hub?.openItem) hub.openItem({ kind: 'courses', id });
      else if (hub?.showTab) hub.showTab('courses');
      else throw new Error('No LMS addon available');
    } else if (name === 'start-pomodoro') {
      if (!(record.confirmedActions || []).includes(name)) {
        const ok = await root.PolyKitSheet.confirm({
          title: 'Start a focus timer?',
          text: `The widget "${title}" wants to start a Pomodoro. It will not ask again for this widget.`,
          confirmLabel: 'Start timer',
        });
        if (!ok) throw new Error('The user declined');
        const res = await polykit.dashboard.confirmWidgetAction({ id: record.id, action: name });
        if (res?.success) record.confirmedActions = res.widget.confirmedActions;
      }
      if (!state.pomodoro.active) features.pomodoro.startPomodoroPhase('focus');
    } else if (name === 'open-url') {
      let url;
      try {
        url = new URL(String(arg));
      } catch {
        throw new Error('Not a web address');
      }
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Only https links can be opened');
      const ok = await root.PolyKitSheet.confirm({
        title: 'Open this link in your browser?',
        text: `The widget "${title}" wants to open: ${url.href.slice(0, 600)}`,
        confirmLabel: 'Open link',
      });
      if (!ok) throw new Error('The user declined');
      await polykit.window.openExternal(url.href);
    } else {
      throw new Error('Unknown action');
    }
    return true;
  }

  function teardown(w) {
    const live = instances.get(w.instanceId);
    if (!live) return;
    instances.delete(w.instanceId);
    live.watchdog.stop();
    if (live.pushTimer !== null) w.timers.clearInterval(live.pushTimer);
    if (live.refreshTimer !== null) w.timers.clearInterval(live.refreshTimer);
    live.frame.remove();
  }

  // Running widgets fill their slot with no PolyKit chrome; approval and error states look like a card.
  // An unapproved widget's cell grows with the approval card instead of clipping it.
  function chrome(w, { live, approved }) {
    w.root.classList.toggle('card', !live);
    w.root.classList.toggle('pk-ai-live', live);
    w.root.parentElement?.classList.toggle('pk-fill', approved);
  }

  function message(body, text, buttonLabel, onClick, signal) {
    const doc = body.ownerDocument;
    const box = doc.createElement('div');
    box.className = 'pk-consent';
    const p = doc.createElement('p');
    p.className = 'pk-consent-intro';
    p.textContent = text;
    box.appendChild(p);
    if (buttonLabel) {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-sm';
      b.textContent = buttonLabel;
      b.addEventListener('click', onClick, { signal });
      box.appendChild(b);
    }
    body.replaceChildren(box);
  }

  // Re-sends subscribed data and tells the widget to reload what it fetched.
  function refresh(live) {
    live.bridge.push(true);
    live.bridge.send({ type: 'refresh' });
  }

  function startTimers(w, record) {
    const live = instances.get(w.instanceId);
    if (!live || live.pushTimer !== null) return false;
    live.watchdog.start();
    live.pushTimer = w.timers.setInterval(() => live.bridge.push(), PUSH_MS);
    if (record.refreshSeconds > 0) {
      live.refreshTimer = w.timers.setInterval(() => refresh(live), record.refreshSeconds * 1000);
    }
    return true;
  }

  function stopTimers(w) {
    const live = instances.get(w.instanceId);
    if (!live || live.pushTimer === null) return;
    live.watchdog.stop();
    w.timers.clearInterval(live.pushTimer);
    live.pushTimer = null;
    if (live.refreshTimer !== null) w.timers.clearInterval(live.refreshTimer);
    live.refreshTimer = null;
  }

  function run(w, record) {
    teardown(w);
    const body = w.root.querySelector('.pk-ai-body');
    const channel = randomChannel();
    const frame = w.root.ownerDocument.createElement('iframe');
    frame.className = 'pk-ai-frame';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.title = record.title;
    // One origin per widget, so each gets its own process (see src/main/widgetProtocol.js).
    frame.src = `polykit-widget://w-${record.id}/?c=${channel}&theme=${themeName()}&v=${encodeURIComponent(record.updatedAt || '')}`;

    const watchdog = root.PolyKitWidgetWatchdog.createWatchdog({
      timers: w.timers,
      isVisible: () => w.state.view === 'dashboard' && !w.root.ownerDocument.hidden && frame.offsetParent !== null,
      ping: () => bridge.send({ type: 'ping' }),
      onDead: () => stopWidget('This widget stopped responding.'),
    });
    const bridge = root.PolyKitWidgetBridge.createBridge({
      channel,
      scopes: record.approvedScopes || [],
      actions: record.approvedActions || [],
      domains: record.approvedDomains || [],
      getData: (scope) => getData(w, scope),
      runAction: (name, arg) => runAction(w, record, name, arg),
      fetchUrl: async (url) => {
        const res = await w.polykit.dashboard.widgetFetch({ id: record.id, url });
        if (!res?.success) throw new Error(res?.message || 'The request failed');
        return res;
      },
      // The frame has an opaque origin, so '*' is the only possible target; it is addressed by window.
      post: (data) => frame.contentWindow?.postMessage(data, '*'),
      onReady: () => bridge.send(themeMessage()),
      onBeat: () => watchdog.beat(),
      onFlood: () => stopWidget('This widget sent too many messages, so it was stopped.'),
    });
    function stopWidget(text) {
      teardown(w);
      chrome(w, { live: false, approved: true });
      message(body, text, 'Reload widget', () => run(w, record), w.signal);
    }
    instances.set(w.instanceId, { bridge, frame, watchdog, pushTimer: null, refreshTimer: null });
    chrome(w, { live: true, approved: true });
    body.replaceChildren(frame);
    if (w.state.view === 'dashboard') startTimers(w, record);
  }

  function show(w) {
    const record = w.config.record;
    const body = w.root.querySelector('.pk-ai-body');
    if (!record) {
      chrome(w, { live: false, approved: false });
      message(body, 'This widget is no longer available.');
      return;
    }
    if (record.approved) {
      run(w, record);
      return;
    }
    teardown(w);
    chrome(w, { live: false, approved: false });
    root.PolyKitWidgetConsent.render(body, record, {
      signal: w.signal,
      loadSource: async () => (await w.polykit.dashboard.getWidgetSource(record.id))?.html,
      onAllow: async (shareData) => {
        const res = await w.polykit.dashboard.approveWidget({ id: record.id, expectedRevision: record.revision, shareData });
        if (!res?.success) w.toast(res?.conflict ? 'The widget just changed. Review it again.' : res?.message || 'Could not approve the widget');
        await w.features.todayBento.syncAiWidgets();
      },
      onDelete: async () => {
        const ok = await root.PolyKitSheet.confirm({ title: `Remove "${record.title}"?`, text: 'The widget and its code are deleted. This cannot be undone.', confirmLabel: 'Remove', danger: true });
        if (!ok) return;
        await w.polykit.dashboard.removeWidget(record.id);
        await w.features.todayBento.syncAiWidgets();
      },
    });
  }

  TODAY_WIDGETS.registerWidget({
    id: 'ai-widget',
    title: 'Custom widget',
    order: 170,
    multiple: true,
    fill: true,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 2, h: 2 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-ai-widget';
      card.innerHTML = '<div class="pk-ai-body"></div>';
      return card;
    },
    mount(el, w) {
      root.addEventListener('message', (event) => {
        const live = instances.get(w.instanceId);
        if (!live || event.source !== live.frame.contentWindow) return;
        live.bridge.handle(event.data);
      }, { signal: w.signal });
      const themeObserver = new MutationObserver(() => instances.get(w.instanceId)?.bridge.send(themeMessage()));
      themeObserver.observe(root.document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-pk-theme', 'style'] });
      w.signal.addEventListener('abort', () => themeObserver.disconnect());
      show(w);
    },
    update: (_data, w) => { instances.get(w.instanceId)?.bridge.push(); },
    onShow(w) {
      if (!w.config.record) return;
      const resumed = startTimers(w, w.config.record);
      const live = instances.get(w.instanceId);
      if (live && resumed) refresh(live);
    },
    onHide: (w) => stopTimers(w),
    unmount: (w) => teardown(w),
  });
})(typeof window !== 'undefined' ? window : globalThis);
