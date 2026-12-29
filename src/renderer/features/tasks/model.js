// PolyKit renderer feature: Tasks → what there is to do, and every change to it. The person's own tasks and the open
// coursework of any course addon are one list (shared/taskCoursework.js), so Tasks, Today, Calendar and the sidebar agree.
(function attachPolyKitTaskModel(pkRoot) {
  'use strict';

  const Plan = pkRoot.PolyKitTaskPlan || require('../../../shared/taskPlan');
  const Coursework = pkRoot.PolyKitTaskCoursework || require('../../../shared/taskCoursework');
  const Due = pkRoot.PolyKitDueDate || require('../../../shared/dueDate');

  /** create({ appApi, onChanged }): onChanged() draws every page that shows tasks again. */
  function create({ appApi, onChanged }) {
    const { polykit, state } = appApi;
    const slots = () => pkRoot.PolyKitAddonSlots;
    const toast = (msg, opts) => appApi.toast(msg, opts);

    /* ------------------------------------------------------------ reading */

    function work() {
      const read = (kind) => slots()?.courseworkData?.(kind) || [];
      return Coursework.items(read('assignments'), read('assessments'));
    }

    const merged = () => Coursework.merge(state.todos || [], work());

    /** Everything to do or done: the person's tasks, and the coursework that is not among them yet (`virtual`). */
    const all = () => merged().tasks;
    /** A task by its id. Coursework that is not in the list (no due date, handed in) can be opened too. */
    function find(id) {
      const listed = all().find((t) => t.id === id);
      if (listed || !String(id).startsWith('work:')) return listed || null;
      return work().map(Coursework.asTask).find((t) => t.id === id) || null;
    }

    /** Several tasks by their ids, without those that are gone. */
    function findMany(ids) {
      const listed = new Map(all().map((t) => [t.id, t]));
      return ids.map((id) => listed.get(id) || find(id)).filter(Boolean);
    }

    /** The task of one assignment or quiz ({ provider, kind, id }), or null when no course has it. */
    function findWork({ provider, kind, id }) {
      const it = Coursework.itemOf(work(), { provider, kind, id: String(id) });
      return it ? Coursework.taskOf(all(), it) || Coursework.asTask(it) : null;
    }

    const forToday = () => all().filter((t) => Plan.isForToday(t));

    /** The courses to choose from: [{ code, title }], from the timetable, the course addons and the tasks. */
    function courses() {
      const by = new Map();
      const add = (code, title = '') => {
        const key = String(code || '').trim().toUpperCase();
        if (key && !by.get(key)) by.set(key, String(title || '').trim());
      };
      for (const c of slots()?.courseworkData?.('courses') || []) add(c.code, c.title);
      for (const c of state.classSchedule?.courses || []) if (c.subject && c.courseNumber) add(`${c.subject}${c.courseNumber}`, c.title);
      for (const d of state.studyDecks || []) if (String(d.courseCode || '').toUpperCase() !== 'GENERAL') add(d.courseCode);
      for (const t of state.todos || []) add(t.courseCode);
      return [...by].map(([code, title]) => ({ code, title: title.toUpperCase() === code ? '' : title })).sort((a, b) => a.code.localeCompare(b.code));
    }

    /** What the line parser needs to know the courses by name. */
    function spokenCourses() {
      const out = [];
      const seen = new Set();
      const add = (code, title) => {
        const key = String(code || '').trim().toUpperCase();
        if (!key || seen.has(key)) return;
        seen.add(key);
        out.push({ shortname: key, fullname: String(title || code).trim() });
      };
      for (const c of state.classSchedule?.courses || []) if (c.subject && c.courseNumber) add(`${c.subject}${c.courseNumber}`, c.title);
      for (const d of state.studyDecks || []) if (String(d.courseCode || '').toUpperCase() !== 'GENERAL') add(d.courseCode, d.title);
      for (const c of slots()?.spotlightCourses?.() || []) add(c?.code || c?.shortname, c?.title || c?.fullname);
      for (const c of courses()) add(c.code, c.title);
      return out;
    }

    /* ------------------------------------------------------------ changing */

    const take = (res) => {
      if (!res?.success) return false;
      state.todos = res.todos || [];
      state.studyNeedsRefresh = true;
      return true;
    };

    async function add(fields) {
      const res = await polykit.tasks.create(fields);
      if (take(res)) onChanged();
      else toast(res?.message || 'Could not add the task');
      return res;
    }

    /**
     * Changes a task. Coursework nobody touched yet becomes a task first, so the answer's `todo.id` can be a new one.
     * expectedRevision: the version the person was looking at; a newer one is never overwritten. draw: false when more follow.
     */
    async function change(id, patch, { expectedRevision, quiet = false, draw = true } = {}) {
      const task = find(id);
      if (!task) return { success: false, message: 'This task is gone.' };
      const res = task.virtual
        ? await polykit.tasks.create({ title: task.title, dueDate: task.dueDate, dueTime: task.dueTime, courseCode: task.courseCode, coursework: task.coursework, ...(task.completed ? { completed: true } : {}), ...patch })
        : await polykit.tasks.update(id, { ...patch, ...(expectedRevision === undefined ? {} : { expectedRevision }) });
      if (take(res)) {
        if (draw) onChanged();
      } else if (res?.code !== 'REVISION_CONFLICT' && !quiet) toast(res?.message || 'Could not change the task');
      return res;
    }

    /**
     * Undo for a change to `task` that was saved as `made`. Coursework that only became a task through that change is
     * plain coursework again, unless something was added to it since.
     */
    async function putBack(task, made, patch) {
      const now = (state.todos || []).find((t) => t.id === made.id);
      if (!task.virtual || !now || now.rev !== made.rev) return change(made.id, patch);
      const res = await polykit.tasks.deleteMany([made.id]);
      if (take(res)) onChanged();
      return res;
    }

    async function setDone(id, done) {
      const task = find(id);
      if (!task || Boolean(task.completed) === done) return null;
      const res = await change(id, { completed: done });
      if (!res?.success) return res;
      const next = res.next ? `Done. Next one: ${Due.label(res.next)}` : `Done: ${task.title}`;
      if (done) toast(next, { actionLabel: 'Undo', onAction: () => putBack(task, res.todo, { completed: false }) });
      return res;
    }

    /** Sets the day to do several tasks, with Undo. */
    async function plan(ids, day) {
      const before = findMany(ids);
      if (!before.length) return;
      const own = before.filter((t) => !t.virtual);
      const planOwn = (days) => polykit.tasks.planMany(own.map(({ id, planDate = '' }) => ({ id, planDate: days ?? planDate })));
      const res = own.length ? await planOwn(day) : { success: true, todos: state.todos };
      if (!take(res)) {
        toast(res?.message || 'Could not plan the tasks');
        return;
      }
      const made = [];
      for (const task of before.filter((t) => t.virtual)) {
        const added = await change(task.id, { planDate: day }, { draw: false });
        if (added?.success) made.push([task, added.todo]);
      }
      onChanged();
      const when = day ? Due.label({ dueDate: day }).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase()) : '';
      const what = before.length === 1 ? '' : `${before.length} tasks `;
      toast(day ? `Planned ${what}for ${when}` : `No planned day${what ? ` for ${before.length} tasks` : ''}`, {
        actionLabel: 'Undo',
        onAction: async () => {
          for (const [task, todo] of made) await putBack(task, todo, { planDate: '' });
          if (own.length && take(await planOwn())) onChanged();
        },
      });
    }

    /** Gives a task another due date, with Undo. */
    async function moveDue(id, day) {
      const { dueDate } = find(id);
      const res = await change(id, { dueDate: day });
      if (res?.success) toast(`Due ${Due.label(res.todo).replace(/^(Today|Tomorrow)/, (w) => w.toLowerCase())}`, { actionLabel: 'Undo', onAction: () => change(id, { dueDate }) });
    }

    /* ------------------------------------------------------------ following the courses */

    const sent = new Map(); // task id -> the last change written for it, so a refused one is not tried again and again
    let following = null;

    /** Writes what the courses changed: a moved date, a hand-in. Runs after a sync and whenever the list is drawn. */
    function follow() {
      if (following || !state.tasksLoaded) return following;
      const due = merged().patches.filter(({ id, patch }) => sent.get(id) !== JSON.stringify(patch));
      if (!due.length) return null;
      following = (async () => {
        const moved = [];
        for (const { id, patch, moved: isMoved } of due) {
          sent.set(id, JSON.stringify(patch));
          const res = await polykit.tasks.update(id, patch).catch(() => null);
          if (take(res) && isMoved) moved.push(res.todo);
        }
        following = null;
        onChanged();
        if (moved.length === 1) toast(`Your course moved “${moved[0].title}” to ${Due.label(moved[0])}`, { duration: 6000 });
        else if (moved.length) toast(`Your courses moved ${moved.length} due dates`, { duration: 6000 });
      })();
      return following;
    }

    /**
     * Where the coursework of a task is: 'here', 'other' (another account of that addon, on another computer) or 'away'
     * (nobody is signed in to it on this computer, or its addon is not here).
     */
    function placeOf({ provider, account = '' }) {
      const now = slots()?.courseworkAccount?.(provider);
      if (now === undefined || now === null) return account ? 'away' : 'here';
      if (!account || now === account) return 'here';
      return now ? 'other' : 'away';
    }
    /** A task the person can delete: their own, or course work that this computer's courses would not bring back. */
    const isOwn = (task) => !task.virtual && (!task.coursework || placeOf(task.coursework) !== 'here');

    /** Opens the course's own page of a task's coursework. */
    const openCoursework = ({ provider, kind, id }) => slots()?.courseworkOpenItem?.({ providerId: provider, kind, id });
    const providerLabel = (id) => (slots()?.courseworkProviders?.() || []).find((p) => p.id === id)?.label || 'your course';

    return { all, find, findMany, findWork, forToday, courses, spokenCourses, add, change, setDone, putBack, plan, moveDue, follow, placeOf, isOwn, openCoursework, providerLabel };
  }

  pkRoot.PolyKitTaskModel = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitTaskModel;
})(typeof window !== 'undefined' ? window : globalThis);
