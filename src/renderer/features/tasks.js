// PolyKit renderer feature: Tasks. The page: a line to add with, the coming week, and what there is to do in sections, or
// what is done. Rows, the panel, the filter and the rest are in features/tasks/; every change goes through model.js.
(function attachPolyKitFeatureTasks(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../core/features.js');
  const factory = pkRegistry.define('tasks', function createTasksFeature(appCtx) {
  const appApi = appCtx.api;
  const { polykit, $, state } = appApi;
  const Plan = pkRoot.PolyKitTaskPlan;
  const Due = pkRoot.PolyKitDueDate;
  const Rows = pkRoot.PolyKitTaskRows;
  const Filter = pkRoot.PolyKitTaskFilter;
  const Checklist = pkRoot.PolyKitTaskChecklist;
  const CLOSED = appCtx.prefs.KEYS.tasksClosed; // which sections the person folded away
  function esc() { return appApi.esc.apply(this, arguments); }
  function toast() { return appApi.toast.apply(this, arguments); }
  function courseColor() { return appApi.courseColor.apply(this, arguments); }

  const model = pkRoot.PolyKitTaskModel.create({ appApi, onChanged: redrawTasks });
  const calendarItems = pkRoot.PolyKitCalendarItems.create({ state, tasks: model.all, formatHhmm: appApi.formatHhmm, safeText: appApi.safeText });
  const closed = new Set(appCtx.prefs.getJSON(CLOSED, []));
  pkRoot.PolyKitPagePreferences?.onTake('tasks.finished', (ids) => {
    closed.clear();
    for (const id of Array.isArray(ids) ? ids : []) closed.add(id);
    if (state.view === 'tasks') renderTasksView();
  });
  let chosenDay = ''; // a day of the strip: only its tasks are shown
  let fresh = ''; // the task just added, marked for a moment

  /** The course codes a text field elsewhere suggests (Settings). */
  function refreshCourseDatalist() {
    $('task-course-suggestions').innerHTML = model.courses().map(({ code }) => `<option value="${esc(code)}"></option>`).join('');
  }

  /** Every place that shows tasks, after any change. */
  function redrawTasks() {
    appApi.updateTasksBadge();
    if (state.view === 'dashboard') appApi.renderDashboard(); // the tasks, Kip and the "due" numbers
    else {
      appApi.renderDashboardTodos();
      appApi.renderDeskCompanionCard();
    }
    if (state.view === 'tasks') renderTasksView();
    if (state.view === 'calendar') appCtx.features.calendar?.renderCalendarView?.();
    if (state.view === 'study' && appCtx.features.notebook?.section() === 'overview') appCtx.features.notebookOverview.render(); // its exams
    panel?.refresh();
  }

  // Several at once (features/tasks/select.js). Every delete goes through it, so all of them can be undone.
  const selection = pkRoot.PolyKitTaskSelect.create({ appApi, model, onChanged: redrawTasks });

  /* ------------------------------------------------------------ what a row can do */

  /** Buttons addons add to a task (core/addonSlots.js). when(task) can hide one. */
  function addonActions(task) {
    const copy = () => structuredClone(task);
    return (pkRoot.PolyKitAddonSlots?.taskActions?.() || []).filter((a) => {
      try {
        return typeof a.when !== 'function' || a.when(copy());
      } catch {
        return false;
      }
    }).map((a) => ({
      key: a.key,
      label: a.label,
      run: () => Promise.resolve().then(() => a.run(copy())).catch((err) => {
        console.error(`[addons] ${a.addonId} task action:`, err);
        toast(`${a.label} did not work: ${err?.message || err}`);
      }),
    }));
  }

  /** Plans tasks for a day. A day after the due date is allowed, and said. */
  async function planFor(ids, day) {
    const late = model.findMany(ids).filter((t) => day && t.dueDate && day > t.dueDate && !t.coursework);
    await model.plan(ids, day);
    if (late.length !== 1 || late[0].repeat) return;
    const [task] = late;
    toast(`That is after it is due (${Due.label(task)})`, { actionLabel: 'Move the due date', onAction: () => model.change(model.find(task.id)?.id || task.id, { dueDate: day }) });
  }

  async function saveSteps(task, steps) {
    const res = await model.change(task.id, { steps }, task.virtual ? {} : { expectedRevision: task.rev || 0 });
    if (!res?.success) { // it changed elsewhere: show how it is now
      await appApi.loadTasksState();
      redrawTasks();
    }
  }

  async function duplicate(task) {
    const { title, notes, dueDate, dueTime, courseCode, priority, isExam, linkedDeckIds, planDate, reminders, links } = task;
    const steps = (task.steps || []).map((s) => ({ text: s.text, done: false }));
    const res = await model.add({ title, notes, dueDate, dueTime, courseCode, priority, isExam, linkedDeckIds, planDate, reminders, links, steps });
    if (res?.success) panel.open(res.todo.id, { focus: true });
  }

  const rowApi = {
    model,
    find: model.find,
    setDone: model.setDone,
    change: model.change,
    plan: planFor,
    remove: (ids) => selection.remove(ids),
    open: (id, opts) => openTask(id, opts),
    sendOut: sendTodoToOutlook,
    saveSteps,
    addonActions,
    duplicate,
    redraw: () => redrawTasks(),
  };
  const panel = pkRoot.PolyKitTaskPanel.create({ appApi, features: appCtx.features, model, rowApi, remove: rowApi.remove });
  panel.onToggle = () => {
    for (const el of pkRoot.document.querySelectorAll('.pk-task.is-open')) el.classList.remove('is-open');
    const id = panel.openId();
    if (id) for (const el of pkRoot.document.querySelectorAll(`.pk-task[data-task-id="${CSS.escape(id)}"]`)) el.classList.add('is-open');
  };
  panel.onAdded = (todo) => showAdded(todo.id);

  /** Opens a task in the panel, over whichever page is shown. False when there is no such task. */
  function openTask(id, opts) {
    return panel.open(id, opts);
  }

  /** Opens the task of an assignment or quiz, for the page of the addon that brought it. False when no course has it. */
  function openWork(ref) {
    const task = model.findWork(ref);
    return Boolean(task && panel.open(task.id));
  }

  /* ------------------------------------------------------------ the page */

  const filter = Filter.create({
    button: $('btn-tasks-filter'),
    chips: $('tasks-filter-chips'),
    prefs: appCtx.prefs,
    courses: model.courses,
    tasks: () => model.all().filter((t) => Boolean(t.completed) === (state.taskFilter === 'completed')),
    onChange: () => renderTasksView(),
  });

  const rowsHtml = (tasks, opts = {}) => tasks.map((t) => Rows.html(t, { courseColor, current: t.id === panel.openId(), ...opts })).join('');

  function sectionHtml({ id, label, tasks, action = '', note = '', open = !closed.has(id) }) {
    return `
      <section class="pk-task-section is-${id}" data-section="${id}">
        <header>
          <button type="button" class="pk-task-fold" data-fold="${id}" aria-expanded="${open}">${pkRoot.PolyKitIcons.svg('down', 14)}<h2>${esc(label)}</h2><small>${tasks.length || ''}</small></button>
          ${action}
        </header>
        ${open ? `<div class="pk-task-card" role="list" aria-label="${esc(label)}">${tasks.length ? rowsHtml(tasks) : `<p class="pk-task-none">${esc(note)}</p>`}</div>` : ''}
      </section>`;
  }

  /** Finished tasks by when they were finished. */
  function doneSections(tasks) {
    const today = Plan.dayOf(Date.now());
    const groups = [['done-today', 'Today', []], ['done-yesterday', 'Yesterday', []], ['done-week', 'Last 7 days', []], ['done-earlier', 'Earlier', []]];
    const at = (t) => t.completedAt || t.updatedAt || '';
    for (const t of [...tasks].sort((a, b) => at(b).localeCompare(at(a)))) {
      const days = t.completedAt ? Plan.daysBetween(Plan.dayOf(t.completedAt), today) : 99;
      groups[days <= 0 ? 0 : days === 1 ? 1 : days < 7 ? 2 : 3][2].push(t);
    }
    return groups.filter(([, , list]) => list.length).map(([id, label, list]) => ({ id, label, tasks: list }));
  }

  const EXAMPLES = ['Lab report friday 5pm', 'Read chapter 4, do tomorrow', 'Gym every monday 6pm', 'Call the library, remind me at 4pm'];
  function emptyHtml(done, filtered, any) {
    const say = (name, title, text, more = '') => `<div class="pk-task-empty">${pkRoot.PolyKitIcons.svg(name, 26)}<b>${title}</b><p>${text}</p>${more}</div>`;
    if (filtered) return say('search', 'No tasks match', 'Try other words, or clear the filter.', '<button type="button" class="btn btn-sm" data-clear-filter>Clear search and filter</button>');
    if (done) return say('check', 'Nothing finished yet', 'What you tick off is kept here.');
    if (any) return say('sun', 'All done', 'Nothing is left to do. Add a task above when something comes up.');
    return say('task', 'What do you need to do?', 'Type it the way you would say it. PolyKit picks out the day, the time and the course.', `<div class="pk-task-examples">${EXAMPLES.map((t) => `<button type="button" data-example="${esc(t)}">${esc(t)}</button>`).join('')}</div>`);
  }

  /** The chosen day of the strip: what is on that day first, then its tasks. */
  function dayHtml(tasks, others) {
    const name = new Date(`${chosenDay}T12:00:00`).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    const events = others.filter((it) => it.dateKey === chosenDay);
    const eventRows = events.map((it) => `<div class="pk-day-event"><i class="pk-dot" style="background:${esc(it.color)}"></i><time>${esc(it.timeLabel)}</time><span>${esc(it.title)}</span><small>${esc(it.location || (it.type === 'schedule' ? it.sub : ''))}</small></div>`).join('');
    return `${events.length ? `<div class="pk-day-events" aria-label="On this day">${eventRows}</div>` : ''}
      ${sectionHtml({ id: 'day', label: name, tasks, open: true, note: 'No tasks for this day. Drag one here, or add one above.', action: '<button type="button" class="pk-quiet-link" data-show-all>Show all days</button>' })}`;
  }

  function summary(open) {
    const now = open.filter((t) => Plan.isForToday(t));
    const late = now.filter((t) => Plan.sectionOf(t) === 'overdue').length;
    const today = now.length - late;
    if (!open.length) return '';
    return [today ? `${today} for today` : 'Nothing for today', late ? `${late} overdue` : '', `${open.length} to do in all`].filter(Boolean).join(' · ');
  }

  function renderTasksView() {
    const box = $('tasks-main-list');
    if (!box) return;
    const all = model.all();
    const done = state.taskFilter === 'completed';
    const open = all.filter((t) => !t.completed);
    const filtered = Filter.isOn(filter.value);
    const today = Plan.dayOf(Date.now());
    if (chosenDay && (done || chosenDay < today || chosenDay > Plan.addDays(today, 6))) chosenDay = '';

    $('tasks-date').textContent = new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    $('tasks-summary').textContent = summary(open);
    for (const b of pkRoot.document.querySelectorAll('#tasks-filter-tabs button')) {
      const on = (b.dataset.tfilter === 'completed') === done;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    $('view-tasks').classList.toggle('is-empty', !all.length);
    $('tasks-week').hidden = done || !all.length;
    $('tasks-add').hidden = done;
    filter.draw();

    const others = calendarItems.between(today, Plan.addDays(today, 6), { withTasks: false });
    if (!$('tasks-week').hidden) pkRoot.PolyKitTaskWeek.draw($('tasks-week'), { tasks: open, items: others, chosen: chosenDay, schedule: state.classSchedule });

    const list = (done ? all.filter((t) => t.completed) : open).filter((t) => Filter.matches(t, filter.value));
    const kept = keepFocus(box);
    let shown;
    if (chosenDay) {
      shown = list.filter((t) => Plan.workDay(t) === chosenDay).sort((a, b) => Plan.compare(a, b));
      box.innerHTML = dayHtml(shown, others);
    } else if (!list.length) {
      shown = [];
      box.innerHTML = emptyHtml(done, filtered, all.length > 0);
    } else {
      const parts = done ? doneSections(list) : Plan.sections(list);
      if (!done && !filtered && !parts.some((s) => s.id === 'today')) parts.splice(parts[0]?.id === 'overdue' ? 1 : 0, 0, { id: 'today', label: 'Today', tasks: [], note: 'Nothing for today.' });
      box.innerHTML = parts.map((s) => sectionHtml({
        ...s,
        action: s.id === 'overdue' ? '<button type="button" class="pk-quiet-link" data-move-late>Do them today</button>' : '',
      })).join('');
      shown = parts.filter((s) => !closed.has(s.id)).flatMap((s) => s.tasks);
    }
    selection.sync(shown);
    const first = box.querySelector('.pk-task');
    if (first) first.tabIndex = 0; // Tab reaches the list once; the arrows go on from there
    kept();
    markFresh(box);
    model.follow();
  }

  /** The list is drawn again after every change: the keyboard stays where it was. */
  function keepFocus(box) {
    const el = pkRoot.document.activeElement;
    const row = box.contains(el) ? el.closest('[data-task-id]') : null;
    if (!row) return () => {};
    const id = row.dataset.taskId;
    const attr = [...el.attributes].find((a) => /^data-t-(toggle|open|more|plan|steps|step)$/.test(a.name));
    return () => {
      const again = box.querySelector(`[data-task-id="${CSS.escape(id)}"]`);
      if (!again) return;
      if (attr) again.querySelector(`[${attr.name}="${CSS.escape(attr.value)}"]`)?.focus({ preventScroll: true });
      else Rows.focusRow(box, id);
    };
  }

  function showAdded(id) {
    fresh = id;
    if (state.view === 'tasks') renderTasksView();
  }

  function markFresh(box) {
    if (!fresh) return;
    const row = box.querySelector(`[data-task-id="${CSS.escape(fresh)}"]`);
    fresh = '';
    if (!row) return;
    row.classList.add('is-fresh');
    row.scrollIntoView({ block: 'nearest' });
  }

  /** Adds from the line on this page, and says where the task went when it is not in sight. */
  async function addQuick(fields) {
    const res = await model.add(fields);
    if (!res?.success) return false;
    const { todo } = res;
    showAdded(todo.id);
    const where = Plan.SECTIONS.find(([id]) => id === Plan.sectionOf(todo))[1];
    const hidden = !$('tasks-main-list').querySelector(`[data-task-id="${CSS.escape(todo.id)}"]`);
    if (hidden) toast(`Added to ${where}: ${todo.title}`, { actionLabel: 'Open', onAction: () => openTask(todo.id) });
    return true;
  }

  const quick = pkRoot.PolyKitTaskQuickAdd.mount({
    form: $('tasks-add'),
    input: $('tasks-add-input'),
    said: $('tasks-add-said'),
    courses: model.spokenCourses,
    defaults: () => (chosenDay ? { dueDate: chosenDay } : {}),
    add: addQuick,
    details: (fields) => panel.openNew(fields),
  });

  /* ------------------------------------------------------------ wiring */

  $('btn-tasks-new').addEventListener('click', () => panel.openNew(chosenDay ? { dueDate: chosenDay } : null));
  const list = $('tasks-main-list');
  Rows.wire(list, { ...rowApi, select: (id) => selection.start(id) });
  Checklist.wire(list, { find: model.find, save: saveSteps, redraw: () => renderTasksView() });
  pkRoot.PolyKitTaskDrag.from(list);
  pkRoot.PolyKitTaskDrag.onto($('tasks-week'), (id, day) => planFor(selection.has(id) ? selection.ids() : [id], day));
  list.addEventListener('click', (e) => {
    const fold = e.target.closest('[data-fold]')?.dataset.fold;
    if (fold) {
      if (!closed.delete(fold)) closed.add(fold);
      appCtx.prefs.setJSON(CLOSED, [...closed]);
      renderTasksView();
      list.querySelector(`[data-fold="${fold}"]`)?.focus();
    } else if (e.target.closest('[data-move-late]')) {
      planFor(model.all().filter((t) => !t.completed && Plan.sectionOf(t) === 'overdue' && Filter.matches(t, filter.value)).map((t) => t.id), Plan.dayOf(Date.now()));
    } else if (e.target.closest('[data-clear-filter]')) clearSearch();
    else if (e.target.closest('[data-show-all]')) showDay('');
    else if (e.target.closest('[data-example]')) {
      $('tasks-add-input').value = e.target.closest('[data-example]').dataset.example;
      $('tasks-add-input').dispatchEvent(new pkRoot.Event('input'));
      quick.focus();
    }
  });

  function showDay(day) {
    chosenDay = day === chosenDay ? '' : day;
    renderTasksView();
  }
  $('tasks-week').addEventListener('click', (e) => {
    const day = e.target.closest('[data-week-day]')?.dataset.weekDay;
    if (!day) return;
    showDay(day);
    $('tasks-week').querySelector(`[data-week-day="${day}"]`)?.focus();
  });
  $('tasks-week').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const days = [...$('tasks-week').children];
    const next = step && days[days.indexOf(e.target.closest('[data-week-day]')) + step];
    if (!next) return;
    e.preventDefault();
    next.focus();
  });

  $('tasks-filter-tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-tfilter]');
    if (!tab) return;
    state.taskFilter = tab.dataset.tfilter;
    selection.clear();
    renderTasksView();
  });

  function clearSearch() {
    $('tasks-search-input').value = '';
    filter.clear();
  }
  $('tasks-search-input').addEventListener('input', (e) => {
    filter.value.words = e.target.value;
    renderTasksView();
  });
  $('tasks-search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && e.target.value) {
      e.stopPropagation();
      e.target.value = '';
      filter.value.words = '';
      renderTasksView();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      Rows.focusRow(list);
    }
  });
  $('tasks-add-input').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown') return;
    e.preventDefault();
    Rows.focusRow(list);
  });

  $('btn-tasks-more').addEventListener('click', (e) => {
    const all = model.all();
    const finished = all.filter((t) => t.completed);
    const items = [];
    if (all.length) items.push({ label: 'Select several', run: () => selection.start() });
    if (all.some((t) => !t.completed && t.dueDate)) {
      items.push({ divider: true }, { label: 'Send all to your calendar app', run: () => exportAll() }, { label: 'Save all as a calendar file (.ics)', run: () => exportAll('export') });
    }
    if (finished.length) items.push({ divider: true }, { label: `Clear ${finished.length === 1 ? 'the finished task' : `${finished.length} finished tasks`}`, danger: true, run: () => selection.remove(finished.map((t) => t.id)) });
    items.push({ divider: true }, { label: 'How tasks work', run: () => appCtx.features.help?.open('tasks') });
    pkRoot.PolyKitMenu.open({ anchor: e.currentTarget, label: 'More for tasks', items });
  });

  /* ------------------------------------------------------------ changes from outside this window */

  // An AI tool, an addon or another computer changed tasks. What is typed in the panel is never lost: it asks.
  polykit?.tasks?.onChanged?.(async () => {
    await appApi.loadTasksState();
    redrawTasks();
  });
  pkRoot.PolyKitAddonSlots?.onChange?.((what) => {
    if (what === 'taskActions' && state.view === 'tasks') renderTasksView();
  });

  /* ------------------------------------------------------------ calendar apps and feeds */

  async function sendTodoToOutlook(id, modeOverride = null) {
    const todo = model.find(id);
    if (!todo) return;
    const res = await polykit.tasks.sendToOutlook({ item: todo, mode: modeOverride });
    if (res?.success) {
      if (res.todos) state.todos = res.todos;
      const said = { web: 'Opened in Outlook on the web', google: 'Opened in Google Calendar', export: 'Saved as a calendar file' }[res.mode];
      toast(said || `Opened in ${res.app || 'your calendar app'}`);
    } else if (!res?.canceled) {
      toast(res?.message || 'Could not send this task to a calendar');
    }
  }

  function buildCombinedOutlookItems() {
    const pinnedEvents = state.pinnedIds
      .map((pin) => appApi.findAssignmentById(appApi.pinKey(pin)))
      .filter((a) => a && a.duedate)
      .map((a) => ({ title: a.name, courseCode: a.course_shortname, dueEpoch: a.duedate, notes: 'Pinned assignment', url: a.url }));
    return [...(state.todos || []).filter((t) => !t.completed), ...pinnedEvents];
  }

  async function exportAll(mode = state.outlook?.mode === 'export' ? 'export' : 'desktop') {
    const res = await polykit.tasks.exportAllToOutlook({ items: buildCombinedOutlookItems(), mode });
    if (res?.success) toast(res.mode === 'export' ? `Saved ${res.count} tasks in a calendar file` : `Sent ${res.count} tasks to ${res.app || 'your calendar app'}`);
    else if (!res?.canceled) toast(res?.message || 'Nothing to send');
  }

  async function loadCalendarEvents(force = false) {
    if (!polykit?.calendars?.getEvents) return;
    const res = await polykit.calendars.getEvents(force);
    if (!res) return;
    state.calendarEvents = Array.isArray(res.events) ? res.events : [];
    if (res.lastFeedSyncAt && state.outlook) state.outlook.lastFeedSyncAt = res.lastFeedSyncAt;
    if (state.view === 'tasks') renderTasksView();
    if (state.view === 'calendar') appApi.renderCalendarView();
    if (state.view === 'settings') appApi.renderSettingsCalendarIntegrations();
    if (force && res.warnings?.length) toast(res.warnings[0]);
  }

  appCtx.views.registerView({
    id: 'tasks',
    onShow: () => renderTasksView(),
    onHide: () => selection.clear(),
  });

  return {
    model,
    calendarItems,
    rowApi,
    openTask,
    openWork,
    closePanel: () => panel.close(),
    renderTasksView,
    redrawTasks,
    planFor,
    loadCalendarEvents,
    sendTodoToOutlook,
    toggleTodoCompleted: model.setDone,
    deleteTodoItem: (id) => selection.remove([id]),
    openTaskCreateSheet: () => panel.openNew(),
    openTaskDraftSheet: (draft) => panel.openNew(draft),
    closeTaskCreateSheet: () => panel.close(),
    refreshCourseDatalist,
  };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'tasks', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
