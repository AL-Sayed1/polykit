// PolyKit renderer feature: Tasks → one task as a row, and what its buttons do. Tasks, Calendar's agenda and its day all
// use it, so a task looks and answers the same everywhere: the box finishes it, the row opens it, ⋯ or a right-click has the rest.
(function attachPolyKitTaskRows(pkRoot) {
  'use strict';

  const Plan = pkRoot.PolyKitTaskPlan || require('../../../shared/taskPlan');
  const Due = pkRoot.PolyKitDueDate || require('../../../shared/dueDate');
  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');
  const icon = (name, size) => pkRoot.PolyKitIcons.svg(name, size);
  const LEAVE_MS = 420; // how long a ticked row stays, struck through, before it goes

  const dayLabel = (day, now) => Due.label({ dueDate: day }, now);
  /** "Due tomorrow · 20:00": the day inside a sentence. */
  const dueLabel = (task, now) => `Due ${Due.label(task, now).replace(/^(Today|Tomorrow|Yesterday)/, (w) => w.toLowerCase())}`;

  /**
   * When it matters, at the end of the row: { main, sub, late }. The day the person planned comes first, because that is
   * what they act on ("Do today"); the due date is never left out.
   */
  function whenOf(task, now = Date.now()) {
    if (task.completed) return { main: task.completedAt ? dayLabel(Plan.dayOf(task.completedAt), now) : '', sub: '', late: false };
    const today = Plan.dayOf(now);
    const late = Due.isOverdue(task, now);
    const due = !task.dueDate ? ''
      : task.dueDate === today ? (task.dueTime ? `Due ${task.dueTime}` : 'Due today')
        : dueLabel(task, now);
    const plan = Plan.day(task.planDate);
    if (!plan || plan < today || plan === task.dueDate) return { main: due, sub: '', late };
    const day = dayLabel(plan, now).replace(/^(Today|Tomorrow)/, (w) => w.toLowerCase());
    return { main: `Do ${day}`, sub: due, late };
  }

  const LINK_ICON = { page: 'page', web: 'link', attachment: 'attach', remote: 'attach' };

  function metaHtml(task, { courseColor, badge }) {
    const parts = [];
    if (task.courseCode) parts.push(`<span class="pk-task-course"><i style="background:${courseColor(task.courseCode)}"></i>${esc(task.courseCode)}</span>`);
    if (task.isExam) parts.push('<span class="pk-task-exam">Exam</span>');
    if (task.coursework) parts.push(`<span>${task.coursework.kind === 'assessments' ? 'Quiz' : 'Assignment'}</span>`);
    if (badge) parts.push(badge);
    return parts.length ? `<div class="pk-task-meta">${parts.join('')}</div>` : '';
  }

  /** What else a task has, as small signs beside its date. */
  function signsHtml(task) {
    const signs = [];
    const next = Plan.reminderTimes(task).find((r) => r.ms > Date.now());
    if (task.repeat) signs.push(pkRoot.PolyKitTaskRepeat.icon(task));
    if (next && !task.completed) signs.push(`<span class="pk-task-sign" role="img" title="Reminder ${esc(Due.label({ dueDate: next.at.slice(0, 10), dueTime: next.at.slice(11) }))}" aria-label="Has a reminder">${icon('bell', 13)}</span>`);
    if (task.notes) signs.push(`<span class="pk-task-sign" role="img" title="Has notes" aria-label="Has notes">${icon('alignLeft', 13)}</span>`);
    if (task.links?.length) signs.push(`<span class="pk-task-sign" role="img" title="${esc(task.links.map((l) => l.title || l.name || 'Note').join(', ').slice(0, 160))}" aria-label="Has links">${icon(LINK_ICON[task.links[0].kind] || 'link', 13)}</span>`);
    return signs.length ? `<span class="pk-task-signs">${signs.join('')}</span>` : '';
  }

  /** The row's markup. */
  function html(task, { courseColor, current = false } = {}) {
    const Checklist = pkRoot.PolyKitTaskChecklist;
    const when = whenOf(task);
    const high = task.priority === 'high' && !task.completed;
    return `
      <div class="pk-task${task.completed ? ' is-done' : ''}${current ? ' is-open' : ''}${high ? ' is-high' : ''}${task.priority === 'low' ? ' is-low' : ''}" data-task-id="${esc(task.id)}" role="listitem" tabindex="-1" ${task.completed ? '' : 'draggable="true"'}>
        <input type="checkbox" class="task-check" data-t-toggle="${esc(task.id)}" aria-label="${task.completed ? 'Not done after all' : 'Done'}: ${esc(task.title)}" ${task.completed ? 'checked' : ''} />
        <div class="pk-task-main">
          <button type="button" class="task-title" data-t-open="${esc(task.id)}">${esc(task.title)}</button>
          ${metaHtml(task, { courseColor, badge: Checklist.badge(task) })}
          ${Checklist.lines(task)}
        </div>
        <div class="pk-task-when">
          ${signsHtml(task)}
          ${high ? `<span class="pk-task-flag" role="img" title="High priority" aria-label="High priority">${icon('flag', 13)}</span>` : ''}
          <span class="task-due${when.late ? ' is-overdue' : ''}">${esc(when.main)}${when.sub ? `<small>${esc(when.sub)}</small>` : ''}</span>
        </div>
        <div class="pk-task-acts">
          ${task.completed ? '' : `<button type="button" data-t-plan="${esc(task.id)}" title="Choose the day to do it" aria-label="Choose the day to do ${esc(task.title)}">${icon('calendar', 16)}</button>`}
          <button type="button" data-t-more="${esc(task.id)}" title="More" aria-label="More for ${esc(task.title)}">${icon('more', 16)}</button>
        </div>
      </div>`;
  }

  /**
   * Makes the rows in `box` work, once, for every later redraw. `api`: { find, setDone, saveSteps, open, plan, change,
   * remove, sendOut, redraw, model, select?(id) }.
   */
  function wire(box, api, { signal } = {}) {
    const taskOf = (e) => {
      const row = e.target.closest?.('[data-task-id]');
      return row && box.contains(row) ? api.find(row.dataset.taskId) : null;
    };

    box.addEventListener('change', async (e) => {
      const check = e.target.closest('[data-t-toggle]');
      if (!check) return;
      const row = check.closest('[data-task-id]');
      const id = check.dataset.tToggle;
      const done = check.checked;
      check.disabled = true;
      // The tick is seen before the row leaves the list, and the keyboard goes on to the next one.
      const next = row?.nextElementSibling?.dataset?.taskId || row?.previousElementSibling?.dataset?.taskId || '';
      const hadFocus = row?.contains(pkRoot.document.activeElement);
      row?.classList.add(done ? 'is-leaving' : 'is-back');
      if (row && !pkRoot.matchMedia?.('(prefers-reduced-motion: reduce)').matches) await new Promise((r) => { setTimeout(r, LEAVE_MS); });
      const res = await api.setDone(id, done);
      if (!res?.success) return api.redraw();
      if (hadFocus) focusRow(box, next);
      return undefined;
    }, { signal });

    box.addEventListener('click', (e) => {
      const plan = e.target.closest('[data-t-plan]');
      const more = e.target.closest('[data-t-more]');
      const task = taskOf(e);
      if (!task) return;
      if (plan) pickPlan(task, plan, api);
      else if (more) menu(task, { anchor: more }, api);
      else if (e.target.closest('[data-t-open]') || !e.target.closest('button, input, label, a')) api.open(task.id);
    }, { signal });

    box.addEventListener('contextmenu', (e) => {
      const task = taskOf(e);
      if (!task || e.target.closest('input[type="text"]')) return;
      e.preventDefault();
      menu(task, { point: { x: e.clientX, y: e.clientY }, focusBack: e.target.closest('[data-task-id]') }, api);
    }, { signal });

    // Rows are one stop for Tab; the arrows go through them.
    box.addEventListener('keydown', (e) => {
      const row = e.target.closest('[data-task-id]');
      if (!row || e.target.matches('input[type="text"], textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
      const rows = [...box.querySelectorAll('[data-task-id]')];
      const at = rows.indexOf(row);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key];
      if (to !== undefined) {
        e.preventDefault();
        focusRow(box, rows[Math.max(0, Math.min(rows.length - 1, to))].dataset.taskId);
        return;
      }
      if (e.target !== row) return;
      const task = api.find(row.dataset.taskId);
      if (!task) return;
      const act = {
        Enter: () => api.open(task.id, { focus: true }),
        ' ': () => row.querySelector('[data-t-toggle]').click(),
        t: () => api.plan([task.id], task.planDate === Plan.dayOf(Date.now()) ? '' : Plan.dayOf(Date.now())),
        d: () => pickPlan(task, row.querySelector('[data-t-plan]') || row, api),
        ContextMenu: () => menu(task, { anchor: row.querySelector('[data-t-more]') }, api),
      }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!act) return;
      e.preventDefault();
      act();
    }, { signal });
  }

  function focusRow(box, id) {
    const row = id && box.querySelector(`[data-task-id="${CSS.escape(id)}"]`);
    const target = row || box.querySelector('[data-task-id]');
    if (!target) return;
    for (const el of box.querySelectorAll('[data-task-id][tabindex="0"]')) el.tabIndex = -1;
    target.tabIndex = 0;
    target.focus({ preventScroll: false });
    target.scrollIntoView({ block: 'nearest' });
  }

  function pickPlan(task, anchor, api) {
    pkRoot.PolyKitTaskDatePick.open({
      anchor,
      label: 'When will you do it?',
      value: task.planDate || '',
      clearLabel: task.planDate ? 'No planned day' : '',
      onPick: ({ day }) => api.plan([task.id], day),
    });
  }

  /** Everything a task can do, in the order people need it. */
  function menu(task, where, api) {
    const today = Plan.dayOf(Date.now());
    const items = [];
    const add = (label, run, extra = {}) => items.push({ label, run, ...extra });
    const course = task.coursework ? api.model.providerLabel(task.coursework.provider) : '';
    add('Open', () => api.open(task.id, { focus: true }));
    if (course && api.model.placeOf(task.coursework) === 'here') add(`Open in ${course}`, () => api.model.openCoursework(task.coursework));
    if (!task.completed) {
      items.push({ divider: true });
      if (task.planDate !== today) add('Do it today', () => api.plan([task.id], today));
      if (task.planDate !== Plan.addDays(today, 1)) add('Do it tomorrow', () => api.plan([task.id], Plan.addDays(today, 1)));
      const row = where.anchor?.closest('[data-task-id]') || where.focusBack;
      add('Choose a day…', () => pickPlan(task, row?.querySelector?.('[data-t-plan]') || row, api));
      if (task.planDate) add('No planned day', () => api.plan([task.id], ''));
      items.push({
        label: 'Priority',
        items: [['high', 'High'], ['normal', 'Normal'], ['low', 'Low']].filter(([id]) => id !== task.priority).map(([id, label]) => ({ label, run: () => api.change(task.id, { priority: id }) })),
      });
    }
    items.push({ divider: true });
    for (const a of api.addonActions(task)) add(a.label, a.run);
    if (task.dueDate) add('Send to your calendar app', () => api.sendOut(task.id));
    if (!task.coursework) add('Duplicate', () => api.duplicate(task));
    if (api.select) add('Select several', () => api.select(task.id));
    if (!api.model.isOwn(task)) {
      if (!task.virtual) add('Remove my changes', () => api.remove([task.id]), { danger: true });
    } else add('Delete', () => api.remove([task.id]), { danger: true });
    while (items.at(-1)?.divider) items.pop();
    pkRoot.PolyKitMenu.open({ ...where, label: task.title, items });
  }

  pkRoot.PolyKitTaskRows = { html, wire, menu, focusRow, whenOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitTaskRows;
})(typeof window !== 'undefined' ? window : globalThis);
