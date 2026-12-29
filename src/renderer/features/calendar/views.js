// PolyKit renderer feature: Calendar → how a month, a week and an agenda are drawn. Pure markup from the items of
// calendar/items.js; features/calendar.js puts it in the page and answers the clicks.
(function attachPolyKitCalendarViews(pkRoot) {
  'use strict';

  const Plan = pkRoot.PolyKitTaskPlan || require('../../../shared/taskPlan');
  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');

  const toDate = (day) => new Date(`${day}T12:00:00`);
  const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const longDay = (day) => toDate(day).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });

  /** What someone hears or sees on hover: "17:00, Lab report, IT6030". */
  const sayItem = (it) => [it.planned ? `To do. ${it.timeLabel}` : it.timeLabel, it.title, it.sub, it.location].filter(Boolean).join(', ');

  /**
   * One item as a small line. A task has a ring (filled when done) and can be dragged to another day; anything else has
   * a bar in its calendar's colour.
   */
  function chip(it, i, { time = true, tag = 'button' } = {}) {
    const task = Boolean(it.todoId);
    const cls = ['pk-cp-chip', task ? 'is-task' : '', it.allDay && !task ? 'is-allday' : '', it.completed ? 'is-done' : '', it.planned ? 'is-plan' : ''].filter(Boolean).join(' ');
    const clock = time && !it.allDay ? `<time>${esc(it.sortTime)}</time>` : '';
    return `<${tag} type="button" class="${cls}" style="--c:${esc(it.color)}" data-cal-at="${i}" tabindex="-1" title="${esc(sayItem(it))}" ${task ? `data-task-id="${esc(it.todoId)}" ${it.completed ? '' : 'draggable="true"'}` : ''}><i></i><span>${esc(it.title)}</span>${clock}</${tag}>`;
  }

  const byDay = (items) => {
    const map = new Map();
    items.forEach((it, i) => {
      if (!map.has(it.dateKey)) map.set(it.dateKey, []);
      map.get(it.dateKey).push([it, i]);
    });
    return map;
  };

  const weekdays = (days) => days.slice(0, 7).map((d) => `<span>${esc(toDate(d).toLocaleDateString([], { weekday: 'short' }))}</span>`).join('');

  /** The weeks a month touches, as days: 28 to 42 of them. */
  function monthDays(cursor, startOfWeek) {
    const month = cursor.slice(0, 7);
    const from = startOfWeek(`${month}-01`);
    const days = Array.from({ length: 42 }, (_, i) => Plan.addDays(from, i));
    const last = days.findLastIndex((d) => d.startsWith(month));
    return days.slice(0, Math.ceil((last + 1) / 7) * 7);
  }

  /** `room`: how many lines fit in a day. holiday(day) → its name or ''. */
  function month({ days, cursor, items, today, chosen, room, holiday }) {
    const on = byDay(items);
    const month = cursor.slice(0, 7);
    return `<div class="pk-cp-heads" aria-hidden="true">${weekdays(days)}</div>
      <div class="pk-cp-grid" role="grid" style="--weeks:${days.length / 7}">${days.map((day) => {
    const list = on.get(day) || [];
    const off = holiday(day);
    const space = Math.max(1, room - (off ? 1 : 0));
    const shown = list.length > space ? list.slice(0, Math.max(0, space - 1)) : list;
    const roomy = list.length && list.length * 1.8 <= space; // then a long title gets a second line
    const cls = ['pk-cp-cell', day.startsWith(month) ? '' : 'is-out', day === today ? 'is-today' : '', day === chosen ? 'is-on' : '', off ? 'is-off' : '', roomy ? 'is-roomy' : ''].filter(Boolean).join(' ');
    return `<div class="${cls}" role="gridcell" data-cal-day="${day}" data-drop-day="${day}" tabindex="${day === chosen ? 0 : -1}" aria-selected="${day === chosen}" aria-label="${esc([longDay(day), off, list.length ? `${list.length} ${list.length === 1 ? 'item' : 'items'}` : 'nothing'].filter(Boolean).join(', '))}">
        <b class="pk-cp-num">${Number(day.slice(8))}</b>
        ${off ? `<em title="${esc(off)}">${esc(off)}</em>` : ''}
        ${shown.map(([it, i]) => chip(it, i)).join('')}
        ${list.length > shown.length ? `<span class="pk-cp-more">${shown.length ? `${list.length - shown.length} more` : `${list.length} items`}</span>` : ''}
      </div>`;
  }).join('')}</div>`;
  }

  /** Items that overlap stand side by side: [{ it, i, from, to, lane, lanes }]. */
  function lanes(list) {
    const placed = list.map(([it, i]) => {
      const from = minutes(it.sortTime);
      const to = it.endTime ? minutes(it.endTime) : from + (it.todoId ? 30 : 60);
      return { it, i, from, to: Math.min(1440, Math.max(to, from + 30)) };
    }).sort((a, b) => a.from - b.from || b.to - a.to);
    let group = [];
    let end = -1;
    const close = () => {
      const count = Math.max(0, ...group.map((p) => p.lane + 1));
      for (const p of group) p.lanes = count;
      group = [];
    };
    for (const p of placed) {
      if (p.from >= end) close();
      const taken = new Set(group.filter((o) => o.to > p.from).map((o) => o.lane));
      p.lane = 0;
      while (taken.has(p.lane)) p.lane += 1;
      group.push(p);
      end = Math.max(end, p.to);
    }
    close();
    return placed;
  }

  /** The hours worth showing: 8 to 18, and as far out as the week needs. */
  function hoursOf(timed, now, showsToday) {
    const from = Math.min(8, ...timed.map(([it]) => Number(it.sortTime.slice(0, 2))), ...(showsToday ? [Math.max(0, now.getHours())] : []));
    const to = Math.max(18, ...timed.map(([it]) => Math.min(24, Math.ceil((it.endTime ? minutes(it.endTime) : minutes(it.sortTime) + 60) / 60))), ...(showsToday ? [now.getHours() + 1] : []));
    return [from, to];
  }

  // "IT 6011", "ICT3001": a course code is short and says which class it is, so a narrow block breaks it between its two
  // halves instead of cutting it.
  const CODE_RE = /^([A-Z]{2,6})([ -]?)(\d{2,5}[A-Z]?)$/i;
  const codeHtml = ([, letters, gap, digits]) => `${esc(letters)}${esc(gap) || '<wbr>'}${esc(digits)}`;

  function week({ days, items, today, chosen, holiday, now = new Date() }) {
    const on = byDay(items);
    const timed = items.map((it, i) => [it, i]).filter(([it]) => !it.allDay);
    const [from, to] = hoursOf(timed, now, days.includes(today));
    const rows = Array.from({ length: to - from }, (_, i) => from + i);
    const state = (day) => `${day === today ? ' is-today' : ''}${day === chosen ? ' is-on' : ''}`;
    return `<div class="pk-cp-week" style="--hours:${rows.length}">
      <div class="pk-cp-week-top">
        <span></span>${days.map((day) => `<button type="button" class="pk-cp-week-day${state(day)}" data-cal-day="${day}" data-drop-day="${day}" aria-pressed="${day === chosen}"><span>${esc(toDate(day).toLocaleDateString([], { weekday: 'short' }))}</span><b class="pk-cp-num">${Number(day.slice(8))}</b></button>`).join('')}
        <span class="pk-cp-week-all">All day</span>${days.map((day) => {
    const off = holiday(day);
    return `<div class="pk-cp-week-list" data-cal-day="${day}" data-drop-day="${day}">${off ? `<em title="${esc(off)}">${esc(off)}</em>` : ''}${(on.get(day) || []).filter(([it]) => it.allDay).map(([it, i]) => chip(it, i)).join('')}</div>`;
  }).join('')}
      </div>
      <div class="pk-cp-week-body">
        <div class="pk-cp-hours" aria-hidden="true">${rows.map((h) => `<span>${String(h).padStart(2, '0')}:00</span>`).join('')}</div>
        ${days.map((day) => `<div class="pk-cp-week-col${state(day)}" data-cal-day="${day}" data-drop-day="${day}" data-cal-from="${from}">
          ${day === today ? `<i class="pk-cp-now" style="--at:${(now.getHours() * 60 + now.getMinutes()) / 60 - from}"></i>` : ''}
          ${lanes((on.get(day) || []).filter(([it]) => !it.allDay)).map((p) => {
    const task = Boolean(p.it.todoId);
    const code = CODE_RE.exec(p.it.title);
    return `<button type="button" class="pk-cp-block${task ? ' is-task' : ''}${p.to - p.from < 45 ? ' is-short is-tiny' : p.to - p.from < 80 ? ' is-short' : p.to - p.from < 110 ? ' is-brief' : ''}${p.lanes > 1 ? ' is-slim' : ''}${code ? ' is-code' : ''}${p.it.completed ? ' is-done' : ''}" style="--c:${esc(p.it.color)};--at:${p.from / 60 - from};--long:${(p.to - p.from) / 60};--lane:${p.lane};--lanes:${p.lanes}" data-cal-at="${p.i}" title="${esc(sayItem(p.it))}" ${task ? `data-task-id="${esc(p.it.todoId)}" ${p.it.completed ? '' : 'draggable="true"'}` : ''}>${task ? '<i></i>' : ''}<b>${code ? codeHtml(code) : esc(p.it.title)}</b><span>${esc(p.it.sortTime)}${p.it.endTime && !task ? `<em>–${esc(p.it.endTime)}</em>` : ''}</span>${p.it.location && !task ? `<span class="pk-cp-place">${esc(p.it.location)}</span>` : ''}</button>`;
  }).join('')}
        </div>`).join('')}
      </div>
    </div>`;
  }

  /** An event, a class or a course's own entry as a row; tasks have their own (tasks/rows.js). */
  function eventRow(it, i) {
    const opens = it.itemId || it.url || it.view;
    const inner = `<time>${esc(it.allDay ? 'All day' : it.sortTime)}${it.endTime ? `<small>${esc(it.endTime)}</small>` : ''}</time><i style="background:${esc(it.color)}"></i><span><b>${esc(it.title)}</b><small>${esc([it.sub, it.location].filter(Boolean).join(' · '))}</small></span>`;
    return opens
      ? `<button type="button" class="pk-cp-event-row${it.completed ? ' is-done' : ''}" data-cal-at="${i}">${inner}${pkRoot.PolyKitIcons.svg('right', 14)}</button>`
      : `<div class="pk-cp-event-row">${inner}</div>`;
  }

  /** taskRow(item) draws a task. Days with nothing on them are left out. */
  function agenda({ items, today, chosen, holiday, taskRow }) {
    const on = byDay(items);
    if (!on.size) return '<div class="pk-task-empty"><b>Nothing in these 30 days</b><p>Tasks, classes and events show here when there are some.</p></div>';
    return `<div class="pk-cp-agenda">${[...on].map(([day, list]) => {
      const away = Plan.daysBetween(today, day);
      const near = away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : '';
      return `<section data-cal-day="${day}" class="${day === chosen ? 'is-on' : ''}">
        <h3><span>${esc(near || toDate(day).toLocaleDateString([], { weekday: 'long' }))}</span><small>${esc([toDate(day).toLocaleDateString([], { day: 'numeric', month: 'long' }), holiday(day)].filter(Boolean).join(' · '))}</small></h3>
        <div class="pk-task-card" role="list">${list.map(([it, i]) => (it.todoId ? taskRow(it) : eventRow(it, i))).join('')}</div>
      </section>`;
    }).join('')}</div>`;
  }

  pkRoot.PolyKitCalendarViews = { month, monthDays, week, agenda, eventRow, lanes, longDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitCalendarViews;
})(typeof window !== 'undefined' ? window : globalThis);
