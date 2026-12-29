// PolyKit renderer feature: Calendar. A month, a week or the coming 30 days, with the chosen day beside it. What is on a
// day comes from calendar/items.js, how it looks from calendar/views.js, and the Calendars button is calendar/calendars.js.
// Tasks open in the same panel, and move and finish the same way, as on the Tasks page.
(function attachPolyKitFeatureCalendar(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../core/features.js');
  const factory = pkRegistry.define('calendar', function createCalendarFeature(appCtx) {
  const appApi = appCtx.api;
  const { polykit, $, state, APP_TIMERS } = appApi;
  const Plan = pkRoot.PolyKitTaskPlan;
  const Views = pkRoot.PolyKitCalendarViews;
  const Rows = pkRoot.PolyKitTaskRows;
  const CS = pkRoot.PolyKitClassSchedule;
  const AGENDA_DAYS = 30;
  const LINE = 21; // one item in a month's day, and
  const NUMBER = 30; // the room its number takes
  const { model, calendarItems, rowApi, planFor, openTask, openTaskDraftSheet } = appCtx.features.tasks;
  function toast() { return appApi.toast.apply(this, arguments); }
  function loadCalendarEvents() { return appApi.loadCalendarEvents.apply(this, arguments); }

  const toDate = (day) => new Date(`${day}T12:00:00`);
  const toLocalDateKey = (d) => (Number.isNaN(new Date(d).getTime()) ? '' : Plan.dayOf(d));
  const startOfWeek = (day) => Plan.dayOf(CS.startOfWeek(toDate(day)));
  const holiday = (day) => CS.holidayOn(state.classSchedule, toDate(day))?.name || '';
  const today = () => Plan.dayOf(Date.now());
  const chosen = () => state.calSelectedDate || (state.calSelectedDate = today());
  const cursor = () => Plan.dayOf(state.calCursorDate instanceof Date ? state.calCursorDate : Date.now());

  /** What the month widget on Today reads. */
  const collectCalendarItemsForRange = (start, end) => calendarItems.between(Plan.dayOf(start), Plan.dayOf(end));

  let shown = []; // the items on the page; data-cal-at is an index into it
  let dayItems = []; // and those of the chosen day

  /* ------------------------------------------------------------ drawing */

  const short = (day, opts = {}) => toDate(day).toLocaleDateString([], { day: 'numeric', month: 'short', ...opts });

  /** The days on the page and what stands above them. */
  function range() {
    const at = cursor();
    if (state.calViewMode === 'week') {
      const from = startOfWeek(at);
      const days = Array.from({ length: 7 }, (_, i) => Plan.addDays(from, i));
      return { days, title: `${short(from)} – ${short(days[6], { year: 'numeric' })}`, note: CS.weekLabel(state.classSchedule, toDate(days[3])) };
    }
    if (state.calViewMode === 'agenda') {
      return { days: Array.from({ length: AGENDA_DAYS }, (_, i) => Plan.addDays(at, i)), title: at === today() ? 'Next 30 days' : `From ${short(at)}`, note: `${short(at)} – ${short(Plan.addDays(at, AGENDA_DAYS - 1))}` };
    }
    return { days: Views.monthDays(at, startOfWeek), title: toDate(at).toLocaleDateString([], { month: 'long', year: 'numeric' }), note: '' };
  }

  const taskRow = (it) => Rows.html(model.find(it.todoId), { courseColor: appApi.courseColor });

  let room = 0;
  const roomIn = (stage, weeks) => Math.max(1, Math.floor((Math.max(stage.clientHeight - 30, weeks * 84) / weeks - NUMBER) / LINE));

  function renderCalendarView() {
    const stage = $('cal-main-stage');
    if (!stage || state.view !== 'calendar') return;
    const mode = state.calViewMode;
    const { days, title, note } = range();
    $('view-calendar').dataset.mode = mode;
    $('cal-period-title').textContent = title;
    $('cal-period-note').textContent = note || new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    for (const b of pkRoot.document.querySelectorAll('#cal-view-mode button')) {
      const on = b.dataset.calMode === mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    $('cal-today-btn').disabled = days.includes(today()) && chosen() === today() && (mode !== 'month' || cursor().slice(0, 7) === today().slice(0, 7));

    shown = calendarItems.between(days[0], days.at(-1));
    const base = { items: shown, today: today(), chosen: chosen(), holiday };
    const kept = keepPlace(stage);
    if (mode === 'week') stage.innerHTML = Views.week({ ...base, days });
    else if (mode === 'agenda') stage.innerHTML = Views.agenda({ ...base, taskRow });
    else {
      room = roomIn(stage, days.length / 7);
      stage.innerHTML = Views.month({ ...base, days, cursor: cursor(), room });
    }
    kept();
    renderDay();
    model.follow();
  }

  /** The page is drawn again after every change: the scroll and the keyboard stay where they were. */
  function keepPlace(stage) {
    const body = stage.querySelector('.pk-cp-week-body');
    const top = body?.scrollTop;
    const el = pkRoot.document.activeElement;
    const day = stage.contains(el) && el.matches('.pk-cp-cell') ? el.dataset.calDay : '';
    const row = stage.contains(el) ? el.closest('[data-task-id]')?.dataset.taskId : '';
    return () => {
      const now = stage.querySelector('.pk-cp-week-body');
      if (now) now.scrollTop = top ?? Math.max(0, (8 - Number(now.querySelector('[data-cal-from]').dataset.calFrom)) * 48 - 8);
      if (day) stage.querySelector(`.pk-cp-cell[data-cal-day="${chosen()}"]`)?.focus({ preventScroll: true });
      else if (row) stage.querySelector(`[data-task-id="${CSS.escape(row)}"]`)?.focus({ preventScroll: true });
    };
  }

  /** The chosen day: what is on it, then what there is to do. */
  function renderDay() {
    const day = chosen();
    const list = $('cal-day-list');
    const label = holiday(day) || CS.weekLabel(state.classSchedule, toDate(day));
    const away = Plan.daysBetween(today(), day);
    $('cal-day-title').textContent = { 0: 'Today', 1: 'Tomorrow', '-1': 'Yesterday' }[away] || toDate(day).toLocaleDateString([], { weekday: 'long' });
    $('cal-day-note').textContent = [toDate(day).toLocaleDateString([], { day: 'numeric', month: 'long' }), label].filter(Boolean).join(' · ');
    dayItems = calendarItems.between(day, day);
    const events = dayItems.map((it, i) => [it, i]).filter(([it]) => !it.todoId);
    const tasks = dayItems.filter((it) => it.todoId);
    list.innerHTML = [
      events.length ? `<div class="pk-cp-events">${events.map(([it, i]) => Views.eventRow(it, i)).join('')}</div>` : '',
      tasks.length ? `<div class="pk-task-card" role="list" aria-label="Tasks on this day">${tasks.map(taskRow).join('')}</div>` : '',
      dayItems.length ? '' : '<p class="pk-cp-free">Nothing on this day.</p>',
    ].join('');
    const first = list.querySelector('.pk-task');
    if (first) first.tabIndex = 0;
  }

  /* ------------------------------------------------------------ going around */

  function choose(day, { move = false } = {}) {
    state.calSelectedDate = day;
    if (move) state.calCursorDate = toDate(day);
    renderCalendarView();
  }

  function step(by) {
    const d = toDate(cursor());
    if (state.calViewMode === 'month') {
      d.setDate(1);
      d.setMonth(d.getMonth() + by);
    } else d.setDate(d.getDate() + by * (state.calViewMode === 'week' ? 7 : AGENDA_DAYS));
    state.calCursorDate = d;
    // The chosen day comes along, so what is beside the page is always on it.
    const { days } = range();
    const inside = state.calViewMode === 'month' ? days.filter((x) => x.slice(0, 7) === Plan.dayOf(d).slice(0, 7)) : days;
    if (!inside.includes(chosen())) state.calSelectedDate = inside.includes(today()) ? today() : inside[0];
    renderCalendarView();
  }

  $('cal-prev-btn').addEventListener('click', () => step(-1));
  $('cal-next-btn').addEventListener('click', () => step(1));
  $('cal-today-btn').addEventListener('click', () => choose(today(), { move: true }));

  function persistCalendarPrefs() {
    const { prefs } = appCtx;
    prefs.set(prefs.KEYS.calMode, state.calViewMode);
    prefs.setJSON(prefs.KEYS.calLayers, state.calLayers);
  }

  pkRoot.PolyKitPagePreferences?.onTake('calendar.view', (mode) => {
    state.calViewMode = ['month', 'week', 'agenda'].includes(mode) ? mode : 'month';
    renderCalendarView();
  });
  pkRoot.PolyKitPagePreferences?.onTake('calendar.layers', (layers) => {
    for (const key of Object.keys(state.calLayers)) delete state.calLayers[key];
    Object.assign(state.calLayers, { tasks: true, schedule: true, ics: true }, layers);
    renderCalendarView();
  });

  $('cal-view-mode').addEventListener('click', (e) => {
    const mode = e.target.closest('[data-cal-mode]')?.dataset.calMode;
    if (!mode) return;
    state.calViewMode = mode;
    state.calCursorDate = toDate(mode === 'agenda' && chosen() < today() ? today() : chosen());
    persistCalendarPrefs();
    renderCalendarView();
  });

  const sources = pkRoot.PolyKitCalendarSources.create({
    button: $('btn-cal-sources'),
    appApi,
    loadEvents: loadCalendarEvents,
    onChange: () => {
      persistCalendarPrefs();
      renderCalendarView();
    },
  });
  pkRoot.PolyKitAddonSlots?.onChange?.((what) => {
    if (what === 'calendarLayers' && state.view === 'calendar') renderCalendarView();
  });

  /* ------------------------------------------------------------ what is on the page answers */

  function openItem(it) {
    if (it.todoId) openTask(it.todoId);
    else if (it.itemId && pkRoot.PolyKitAddonSlots?.courseworkOpenItem?.({ providerId: it.providerId, kind: it.itemKind, id: it.itemId })) return;
    else if (it.url) polykit.window.openExternal(it.url);
    else if (it.view && appCtx.views.has(it.view)) appApi.switchView(it.view);
  }

  /** A task picked up on its due day gets another due date; one picked up on its planned day, another day to do it. */
  function drop(id, day, el) {
    const task = model.find(id);
    const planned = el.classList.contains('is-plan') || (el.closest('#cal-day-list') && task?.planDate === chosen());
    if (!task || (planned ? task.planDate : task.dueDate) === day) return;
    if (planned || task.coursework || !task.dueDate) planFor([id], task.dueDate === day ? '' : day);
    else model.moveDue(id, day);
  }
  const newTask = (dueDate, dueTime = '') => openTaskDraftSheet({ dueDate, dueTime });

  const stage = $('cal-main-stage');
  Rows.wire(stage, rowApi); // the agenda's rows, and a right-click on any task
  pkRoot.PolyKitTaskChecklist.wire(stage, { find: model.find, save: rowApi.saveSteps, redraw: renderCalendarView });
  pkRoot.PolyKitTaskDrag.from(stage);
  pkRoot.PolyKitTaskDrag.onto(stage, drop);
  stage.addEventListener('click', (e) => {
    const at = e.target.closest('[data-cal-at]');
    const day = e.target.closest('[data-cal-day]')?.dataset.calDay;
    if (at) {
      const it = shown[Number(at.dataset.calAt)];
      if (day) state.calSelectedDate = day;
      if (!it.todoId) {
        if (state.calViewMode === 'agenda') openItem(it);
        else choose(day);
      } else renderCalendarView(); // the row or chip itself opens the task
    } else if (day && !e.target.closest('.pk-task')) {
      if (state.calViewMode === 'agenda') return;
      choose(day);
    }
  });
  stage.addEventListener('dblclick', (e) => {
    const day = e.target.closest('[data-cal-day]');
    if (!day || e.target.closest('[data-cal-at], .pk-task') || state.calViewMode === 'agenda') return;
    const { calFrom, calDay } = day.dataset;
    const hour = calFrom === undefined ? -1 : Number(calFrom) + Math.floor((e.clientY - day.getBoundingClientRect().top) / 48);
    newTask(calDay, hour >= 0 && hour < 24 ? `${String(hour).padStart(2, '0')}:00` : '');
  });
  stage.addEventListener('keydown', (e) => {
    if (!e.target.matches('.pk-cp-cell') || e.ctrlKey || e.metaKey || e.altKey) return;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!by && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation(); // on a day the arrows go from day to day, not from month to month
    if (!by) return $('cal-add-input').focus();
    const next = Plan.addDays(e.target.dataset.calDay, by);
    return choose(next, { move: next.slice(0, 7) !== cursor().slice(0, 7) });
  });

  const dayList = $('cal-day-list');
  Rows.wire(dayList, rowApi);
  pkRoot.PolyKitTaskChecklist.wire(dayList, { find: model.find, save: rowApi.saveSteps, redraw: renderDay });
  pkRoot.PolyKitTaskDrag.from(dayList);
  dayList.addEventListener('click', (e) => {
    const at = e.target.closest('[data-cal-at]');
    if (at) openItem(dayItems[Number(at.dataset.calAt)]);
  });

  pkRoot.PolyKitTaskQuickAdd.mount({
    form: $('cal-add'),
    input: $('cal-add-input'),
    said: $('cal-add-said'),
    courses: model.spokenCourses,
    defaults: () => ({ dueDate: chosen() }),
    add: async (fields) => {
      const res = await model.add(fields);
      if (res?.success && res.todo.dueDate !== chosen() && res.todo.planDate !== chosen()) toast(`Added for ${pkRoot.PolyKitDueDate.label({ dueDate: res.todo.dueDate || res.todo.planDate })}`);
      return res?.success;
    },
    details: (fields) => openTaskDraftSheet(fields),
  });
  $('btn-cal-new-task').addEventListener('click', () => newTask(chosen()));

  // The month shows as many lines as there is room for: a bigger or smaller window draws it again.
  if (pkRoot.ResizeObserver) {
    new pkRoot.ResizeObserver(() => {
      if (state.view === 'calendar' && state.calViewMode === 'month' && roomIn(stage, range().days.length / 7) !== room) renderCalendarView();
    }).observe(stage);
  }

  appCtx.views.registerView({ id: 'calendar', onShow: () => renderCalendarView() });

  // Feeds keep refreshing while the page is hidden, so this timer lives in the app's own scope.
  let outlookFeedTimer = null;
  function armOutlookFeedAutoSync() {
    if (outlookFeedTimer) {
      APP_TIMERS.clearInterval(outlookFeedTimer);
      outlookFeedTimer = null;
    }
    const mins = Number(state.outlook?.feedIntervalMinutes);
    const hasAnyFeed = (state.icsSubscriptions || []).some((s) => s.enabled !== false);
    if (!hasAnyFeed || !Number.isFinite(mins) || mins <= 0) return;
    outlookFeedTimer = APP_TIMERS.setInterval(() => {
      loadCalendarEvents(true);
    }, mins * 60 * 1000);
  }

  return {
    renderCalendarView,
    armOutlookFeedAutoSync,
    collectCalendarItemsForRange,
    toLocalDateKey,
    addCalendarLink: sources.addLink,
  };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'calendar', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
