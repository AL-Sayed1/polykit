// What a task is beyond its due date: the day the person means to do it, the reminders they set, what is linked to it and
// the coursework it stands for. Pure (UMD), shared by the task store, the notifier and every page that shows tasks.
//
//   planDate    'YYYY-MM-DD', the day to do it. The due date stays what it is.
//   reminders   [{ at: 'YYYY-MM-DDTHH:MM' } | { daysBefore: 0-30, time: 'HH:MM' }]; the second kind follows the due date.
//   links       [{ kind: 'page', id, title } | { kind: 'web', url, title } | a file as in shared/noteMaterials.js]
//   coursework  { provider, kind: 'assignments' | 'assessments', id, title, due (seconds), status, account?, asOf? }: the
//               course's own item. `account` says whose it is (courseworkSchema.accountKey), since the same number is other
//               work at another school; `asOf` (seconds) is how new what it says is.
//   reminded    'YYYY-MM-DDTHH:MM', the last reminder that was given, so another computer does not give it again.
//   completedAt when it was finished (ISO).
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const Due = root.PolyKitDueDate || (node ? require('./dueDate') : null);
  const Materials = root.PolyKitNoteMaterials || (node ? require('./noteMaterials') : null);

  const MAX_REMINDERS = 5;
  const MAX_LINKS = 20;
  const WEEK = 7;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  const AT_RE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;
  const ACCOUNT_RE = /^[a-z0-9]{1,16}(\.[a-z0-9]{1,16})?$/;
  const PROVIDER_RE = /^[a-z][a-z0-9-]{0,39}$/;

  const pad = (n) => String(n).padStart(2, '0');
  const dayOf = (when) => {
    const d = new Date(when);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const timeOf = (when) => {
    const d = new Date(when);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  /** A calendar day that exists, or ''. */
  const day = (value) => {
    const text = String(value || '').trim();
    if (!DAY_RE.test(text)) return '';
    const d = new Date(`${text}T12:00:00`);
    return !Number.isNaN(d.getTime()) && dayOf(d) === text ? text : '';
  };
  const addDays = (ymd, n) => {
    const [y, m, d] = ymd.split('-').map(Number);
    return dayOf(new Date(y, m - 1, d + n, 12));
  };
  /** Whole days from one day to another (a clock change does not matter). */
  const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

  /* ------------------------------------------------------------ the day to do it */

  const SECTIONS = Object.freeze([
    ['overdue', 'Overdue'],
    ['today', 'Today'],
    ['week', 'Next 7 days'],
    ['later', 'Later'],
    ['none', 'No date'],
  ]);

  /**
   * The day a task belongs to: the planned one, or the due date. A plan never hides a deadline that comes first, and a
   * planned day that has passed moves on to today. '' without either.
   */
  function workDay(task, now = Date.now()) {
    const today = dayOf(now);
    const due = day(task?.dueDate);
    const plan = day(task?.planDate);
    if (!plan) return due;
    if (plan < today) return due && due < today ? due : today;
    return due && due >= today && due < plan ? due : plan;
  }

  /** 'overdue' | 'today' | 'week' | 'later' | 'none'. Late work the person planned for a coming day waits there. */
  function sectionOf(task, now = Date.now()) {
    const today = dayOf(now);
    if (Due.isOverdue(task, now) && !(day(task.planDate) >= today)) return 'overdue';
    const on = workDay(task, now);
    if (!on) return 'none';
    if (on <= today) return 'today';
    return daysBetween(today, on) <= WEEK ? 'week' : 'later';
  }

  /** The day first, then the due moment, then the priority. */
  function compare(a, b, now = Date.now()) {
    const [x, y] = [workDay(a, now) || '9999', workDay(b, now) || '9999'];
    return x === y ? Due.compare(a, b) : x < y ? -1 : 1;
  }

  /** The tasks still to do, in their sections: [{ id, label, tasks }], without the empty ones. */
  function sections(tasks, now = Date.now()) {
    const by = new Map(SECTIONS.map(([id]) => [id, []]));
    for (const task of tasks) if (!task.completed) by.get(sectionOf(task, now)).push(task);
    return SECTIONS.map(([id, label]) => ({ id, label, tasks: by.get(id).sort((a, b) => compare(a, b, now)) })).filter((s) => s.tasks.length);
  }

  /** Whether it wants doing today: late, due today or planned for today. */
  const isForToday = (task, now = Date.now()) => !task.completed && ['overdue', 'today'].includes(sectionOf(task, now));

  /* ------------------------------------------------------------ reminders */

  /** The list with every entry checked. An entry that is no reminder throws, so a mistake is not lost unseen. */
  function reminders(value) {
    if (value === null || value === undefined) return [];
    if (!Array.isArray(value)) throw new Error('reminders must be a list.');
    const out = [];
    const seen = new Set();
    for (const entry of value) {
      let clean = null;
      if (AT_RE.test(String(entry?.at || '')) && day(String(entry.at).slice(0, 10))) clean = { at: String(entry.at) };
      else if (entry?.daysBefore !== undefined && TIME_RE.test(String(entry.time || ''))) {
        const n = Math.round(Number(entry.daysBefore));
        if (n >= 0 && n <= 30) clean = { daysBefore: n, time: String(entry.time) };
      }
      if (!clean) throw new Error('A reminder is { at: "YYYY-MM-DDTHH:MM" } or { daysBefore: 0-30, time: "HH:MM" }.');
      const key = JSON.stringify(clean);
      if (!seen.has(key)) out.push(clean);
      seen.add(key);
    }
    if (out.length > MAX_REMINDERS) throw new Error(`A task can have up to ${MAX_REMINDERS} reminders.`);
    return out;
  }

  /** The moment ('YYYY-MM-DDTHH:MM') a reminder is for, or '' when it counts from a due date the task does not have. */
  function reminderAt(reminder, task) {
    if (reminder.at) return reminder.at;
    const due = day(task?.dueDate);
    return due ? `${addDays(due, -reminder.daysBefore)}T${reminder.time}` : '';
  }

  /** The moment of the last reminder given, or ''. */
  const reminded = (value) => (AT_RE.test(String(value || '')) ? String(value) : '');

  /** [{ reminder, at, ms }] of a task, soonest first. */
  function reminderTimes(task) {
    return (task?.reminders || [])
      .map((reminder) => ({ reminder, at: reminderAt(reminder, task) }))
      .filter((r) => r.at)
      .map((r) => ({ ...r, ms: new Date(`${r.at}:00`).getTime() }))
      .sort((a, b) => a.ms - b.ms);
  }

  /** The times worth offering for this task, all still to come: [{ label, reminder }]. */
  function reminderChoices(task, now = Date.now()) {
    const today = dayOf(now);
    const choices = [
      ['This evening', { at: `${today}T18:00` }],
      ['Tomorrow morning', { at: `${addDays(today, 1)}T08:00` }],
      ['The evening before it is due', { daysBefore: 1, time: '18:00' }],
      ['The morning it is due', { daysBefore: 0, time: '08:00' }],
    ];
    const plan = day(task?.planDate);
    if (plan && plan > addDays(today, 1)) choices.splice(2, 0, ['The morning you do it', { at: `${plan}T08:00` }]);
    const seen = new Set((task?.reminders || []).map((r) => reminderAt(r, task)));
    return choices.map(([label, reminder]) => ({ label, reminder, at: reminderAt(reminder, task) })).filter((c) => {
      const fits = c.at && new Date(`${c.at}:00`).getTime() > now + 5 * 60000 && !seen.has(c.at);
      if (fits) seen.add(c.at);
      return fits;
    });
  }

  /* ------------------------------------------------------------ links */

  function link(entry) {
    const title = String(entry?.title || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (entry?.kind === 'page') {
      const id = String(entry.id || '');
      if (!/^[\w-]{1,80}$/.test(id)) throw new Error('A linked page needs its id.');
      return { kind: 'page', id, title };
    }
    if (entry?.kind === 'web') {
      let url;
      try {
        url = new URL(String(entry.url || ''));
      } catch {
        throw new Error('That is not a web address.');
      }
      if (!/^https?:$/.test(url.protocol) || url.href.length > 2000) throw new Error('A link must start with http or https.');
      return { kind: 'web', url: url.href, title: title || url.hostname.replace(/^www\./, '') };
    }
    return Materials.normalize(entry);
  }

  const linkKey = (entry) => (entry.kind === 'page' ? `page:${entry.id}` : entry.kind === 'web' ? `web:${entry.url}` : Materials.keyOf(entry));

  function links(value) {
    if (value === null || value === undefined) return [];
    if (!Array.isArray(value)) throw new Error('links must be a list.');
    const by = new Map();
    for (const entry of value) {
      const clean = link(entry);
      if (!by.has(linkKey(clean))) by.set(linkKey(clean), clean);
    }
    if (by.size > MAX_LINKS) throw new Error(`A task can have up to ${MAX_LINKS} links.`);
    return [...by.values()];
  }

  /* ------------------------------------------------------------ coursework */

  /** The course item a task stands for, or null. */
  function coursework(value) {
    if (!value) return null;
    const provider = String(value.provider || '');
    const kind = String(value.kind || 'assignments');
    const id = String(value.id ?? '').trim();
    if (!PROVIDER_RE.test(provider) || !['assignments', 'assessments'].includes(kind) || !id || id.length > 80) {
      throw new Error('coursework must be { provider, kind: "assignments" or "assessments", id }.');
    }
    const due = Math.floor(Number(value.due) || 0);
    const account = ACCOUNT_RE.test(String(value.account || '')) ? String(value.account) : '';
    const asOf = Math.floor(Number(value.asOf) || 0);
    return {
      provider,
      kind,
      id,
      title: String(value.title || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      due: due > 0 ? due : 0,
      status: /^[a-z]{1,24}$/.test(String(value.status || '')) ? String(value.status) : 'unknown',
      ...(account ? { account } : {}),
      ...(asOf > 0 ? { asOf } : {}),
    };
  }

  const courseworkKey = (ref) => (ref ? `${ref.provider}:${ref.account ? `${ref.account}:` : ''}${ref.kind}:${ref.id}` : '');

  /* ------------------------------------------------------------ repeating */

  /** What the next task of a repeating one gets: everything moves on by as many days as the due date did. */
  function forNext(task, nextDue) {
    const by = daysBetween(day(task.dueDate), nextDue);
    const plan = day(task.planDate);
    const moved = (task.reminders || []).map((r) => (r.at ? { at: `${addDays(r.at.slice(0, 10), by)}${r.at.slice(10)}` } : { ...r }));
    return {
      ...(plan ? { planDate: addDays(plan, by) } : {}),
      ...(moved.length ? { reminders: moved } : {}),
      ...(task.links?.length ? { links: structuredClone(task.links) } : {}),
    };
  }

  const api = Object.freeze({
    MAX_REMINDERS, MAX_LINKS, SECTIONS, day, dayOf, timeOf, addDays, daysBetween, workDay, sectionOf, sections, compare, isForToday,
    reminders, reminderAt, reminded, reminderTimes, reminderChoices, link, linkKey, links, coursework, courseworkKey, forNext,
  });
  root.PolyKitTaskPlan = api;
  if (node) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
