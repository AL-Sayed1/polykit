// PolyKit renderer feature: Tasks → the coming seven days as one strip: how full each is, what else is on it, a click to
// see only that day, and a place to drop a task to plan it.
(function attachPolyKitTaskWeek(pkRoot) {
  'use strict';

  const Plan = pkRoot.PolyKitTaskPlan || require('../../../shared/taskPlan');
  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');
  const MAX_DOTS = 4;

  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  /** What a day holds, in words: "3 tasks, 2 classes, Career fair". */
  function sayDay(tasks, others) {
    const classes = others.filter((it) => it.type === 'schedule').length;
    const rest = others.filter((it) => it.type !== 'schedule');
    return [
      tasks ? plural(tasks, 'task') : '',
      classes ? plural(classes, 'class', 'classes') : '',
      ...rest.slice(0, 2).map((it) => it.title),
      rest.length > 2 ? `${rest.length - 2} more` : '',
    ].filter(Boolean).join(', ');
  }

  /** draw(host, { tasks, items (classes and events), chosen, schedule }) */
  function draw(host, { tasks, items, chosen, schedule = null, now = Date.now() }) {
    const today = Plan.dayOf(now);
    host.innerHTML = Array.from({ length: 7 }, (_, i) => Plan.addDays(today, i)).map((day) => {
      const date = new Date(`${day}T12:00:00`);
      const own = tasks.filter((t) => !t.completed && Plan.workDay(t, now) === day);
      const others = items.filter((it) => it.dateKey === day);
      const said = sayDay(own.length, others);
      const holiday = (schedule && pkRoot.PolyKitClassSchedule?.holidayOn?.(schedule, date)?.name) || '';
      const dots = own.slice(0, MAX_DOTS).map((t) => `<i class="${t.isExam ? 'is-exam' : t.dueDate === day ? 'is-due' : ''}"></i>`).join('') + (own.length > MAX_DOTS ? '<em>+</em>' : '');
      const name = date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
      return `<button type="button" class="pk-week-day${day === today ? ' is-today' : ''}" data-week-day="${day}" data-drop-day="${day}" aria-pressed="${day === chosen}" aria-label="${esc([name, holiday, said || 'nothing yet'].filter(Boolean).join(', '))}" title="${esc([holiday, said || 'Nothing yet'].filter(Boolean).join(', '))}">
        <span>${esc(day === today ? 'Today' : date.toLocaleDateString([], { weekday: 'short' }))}</span>
        <b>${date.getDate()}</b>
        <span class="pk-week-dots">${dots}</span>
      </button>`;
    }).join('');
  }

  pkRoot.PolyKitTaskWeek = { draw, sayDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitTaskWeek;
})(typeof window !== 'undefined' ? window : globalThis);
