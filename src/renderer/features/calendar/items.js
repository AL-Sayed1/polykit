// PolyKit renderer feature: Calendar → what is on each day: tasks, classes, calendar feeds, and the layers of addons, as
// one sorted list. Calendar, Today's calendar and the week in Tasks all read it, so they always agree.
//
//   { type, dateKey, sortTime 'HH:MM', endTime, allDay, timeLabel, title, sub, location, color, completed }
//   a task adds       todoId, planned (true on the day it is planned for, when that is not the due day), taskId
//   coursework adds   providerId, itemKind, itemId (what courseworkOpenItem needs)
(function attachPolyKitCalendarItems(pkRoot) {
  'use strict';

  const Plan = pkRoot.PolyKitTaskPlan || require('../../../shared/taskPlan');
  const Due = pkRoot.PolyKitDueDate || require('../../../shared/dueDate');

  /** create({ state, tasks() }): tasks() is the whole list, coursework included (features/tasks/model.js). */
  function create({ state, tasks, formatHhmm, safeText }) {
    const slots = () => pkRoot.PolyKitAddonSlots;
    const isOn = (key) => (key in state.calLayers ? Boolean(state.calLayers[key]) : true);

    /** Course addons whose own layer is switched off: their coursework is not shown as tasks either. */
    function hiddenProviders() {
      const layers = slots()?.calendarLayers?.() || [];
      const off = new Set(layers.filter((l) => !isOn(l.key)).map((l) => l.addonId));
      const shown = new Set(layers.filter((l) => isOn(l.key)).map((l) => l.addonId));
      return new Set((slots()?.courseworkProviders?.() || []).filter((p) => off.has(p.addonId) && !shown.has(p.addonId)).map((p) => p.id));
    }

    function taskItems(from, to) {
      const out = [];
      const hidden = hiddenProviders();
      for (const t of tasks()) {
        if (t.virtual && hidden.has(t.coursework.provider)) continue;
        const due = Plan.day(t.dueDate);
        const plan = t.completed ? '' : Plan.day(t.planDate);
        const base = {
          type: 'task',
          todoId: t.id,
          title: t.title,
          sub: t.courseCode || (t.priority === 'high' ? 'High priority' : 'Task'),
          color: 'var(--accent)',
          completed: Boolean(t.completed),
          notes: t.notes || '',
          ...(t.coursework ? { providerId: t.coursework.provider, itemKind: t.coursework.kind, itemId: t.coursework.id, work: t.coursework } : {}),
        };
        if (due && due >= from && due <= to) {
          out.push({ ...base, dateKey: due, sortTime: t.dueTime || '23:59', endTime: '', allDay: !t.dueTime, timeLabel: t.dueTime || 'All day' });
        }
        if (plan && plan !== due && plan >= from && plan <= to) {
          out.push({ ...base, planned: true, dateKey: plan, sortTime: '00:01', endTime: '', allDay: true, timeLabel: due ? `Due ${Due.label(t)}` : 'To do' });
        }
      }
      return out;
    }

    function classItems(from, to) {
      const out = [];
      const { meetsOn } = pkRoot.PolyKitClassSchedule;
      for (let day = from; day <= to; day = Plan.addDays(day, 1)) {
        const date = new Date(`${day}T00:00:00`);
        for (const c of state.classSchedule.courses) {
          for (const m of c.meetings || []) {
            if (!meetsOn(state.classSchedule, m, date)) continue;
            const begin = formatHhmm(m.beginTime);
            const end = formatHhmm(m.endTime);
            out.push({
              type: 'schedule',
              dateKey: day,
              sortTime: begin || '08:00',
              endTime: end || '',
              allDay: !begin,
              timeLabel: begin && end ? `${begin}–${end}` : 'Class',
              title: `${c.subject} ${c.courseNumber}`,
              sub: c.title || 'Class',
              location: safeText(m.locationLabel, 'Online / TBA'),
              color: 'var(--green)',
            });
          }
        }
      }
      return out;
    }

    function eventItems(from, to) {
      const out = [];
      const off = new Set([...(state.icsSubscriptions || []), ...(state.importedCalendars || [])].filter((s) => s.enabled === false).map((s) => s.id));
      const [startMs, endMs] = [new Date(`${from}T00:00:00`).getTime(), new Date(`${to}T23:59:59.999`).getTime()];
      for (const ev of state.calendarEvents || []) {
        if (ev.subscriptionId && off.has(ev.subscriptionId)) continue;
        const start = new Date(ev.startIso);
        if (Number.isNaN(start.getTime())) continue;
        const time = Plan.timeOf(start);
        const until = ev.endIso && !ev.allDay ? new Date(ev.endIso) : null;
        for (const day of pkRoot.PolyKitCalendarEvents.daysOf(ev, startMs, endMs)) {
          out.push({
            type: 'ics',
            dateKey: day,
            sortTime: ev.allDay ? '00:00' : time,
            endTime: until > start && Plan.dayOf(until) === day ? Plan.timeOf(until) : '',
            allDay: Boolean(ev.allDay),
            timeLabel: ev.allDay ? 'All day' : time,
            title: ev.title,
            sub: ev.sourceLabel || 'Calendar',
            location: ev.location || '',
            color: ev.color || 'var(--blue)',
            url: ev.webLink || undefined,
          });
        }
      }
      return out;
    }

    function layerItems(from, to) {
      const out = [];
      const [start, end] = [new Date(`${from}T00:00:00`), new Date(`${to}T00:00:00`)];
      for (const layer of slots()?.calendarLayers?.() || []) {
        if (!isOn(layer.key)) continue;
        out.push(...slots().calendarItems(layer, start, end, Plan.dayOf).filter((it) => it.dateKey >= from && it.dateKey <= to));
      }
      return out;
    }

    /** Coursework of addons that have no calendar layer of their own. */
    function courseworkItems(from, to) {
      const layered = new Set((slots()?.calendarLayers?.() || []).map((l) => l.addonId));
      const addonOf = new Map((slots()?.courseworkProviders?.() || []).map((p) => [p.id, p.addonId]));
      const out = [];
      const add = (it, kind, epoch, label, done) => {
        if (!epoch || layered.has(addonOf.get(it.providerId) || it.providerId)) return;
        const day = Plan.dayOf(epoch * 1000);
        if (day < from || day > to) return;
        const time = Plan.timeOf(epoch * 1000);
        out.push({
          type: 'coursework',
          providerId: it.providerId || '',
          itemKind: kind,
          itemId: it.id,
          account: it.account || '',
          dateKey: day,
          sortTime: time,
          endTime: '',
          allDay: false,
          timeLabel: `${label} ${time}`,
          title: it.title,
          sub: it.courseCode || (kind === 'assessments' ? 'Quiz' : 'Assignment'),
          color: 'var(--red)',
          completed: done,
          url: it.url || undefined,
        });
      };
      for (const a of slots()?.courseworkData?.('assignments') || []) add(a, 'assignments', a.dueAt, 'Due', a.status === 'submitted' || a.status === 'graded');
      for (const q of slots()?.courseworkData?.('assessments') || []) add(q, 'assessments', q.closeAt || q.openAt, q.closeAt ? 'Quiz' : 'Opens', false);
      return out;
    }

    /** A piece of coursework is one thing: where its task shows, the course's own entry does not. */
    function withoutCopies(items) {
      const shown = items.filter((it) => it.todoId);
      return items.filter((it) => it.todoId || !it.itemKind || !shown.some((t) => (t.work
        ? Due.isCopyOf({ coursework: t.work, completed: t.completed }, { id: it.itemId, provider: it.providerId, kind: it.itemKind, account: it.account, title: it.title })
        : t.dateKey === it.dateKey && Due.isCopyOf({ title: t.title, dueDate: t.dateKey }, { id: it.itemId, title: it.title, due: new Date(`${it.dateKey}T00:00:00`).getTime() }))));
    }

    /** Everything from one day to another ('YYYY-MM-DD', both included), sorted. tasks: false leaves the tasks out. */
    function between(from, to, { withTasks = true } = {}) {
      const items = [
        ...(withTasks && state.calLayers.tasks ? taskItems(from, to) : []),
        ...(state.calLayers.schedule && Array.isArray(state.classSchedule?.courses) ? classItems(from, to) : []),
        ...(state.calLayers.ics ? eventItems(from, to) : []),
        ...layerItems(from, to),
        ...courseworkItems(from, to),
      ];
      const shown = withTasks ? withoutCopies(items) : items.filter((it) => !it.itemKind);
      return shown.sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.sortTime.localeCompare(b.sortTime));
    }

    return { between, isOn };
  }

  pkRoot.PolyKitCalendarItems = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitCalendarItems;
})(typeof window !== 'undefined' ? window : globalThis);
