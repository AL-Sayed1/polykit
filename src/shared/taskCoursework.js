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
    const entry = (it, kind, due) => ({ provider: it.providerId, kind, id: String(it.id), title: it.title, due: due || 0, status: it.status || 'unknown', courseCode: it.courseCode || '', url: it.url || '', ...(kind === 'assessments' && it.assignmentId ? { gradedAs: String(it.assignmentId) } : {}) });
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
    const patch = {};
    if (it.due && it.due !== ref.due) Object.assign(patch, dueFields(it.due));
    if (it.title && ref.title && it.title !== ref.title && task.title === ref.title) patch.title = it.title;
    const [was, is] = [isOpen(ref.status), isOpen(it.status)];
    if (was && !is && !task.completed) patch.completed = true;
    if (!was && is && it.status !== 'unknown' && task.completed) patch.completed = false; // handed back to do again
    const next = refOf({ ...it, due: it.due || ref.due, status: it.status === 'unknown' ? ref.status : it.status });
    if (JSON.stringify(next) !== JSON.stringify(ref)) patch.coursework = next;
    return Object.keys(patch).length ? patch : null;
  }

  /**
   * { tasks, patches }: the person's tasks and the coursework not among them yet, and what to write so that linked tasks
   * follow their course ([{ id, patch, moved }], `moved` when the course gave it another date). A task made by hand or by
   * an older version for the same work is linked, so nothing shows twice.
   */
  function merge(tasks, list, now = Date.now()) {
    const byKey = new Map(list.map((it) => [Plan.courseworkKey(it), it]));
    const taken = new Set(tasks.filter((t) => t.coursework).map((t) => Plan.courseworkKey(t.coursework)));
    const patches = [];
    for (const task of tasks) {
      if (task.coursework) {
        const it = byKey.get(Plan.courseworkKey(task.coursework));
        const patch = it && follow(task, it);
        if (patch) patches.push({ id: task.id, patch, moved: Boolean(patch.dueDate) && !task.completed && task.coursework.due > 0 });
        continue;
      }
      if (task.repeat) continue;
      const same = list.filter((it) => !taken.has(Plan.courseworkKey(it)) && (Due.isCopyOf(task, { id: it.id, title: it.title, due: it.due * 1000 }) || (it.gradedAs && it.gradedAs === String(task.assignmentId))));
      if (same.length !== 1) continue; // two courses can share a number: better none than the wrong one
      taken.add(Plan.courseworkKey(same[0]));
      const linked = { ...task, coursework: { ...refOf(same[0]), due: 0, status: 'pending' } };
      patches.push({ id: task.id, patch: { ...follow(linked, same[0]), coursework: refOf(same[0]) }, moved: false });
    }
    const shown = list.filter((it) => !taken.has(Plan.courseworkKey(it)) && isShown(it, now));
    return { tasks: [...tasks, ...shown.map(asTask)], patches };
  }

  const api = Object.freeze({ items, itemOf, merge, asTask, isOpen });
  root.PolyKitTaskCoursework = api;
  if (node) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
