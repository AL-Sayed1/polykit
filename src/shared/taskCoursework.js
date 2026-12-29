// Coursework among the tasks. An assignment or quiz any course addon supplies is something to do like any other, so it
// shows in Tasks by itself. It becomes a task of its own only when the person adds something to it (a day, a reminder, a
// tick); that task then follows the course: a moved due date moves it, and work handed in finishes it. Pure (UMD).
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const Plan = root.PolyKitTaskPlan || (node ? require('./taskPlan') : null);
  const Due = root.PolyKitDueDate || (node ? require('./dueDate') : null);
  const LATE_DAYS = 14; // older work that was never handed in is history, not something to do

  const isOpen = (status) => status !== 'submitted' && status !== 'graded';

  /** The normalized assignments and quizzes (shared/courseworkSchema.js) as one list, each piece of work once. */
  function items(assignments = [], assessments = []) {
    const quizzes = new Set(assessments.filter((q) => q.assignmentId).map((q) => `${q.providerId}:${q.assignmentId}`));
    const entry = (it, kind, due) => ({ provider: it.providerId, kind, id: String(it.id), title: it.title, due: due || 0, status: it.status || 'unknown', courseCode: it.courseCode || '', url: it.url || '', account: it.account || '', asOf: it.asOf || 0, ...(kind === 'assessments' && it.assignmentId ? { gradedAs: String(it.assignmentId) } : {}) });
    return [
      ...assignments.filter((a) => !quizzes.has(a.key)).map((a) => entry(a, 'assignments', a.dueAt)),
      ...assessments.map((q) => entry(q, 'assessments', q.closeAt)),
    ];
  }

  /** The entry for an assignment or quiz. A quiz that is graded as an assignment answers to both. */
  const itemOf = (list, { provider, kind, id }) => list.find((it) => it.provider === provider && it.kind === kind && it.id === id)
    || (kind === 'assignments' && list.find((it) => it.provider === provider && it.gradedAs === id)) || null;

  const dueFields = (due) => (due ? { dueDate: Plan.dayOf(due * 1000), dueTime: Plan.timeOf(due * 1000) } : { dueDate: '', dueTime: '' });
  const refOf = (it) => Plan.coursework(it);
  /** When it was read is only written along with something else, or every sync would change every task. */
  const sameRef = (a, b) => JSON.stringify({ ...a, asOf: 0 }) === JSON.stringify({ ...b, asOf: 0 });
  const asItem = (it) => ({ id: it.id, provider: it.provider, kind: it.kind, account: it.account, title: it.title, due: it.due * 1000 });

  /** Whether a piece of coursework belongs in the list by itself: still open, with a date, and not long past. */
  function isShown(it, now) {
    if (!it.due || !isOpen(it.status)) return false;
    const ago = now / 1000 - it.due;
    if (ago <= 0) return true;
    return it.kind === 'assignments' && it.status !== 'unknown' && ago < LATE_DAYS * 86400; // a closed quiz cannot be done any more
  }

  /** A piece of coursework nobody has touched, in the shape of a task. `virtual`: it is not in the task store. */
  const asTask = (it) => ({
    id: `work:${Plan.courseworkKey(it)}`,
    virtual: true,
    title: it.title,
    notes: '',
    ...dueFields(it.due),
    courseCode: it.courseCode,
    priority: 'normal',
    isExam: false,
    linkedDeckIds: [],
    completed: !isOpen(it.status),
    coursework: refOf(it),
  });

  /** What must change in a task so that it says what its course says, or null. */
  function follow(task, it) {
    const ref = task.coursework;
    // Another computer has heard from the course since: what is known here is older, and would only undo that.
    if (ref.asOf && it.asOf && it.asOf < ref.asOf) return null;
    const patch = {};
    if (it.due && it.due !== ref.due) Object.assign(patch, dueFields(it.due));
    if (it.title && ref.title && it.title !== ref.title && task.title === ref.title) patch.title = it.title;
    const [was, is] = [isOpen(ref.status), isOpen(it.status)];
    if (was && !is && !task.completed) patch.completed = true;
    if (!was && is && it.status !== 'unknown' && task.completed) patch.completed = false; // handed back to do again
    const next = refOf({ ...it, due: it.due || ref.due, status: it.status === 'unknown' ? ref.status : it.status });
    if (!sameRef(next, ref)) patch.coursework = next;
    return Object.keys(patch).length ? patch : null;
  }

  /**
   * { tasks, patches }: the person's tasks and the coursework not among them yet, and what to write so that linked tasks
   * follow their course ([{ id, patch, moved }], `moved` when the course gave it another date). A task made by hand or by
   * an older version for the same work is linked, so nothing shows twice. A task of another account (it came from the
   * person's other computer) is left as it is; while it is open, this account's view of the same work does not show too.
   */
  function merge(tasks, list, now = Date.now()) {
    const byKey = new Map(list.map((it) => [Plan.courseworkKey(it), it]));
    const taken = new Set(tasks.filter((t) => t.coursework).map((t) => Plan.courseworkKey(t.coursework)));
    const patches = [];
    /** For a task from before its course said whose it is: the one piece of work here that it must be. */
    const unclaimed = (ref) => {
      const like = ref.account ? [] : list.filter((it) => !taken.has(Plan.courseworkKey(it)) && Due.workMatch(ref, asItem(it)) === 'maybe');
      if (like.length !== 1) return null;
      taken.add(Plan.courseworkKey(like[0]));
      return like[0];
    };
    // Only work with the name or the number of a task can be the same: with hundreds of both, comparing each pair is slow.
    const like = new Map();
    const index = (key, it) => like.set(key, [...(like.get(key) || []), it]);
    for (const it of list) {
      index(`name ${Due.plainName(it.title)}`, it);
      index(`id ${it.id}`, it);
      if (it.gradedAs) index(`id ${it.gradedAs}`, it);
    }
    const near = (task) => [...new Set([`id ${task.assignmentId}`, ...Due.namesOf(task).map((n) => `name ${n}`)].flatMap((key) => like.get(key) || []))];
    for (const task of tasks) {
      if (task.coursework) {
        const it = byKey.get(Plan.courseworkKey(task.coursework)) || unclaimed(task.coursework);
        const patch = it && follow(task, it);
        if (patch) patches.push({ id: task.id, patch, moved: Boolean(patch.dueDate) && !task.completed && task.coursework.due > 0 });
        continue;
      }
      if (task.repeat) continue;
      const same = near(task).filter((it) => !taken.has(Plan.courseworkKey(it)) && (Due.isCopyOf(task, asItem(it)) || (it.gradedAs && it.gradedAs === String(task.assignmentId))) && (!it.account || Due.looksLike(task, asItem(it)))); // another school can have the same number
      if (same.length !== 1) continue; // two courses can share a number: better none than the wrong one
      taken.add(Plan.courseworkKey(same[0]));
      const linked = { ...task, coursework: { ...refOf(same[0]), due: 0, status: 'pending' } };
      patches.push({ id: task.id, patch: { ...follow(linked, same[0]), coursework: refOf(same[0]) }, moved: false });
    }
    const open = tasks.filter((t) => t.coursework && !t.completed);
    const shown = list.filter((it) => !taken.has(Plan.courseworkKey(it)) && isShown(it, now) && !open.some((t) => Due.isCopyOf(t, asItem(it))));
    return { tasks: [...tasks, ...shown.map(asTask)], patches };
  }

  /** The person's task for a piece of coursework: its own, or an open one from another account of the same site. */
  function taskOf(tasks, it) {
    const mine = tasks.filter((t) => t.coursework);
    return mine.find((t) => Plan.courseworkKey(t.coursework) === Plan.courseworkKey(it)) || mine.find((t) => Due.isCopyOf(t, asItem(it))) || null;
  }

  const api = Object.freeze({ items, itemOf, merge, asTask, taskOf, isOpen });
  root.PolyKitTaskCoursework = api;
  if (node) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
