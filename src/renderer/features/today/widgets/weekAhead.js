// Today widget: Week Ahead. The next seven days side by side (or as rows in a narrow card): classes, what is due, and exams.
// A day opens in Calendar, its plus adds a task for that day, and a task dragged to another day moves there.
(function attachPolyKitWeekAheadWidget(root) {
  'use strict';

  const Plan = root.PolyKitTaskPlan || require('../../../../shared/taskPlan');
  const Parts = root.PolyKitTodayCardParts || require('../cardParts');
  const DAYS = 7;
  const COLUMNS_FROM = 600; // px: seven columns narrower than this cut every title short
  const LINE = 23; // one entry, and
  const ROW = 27; // a day as a row: a low card shows fewer of them, never half a one
  const HEAD = 62; // the day's name and its classes above them

  /** [{ day, classes, first, holiday, entries: [{ title, kind, color, taskId, planned, time }] }] for seven days from `today`. */
  function days({ items, tasks, today, holidayOn = () => '' }) {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    return Array.from({ length: DAYS }, (_, i) => Plan.addDays(today, i)).map((day) => {
      const on = items.filter((it) => it.dateKey === day && !it.completed);
      const classes = on.filter((it) => it.type === 'schedule');
      const entries = on.filter((it) => it.type !== 'schedule').map((it) => ({
        title: it.title,
        kind: it.todoId ? (byId.get(it.todoId)?.isExam && !it.planned ? 'exam' : it.planned ? 'plan' : 'task') : 'event',
        color: it.color,
        taskId: it.todoId || '',
        time: it.allDay ? '' : it.sortTime,
      }));
      const rank = { exam: 0, task: 1, plan: 2, event: 3 };
      entries.sort((a, b) => rank[a.kind] - rank[b.kind] || (a.time || '99').localeCompare(b.time || '99'));
      return { day, classes: classes.length, first: classes[0]?.sortTime || '', holiday: holidayOn(day), entries };
    });
  }

  const api = { days };
  root.PolyKitWeekAhead = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS || !root.document) return;

  const toDate = (day) => new Date(`${day}T12:00:00`);

  function dayHtml(d, { today, rows, room, esc }) {
    const date = toDate(d.day);
    const long = date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    const classes = d.holiday || (d.classes ? `${Parts.plural(d.classes, 'class', 'classes')}${d.first ? ` · ${d.first}` : ''}` : '');
    const shown = d.entries.length > room ? d.entries.slice(0, Math.max(0, room - 1)) : d.entries;
    const more = d.entries.length - shown.length;
    const entry = (it) => (it.taskId
      ? `<button type="button" class="pk-ahead-it is-${it.kind}" draggable="true" data-task-id="${esc(it.taskId)}" title="${esc([it.time, it.title].filter(Boolean).join(' '))}"><span dir="auto">${esc(it.title)}</span></button>`
      : `<span class="pk-ahead-it is-event" style="--it-color:${esc(it.color)}" title="${esc([it.time, it.title].filter(Boolean).join(' '))}"><span dir="auto">${esc(it.title)}</span></span>`);
    return `<div class="pk-ahead-day${d.day === today ? ' is-today' : ''}${rows ? ' is-row' : ''}" data-drop-day="${d.day}" role="group" aria-label="${esc(long)}">
      <button type="button" class="pk-ahead-head" data-ahead-open="${d.day}" title="Open ${esc(long)} in Calendar"><span>${esc(d.day === today ? 'Today' : date.toLocaleDateString([], { weekday: 'short' }))}</span><b>${date.getDate()}</b></button>
      <button type="button" class="pk-ahead-add" data-ahead-add="${d.day}" title="Add a task for ${esc(long)}" aria-label="Add a task for ${esc(long)}">${root.PolyKitIcons.svg('plus', 13)}</button>
      <small class="pk-ahead-classes">${esc(classes)}</small>
      <div class="pk-ahead-list">${shown.map(entry).join('')}${more > 0 ? `<button type="button" class="pk-ahead-more" data-ahead-open="${d.day}">${more} more</button>` : ''}</div>
    </div>`;
  }

  function render(w) {
    const box = w.root.querySelector('.pk-ahead-days');
    const today = Plan.dayOf(Date.now());
    const { calendarItems, model } = w.features.tasks;
    const CS = root.PolyKitClassSchedule;
    const list = days({
      items: calendarItems.between(today, Plan.addDays(today, DAYS - 1)),
      tasks: model.all(),
      today,
      holidayOn: (day) => CS.holidayOn(w.state.classSchedule, toDate(day))?.name || '',
    });
    const width = box.clientWidth || 1000;
    const rows = width < COLUMNS_FROM;
    const room = rows ? 2 : Math.max(1, Math.floor((box.clientHeight - HEAD) / LINE));
    box.classList.toggle('is-rows', rows);
    w.root.querySelector('.pk-ahead-none').hidden = list.some((d) => d.classes || d.entries.length);
    const fits = rows && box.clientHeight ? Math.min(DAYS, Math.max(3, Math.floor(box.clientHeight / ROW))) : DAYS;
    box.style.setProperty('--pk-days', String(fits));
    const next = list.slice(0, fits).map((d) => dayHtml(d, { today, rows, room, esc: w.esc })).join('');
    if (box.dataset.html === next) return;
    box.dataset.html = next;
    box.innerHTML = next;
  }

  /** The line that adds a task for one day, at the foot of the card until it is sent or left empty. */
  function askFor(w, day) {
    w.addDay = day;
    const form = w.root.querySelector('.pk-ahead-form');
    const input = form.querySelector('input');
    const name = toDate(day).toLocaleDateString([], { weekday: 'long' });
    input.placeholder = `What is on ${day === Plan.dayOf(Date.now()) ? 'today' : name}?`;
    input.setAttribute('aria-label', `Add a task for ${name}`);
    form.hidden = false;
    for (const el of w.root.querySelectorAll('.pk-ahead-day')) el.classList.toggle('is-adding', el.dataset.dropDay === day);
    input.focus();
  }

  function stopAsking(w) {
    w.root.querySelector('.pk-ahead-form').hidden = true;
    w.root.querySelector('.is-adding')?.classList.remove('is-adding');
  }

  TODAY_WIDGETS.registerWidget({
    id: 'week-ahead',
    title: 'Week Ahead',
    description: 'The next seven days: classes, deadlines and exams. Add or move a task on any day.',
    order: 45,
    multiple: true,
    single: true,
    fill: true,
    defaultSize: { w: 12, h: 5 },
    minSize: { w: 4, h: 4 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-ahead';
      card.innerHTML = `<div class="section-heading"><span>Week Ahead</span><button type="button" class="btn btn-ghost btn-xs" data-ahead-open="">Calendar</button></div>
        <div class="pk-ahead-days"></div>
        <p class="pk-ahead-none" hidden>Your classes, deadlines and exams stand here, each on its day. Press a plus to add a task.</p>
        <form class="pk-quick is-small pk-ahead-form" hidden>${root.PolyKitIcons.svg('plus', 15)}<input type="text" dir="auto" maxlength="500" autocomplete="off" /><div class="pk-quick-said" aria-live="polite" hidden></div></form>`;
      return card;
    },
    mount(el, w) {
      const { model, openTask, planFor } = w.features.tasks;
      const box = el.querySelector('.pk-ahead-days');
      const form = el.querySelector('.pk-ahead-form');
      el.addEventListener('click', (e) => {
        const task = e.target.closest('[data-task-id]');
        const open = e.target.closest('[data-ahead-open]');
        const add = e.target.closest('[data-ahead-add]');
        if (task) openTask(task.dataset.taskId);
        else if (add) askFor(w, add.dataset.aheadAdd);
        else if (open) {
          const day = open.dataset.aheadOpen || Plan.dayOf(Date.now());
          w.state.calSelectedDate = day;
          w.state.calCursorDate = toDate(day);
          w.api.switchView('calendar');
        }
      }, { signal: w.signal });
      root.PolyKitTaskQuickAdd.mount({
        form,
        input: form.querySelector('input'),
        said: form.querySelector('.pk-quick-said'),
        courses: model.spokenCourses,
        defaults: () => ({ dueDate: w.addDay }),
        add: async (fields) => {
          const res = await model.add(fields);
          if (res?.success) stopAsking(w);
          return res?.success;
        },
        signal: w.signal,
      });
      form.addEventListener('focusout', (e) => {
        if (!form.contains(e.relatedTarget) && !form.querySelector('input').value.trim()) stopAsking(w);
      }, { signal: w.signal });
      form.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        const day = w.addDay;
        stopAsking(w);
        box.querySelector(`[data-ahead-add="${day}"]`)?.focus();
      }, { signal: w.signal });
      root.PolyKitTaskDrag.from(box);
      root.PolyKitTaskDrag.onto(box, (id, day, from) => {
        const task = model.find(id);
        const planned = from.classList.contains('is-plan');
        if (!task || (planned ? task.planDate : task.dueDate) === day) return;
        if (planned || task.coursework || !task.dueDate) planFor([id], task.dueDate === day ? '' : day);
        else model.moveDue(id, day);
      });
      Parts.onResize(box, () => render(w), w.signal);
      render(w);
    },
    update: (_data, w) => render(w),
    onShow: (w) => render(w),
  });
})(typeof window !== 'undefined' ? window : globalThis);
