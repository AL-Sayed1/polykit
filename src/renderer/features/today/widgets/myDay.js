// Today widget: Your Day. Classes, events, tasks and reminders of today on one line of time, the free time between them,
// what can be done at any time, and the first things of tomorrow. Everything comes from the same lists as Calendar and Tasks.
(function attachPolyKitMyDayWidget(root) {
  'use strict';

  const Plan = root.PolyKitTaskPlan || require('../../../../shared/taskPlan');
  const Parts = root.PolyKitTodayCardParts || require('../cardParts');
  const MIN_GAP = 45; // minutes: a shorter break is a walk to the next room
  const TOMORROW = 4;
  const MORE_ROW = 28; // px kept free for the button to what does not fit

  const minutes = (hhmm) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const clock = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  const long = (min) => [Math.floor(min / 60) ? `${Math.floor(min / 60)}h` : '', min % 60 ? `${min % 60}m` : ''].filter(Boolean).join(' ');

  /**
   * The day in order. `items` are the calendar's of today and tomorrow, `tasks` everything to do.
   * { earlier, line: [item | { kind: 'now' } | { kind: 'free', at, until }], anytime: [task], allDay: [item], tomorrow: [item] }
   */
  function arrange({ items, tasks, now = Date.now() }) {
    const today = Plan.dayOf(now);
    const date = new Date(now);
    const nowMin = date.getHours() * 60 + date.getMinutes();
    const mine = items.filter((it) => it.dateKey === today && !it.completed);
    const byId = new Map(tasks.map((t) => [t.id, t]));

    const timed = [];
    const allDay = [];
    for (const it of mine) {
      const at = it.allDay ? null : minutes(it.sortTime);
      if (it.todoId) {
        // A task that is late waits with what can be done at any time: its hour says nothing any more.
        if (at !== null && at >= nowMin && byId.has(it.todoId)) timed.push({ kind: 'task', at, end: null, task: byId.get(it.todoId) });
      } else if (at === null) allDay.push(it);
      else timed.push({ kind: it.type === 'schedule' ? 'class' : 'event', at, end: minutes(it.endTime), item: it });
    }
    const placed = new Set(timed.filter((e) => e.task).map((e) => e.task.id));
    const anytime = tasks.filter((t) => !placed.has(t.id) && Plan.isForToday(t, now)).sort((a, b) => Plan.compare(a, b, now));
    for (const task of tasks) {
      if (task.completed) continue;
      for (const r of Plan.reminderTimes(task)) {
        const at = minutes(r.at.slice(11));
        if (r.at.slice(0, 10) === today && r.ms >= now && !(placed.has(task.id) && timed.some((e) => e.task === task && e.at === at))) timed.push({ kind: 'reminder', at, end: null, task });
      }
    }
    timed.sort((a, b) => a.at - b.at || (a.end || a.at) - (b.end || b.at));

    const over = (e) => (e.end || e.at) <= nowMin && e.kind !== 'task' && e.kind !== 'reminder';
    const earlier = timed.filter(over);
    const rest = timed.filter((e) => !over(e));

    // Free time: from now, or the end of what is on, to the next class or event.
    const line = [];
    let busyUntil = nowMin;
    let marked = false;
    const blocks = rest.filter((e) => e.end);
    for (const e of rest) {
      const next = blocks.find((b) => b.at >= busyUntil && b.at >= e.at);
      if (next && next.at - busyUntil >= MIN_GAP && e.at >= busyUntil && !line.some((g) => g.kind === 'free' && g.until === next.at)) {
        line.push({ kind: 'free', at: busyUntil, until: next.at, now: busyUntil === nowMin });
        marked ||= busyUntil === nowMin;
      }
      const on = e.end && e.at <= nowMin;
      if (on) marked = true;
      line.push(on ? { ...e, on: true } : e);
      if (e.end) busyUntil = Math.max(busyUntil, e.end);
    }
    if (!marked && line.length && earlier.length) line.unshift({ kind: 'now', at: nowMin });

    const nextDay = Plan.addDays(today, 1);
    const tomorrow = items.filter((it) => it.dateKey === nextDay && !it.completed);
    return { nowMin, earlier, line, anytime, allDay, tomorrow };
  }

  /** What a class or event says under its name. */
  const about = (it) => [it.type === 'schedule' ? it.sub : '', it.location].filter(Boolean).join(' · ');

  function html(day, { showEarlier, courseColor, hasClasses, esc }) {
    const rows = root.PolyKitTaskRows;
    const icon = (name, size) => root.PolyKitIcons.svg(name, size);
    const taskHtml = (task, { time = '', reminder = false } = {}) => {
      const when = rows.whenOf(task);
      const sub = [task.courseCode, reminder ? `Reminder${when.main ? ` · ${when.main}` : ''}` : time ? (task.isExam ? 'Exam' : '') : when.main].filter(Boolean).join(' · ');
      return `<div class="pk-day-row is-task${reminder ? ' is-reminder' : ''}" data-task-id="${esc(task.id)}">
        <time>${esc(time)}</time>
        ${reminder ? `<span class="pk-day-sign">${icon('bell', 13)}</span>` : `<input type="checkbox" class="task-check" data-t-toggle="${esc(task.id)}" aria-label="Done: ${esc(task.title)}" />`}
        <button type="button" class="pk-day-what task-title" data-t-open="${esc(task.id)}"><b dir="auto">${esc(task.title)}</b>${sub ? `<small class="${!time && when.late ? 'is-overdue' : ''}">${esc(sub)}</small>` : ''}</button>
      </div>`;
    };
    const itemHtml = (e, extra = '') => {
      const it = e.item;
      const color = it.type === 'schedule' ? courseColor(it.title) : it.color;
      const left = e.on ? `${long(e.end - day.nowMin)} left` : '';
      return `<button type="button" class="pk-day-row is-event${e.on ? ' is-on' : ''}${extra}" data-day-item="${esc(it.dateKey)}" style="--day-color:${esc(color)}">
        <time>${it.allDay ? '' : esc(clock(minutes(it.sortTime)))}</time><span class="pk-day-mark"></span>
        <span class="pk-day-what"><b dir="auto">${esc(it.title)}</b><small>${esc([left, about(it), it.endTime && !e.on ? `until ${it.endTime}` : ''].filter(Boolean).join(' · '))}</small></span>
      </button>`;
    };
    const entry = (e) => {
      if (e.kind === 'now') return `<div class="pk-day-now" aria-hidden="true"><time>${clock(e.at)}</time><i></i></div>`;
      if (e.kind === 'free') {
        const length = e.until - e.at;
        return `<div class="pk-day-free${e.now ? ' is-now' : ''}"><time>${clock(e.at)}</time><span>${e.now ? `Free until ${clock(e.until)}` : `${long(length)} free`}</span>${e.now ? '<button type="button" class="btn btn-ghost btn-xs" data-day-focus>Focus</button>' : ''}</div>`;
      }
      if (e.kind === 'task') return taskHtml(e.task, { time: clock(e.at) });
      if (e.kind === 'reminder') return taskHtml(e.task, { time: clock(e.at), reminder: true });
      return itemHtml(e);
    };
    const section = (title, body) => `<h4 class="pk-day-title">${title}</h4>${body}`;

    const parts = [];
    if (day.earlier.length) {
      parts.push(`<button type="button" class="pk-quiet-link pk-day-earlier" data-day-earlier aria-expanded="${showEarlier}">${showEarlier ? 'Hide earlier' : `${day.earlier.length} earlier`}</button>`);
      if (showEarlier) parts.push(day.earlier.map((e) => itemHtml(e, ' is-over')).join(''));
    }
    parts.push(day.allDay.map((item) => itemHtml({ item })).join(''), day.line.map(entry).join(''));
    if (day.anytime.length) parts.push((day.line.length || day.allDay.length ? section('Any time today', '') : '') + day.anytime.map((t) => taskHtml(t)).join(''));

    const restIsEmpty = !day.line.length && !day.anytime.length && !day.allDay.length;
    if (restIsEmpty) {
      if (!hasClasses && !day.tomorrow.length && !day.earlier.length) return Parts.emptyHtml('Your classes, tasks and reminders line up here, hour by hour.', { label: 'Add Classes', attr: 'data-add-classes', quiet: true });
      parts.push(`<div class="pk-day-clear"><p>${day.earlier.length ? 'That was all for today.' : 'Nothing on today.'}</p><button type="button" class="btn btn-sm" data-day-plan>Plan something</button></div>`);
    }
    if (day.tomorrow.length) {
      const more = day.tomorrow.length - TOMORROW;
      parts.push(section('Tomorrow', day.tomorrow.slice(0, TOMORROW).map((item) => `<button type="button" class="pk-day-row is-event is-tomorrow" data-day-item="${esc(item.dateKey)}" style="--day-color:${esc(item.type === 'schedule' ? courseColor(item.title) : item.color)}">
        <time>${item.allDay ? '' : esc(item.sortTime)}</time><span class="pk-day-mark"></span><span class="pk-day-what"><b dir="auto">${esc(item.title)}</b></span></button>`).join('') + (more > 0 ? `<button type="button" class="pk-quiet-link pk-day-earlier" data-day-item="${esc(day.tomorrow[0].dateKey)}">${more} more</button>` : '')));
    }
    return parts.join('');
  }

  const api = { arrange, html };
  root.PolyKitMyDay = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS || !root.document) return;

  function render(w) {
    const { state, features, esc } = w;
    const now = Date.now();
    const today = Plan.dayOf(now);
    const day = arrange({
      items: features.tasks.calendarItems.between(today, Plan.addDays(today, 1)),
      tasks: features.tasks.model.all(),
      now,
    });
    const body = w.root.querySelector('.pk-day-body');
    const next = html(day, { showEarlier: w.showEarlier, courseColor: w.api.courseColor, hasClasses: Boolean(state.classSchedule?.courses?.length), esc });
    if (body.dataset.html !== next) {
      body.dataset.html = next;
      body.innerHTML = next;
    }
    fit(w, body);
  }

  /** Whole rows only: what does not fit waits behind one button, which lets the card scroll. */
  function fit(w, body) {
    body.querySelector('[data-day-more]')?.remove();
    for (const el of body.querySelectorAll('[data-over]')) el.removeAttribute('data-over');
    body.classList.toggle('is-whole', Boolean(w.showAll));
    if (w.showAll || !body.clientHeight || body.scrollHeight <= body.clientHeight + 1) return;
    const lines = [...body.children];
    const room = body.clientHeight - MORE_ROW;
    let from = lines.findIndex((el, i) => i > 0 && el.offsetTop + el.offsetHeight > room);
    if (from < 0) from = lines.length - 1;
    while (from > 1 && lines[from - 1].matches('.pk-day-title')) from -= 1; // a title goes with its first row
    const over = lines.slice(from);
    for (const el of over) el.dataset.over = '';
    const count = over.filter((el) => el.matches('.pk-day-row')).length;
    body.insertAdjacentHTML('beforeend', `<button type="button" class="pk-quiet-link pk-day-earlier" data-day-more>${count ? `${count} more` : 'More'}</button>`);
  }

  TODAY_WIDGETS.registerWidget({
    id: 'my-day',
    title: 'Your Day',
    description: 'Classes, tasks and reminders of today in order, and the free time between them.',
    order: 35,
    multiple: true,
    single: true,
    fill: true,
    defaultSize: { w: 4, h: 10 },
    minSize: { w: 3, h: 4 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-day';
      card.innerHTML = '<div class="section-heading"><span>Your Day</span><button type="button" class="btn btn-ghost btn-xs" data-day-item="">Calendar</button></div><div class="pk-day-body"></div>';
      return card;
    },
    mount(el, w) {
      const { rowApi, openTaskDraftSheet } = w.features.tasks;
      root.PolyKitTaskRows.wire(el.querySelector('.pk-day-body'), rowApi, { signal: w.signal });
      el.addEventListener('click', (e) => {
        const item = e.target.closest('[data-day-item]');
        if (item) {
          const day = item.dataset.dayItem || Plan.dayOf(Date.now());
          w.state.calSelectedDate = day;
          w.state.calCursorDate = new Date(`${day}T12:00:00`);
          w.api.switchView('calendar');
        } else if (e.target.closest('[data-day-earlier]')) {
          w.showEarlier = !w.showEarlier;
          render(w);
          el.querySelector('[data-day-earlier]')?.focus();
        } else if (e.target.closest('[data-day-more]')) {
          const first = el.querySelector('.pk-day-row[data-over]');
          w.showAll = true;
          render(w);
          first?.scrollIntoView({ block: 'nearest' });
          (first?.matches('button') ? first : first?.querySelector('button'))?.focus();
        } else if (e.target.closest('[data-day-focus]')) w.features.pomodoro.startPomodoroPhase();
        else if (e.target.closest('[data-day-plan]')) openTaskDraftSheet({ planDate: Plan.dayOf(Date.now()) });
        else if (e.target.closest('[data-add-classes]')) root.PolyKitSettingsTimetable?.openClass();
      }, { signal: w.signal });
      const body = el.querySelector('.pk-day-body');
      Parts.onResize(body, () => fit(w, body), w.signal);
      root.addEventListener?.('polykit:weekstart', () => render(w), { signal: w.signal });
      render(w);
      if (w.state.view === 'dashboard') w.tick = w.timers.setInterval(() => render(w), 30000);
    },
    update: (_data, w) => render(w),
    onShow(w) {
      render(w);
      w.tick ||= w.timers.setInterval(() => render(w), 30000);
    },
    onHide(w) {
      w.showAll = false;
      if (!w.tick) return;
      w.timers.clearInterval(w.tick);
      w.tick = null;
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
