// What Kip knows about today: one plain picture of it, built from what the app already holds. The director compares two
// of these to notice what changed; his channels, his quick buttons and the words in his lines read them. Pure.
(function (root) {
  'use strict';
  const Schedule = () => root.PolyKitClassSchedule || require('../../shared/classSchedule.js');
  const DueDate = () => root.PolyKitDueDate || require('../../shared/dueDate.js');
  const Reminders = () => root.PolyKitKipReminders || require('../../shared/kipReminders.js');

  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  const CLASS_LEAD_MIN = 10;
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const plain = (v) => String(v ?? '').replace(/\s*[\u2013\u2014]\s*/g, ', ').trim();
  const NAME_MAX = 56;

  /** A name for a line he says: a very long one ends at a word. */
  function named(v) {
    const text = plain(v);
    return text.length <= NAME_MAX ? text : `${text.slice(0, NAME_MAX).replace(/\s+\S*$/, '')}…`;
  }
  const pad = (n) => String(n).padStart(2, '0');
  const hhmm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const s = (n) => (n === 1 ? '' : 's');

  /** Short, for a button or his glass: 'now', '8 min', '3 h', '2 days'. */
  function shortWait(ms) {
    if (ms < MIN) return 'now';
    if (ms < HOUR) return `${Math.ceil(ms / MIN)} min`;
    if (ms < 2 * DAY) return `${Math.round(ms / HOUR)} h`;
    return `${Math.round(ms / DAY)} days`;
  }

  /** In a sentence: 'today at 17:00', 'tomorrow at 09:00', and just the day when no time was set. */
  function sayWhen(ms, now, timed = true) {
    const days = Math.round((new Date(ms).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY);
    let day = days < 7 ? `on ${DAY_NAMES[new Date(ms).getDay()]}` : `in ${days} days`;
    if (days <= 0) day = 'today';
    if (days === 1) day = 'tomorrow';
    return timed ? `${day} at ${hhmm(ms)}` : day;
  }

  /** The same for his glass, which is 11 letters wide: 'today 17:00', 'Wed 09:00'. */
  const glassWhen = (ms, now, timed) => sayWhen(ms, now, timed).replace(/^on (\w{3})\w*/, '$1').replace(' at ', ' ');

  /** Today's classes in order: [{ key, code, title, location, startsAt, endsAt }]. */
  function classesOn(schedule, now) {
    const at = (value) => {
      const m = /^(\d{1,2}):?(\d{2})/.exec(String(value || '').trim());
      return m ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(m[1]), Number(m[2])).getTime() : NaN;
    };
    const list = [];
    for (const c of (schedule && schedule.courses) || []) {
      for (const m of c.meetings || []) {
        if (!Schedule().meetsOn(schedule, m, now)) continue;
        const startsAt = at(m.beginTime);
        if (!Number.isFinite(startsAt)) continue;
        const endsAt = at(m.endTime);
        const code = plain(`${c.subject || ''} ${c.courseNumber || ''}`) || plain(c.title) || 'Class';
        list.push({
          key: `${now.toDateString()}|${code}|${m.beginTime}`,
          code,
          title: plain(c.title) || code,
          location: plain(m.locationLabel),
          startsAt,
          endsAt: endsAt > startsAt ? endsAt : startsAt + 50 * MIN,
        });
      }
    }
    return list.sort((a, b) => a.startsAt - b.startsAt);
  }

  /** The course of a class on a connected platform: { providerId, id }, or null. */
  function courseOf({ code }, courses = []) {
    const found = Reminders().matchCourse(courses.map((c) => ({ ...c, shortname: c.code, fullname: c.title })), code);
    return found && { providerId: found.providerId, id: found.id };
  }

  /** The person's own next exam task. An LMS may list quizzes of other sections, so those do not count. */
  function nextExam(todos, now) {
    let best = null;
    for (const t of todos) {
      if (t.completed || !t.isExam || !t.dueDate) continue;
      const at = new Date(`${t.dueDate}T${/^\d{2}:\d{2}$/.test(t.dueTime || '') ? t.dueTime : '09:00'}:00`).getTime();
      if (!(at > now) || (best && best.at <= at)) continue;
      best = { key: String(t.id), title: named(t.title) || 'Your exam', course: plain(t.courseCode).toUpperCase(), at, timed: Boolean(t.dueTime) };
    }
    return best;
  }

  /** Everything with a due date in the next week, soonest first, one entry for a task that copies a coursework item. */
  function deadlinesWithin(todos, coursework, now) {
    const { isOpen } = root.PolyKitCourseworkSchema || require('../../shared/courseworkSchema.js');
    const list = [];
    const add = (kind, item, due) => {
      if (!isOpen(item) || !due) return;
      list.push({ key: `${item.providerId || 'lms'}:${kind}:${item.id || item.title}`, title: named(item.title), full: item.title, at: due * 1000, timed: true, item: { providerId: item.providerId, kind, id: item.id, courseId: item.courseId }, account: item.account });
    };
    for (const a of coursework.assignments || []) add('assignments', a, a.dueAt);
    for (const q of coursework.assessments || []) add('assessments', q, q.closeAt);
    const copies = list.map((d) => ({ id: d.item.id, title: d.full, due: d.at, kind: d.item.kind, provider: d.item.providerId, account: d.account }));
    const ticked = todos.filter((t) => t.completed && t.coursework);
    for (const t of todos) {
      if (t.completed || t.isExam || !t.dueDate || copies.some((c) => DueDate().isCopyOf(t, c))) continue;
      list.push({ key: `task:${t.id}`, title: named(t.title), at: DueDate().at(t), timed: Boolean(t.dueTime), task: t.id });
    }
    return list
      .filter((d) => d.title && d.at > now && d.at - now <= 7 * DAY)
      .filter((d) => !d.item || !ticked.some((t) => DueDate().isCopyOf(t, { id: d.item.id, kind: d.item.kind, provider: d.item.providerId, account: d.account, title: d.full, due: d.at })))
      .sort((a, b) => a.at - b.at)
      .map(({ account: _account, ...d }) => ({ ...d, when: sayWhen(d.at, now, d.timed) }));
  }

  /** The pages of his NEXT channel: the class, exam and deadline that come first. */
  function pagesOf({ classNow, classNext, exam, deadlines, now }) {
    const pages = [];
    const near = (ms, span) => Math.min(1, Math.max(0, 1 - ms / span));
    const next = classNext || classNow;
    if (next) {
      const ms = next.startsAt - now;
      const started = ms <= 0;
      pages.push({ kind: 'class', when: started ? 'NOW' : shortWait(ms), title: next.code, detail: next.location, line: started ? `UNTIL ${hhmm(next.endsAt)}` : `AT ${hhmm(next.startsAt)}`, near: started ? 1 : near(ms, 3 * HOUR) });
    }
    if (exam) pages.push({ kind: 'exam', when: shortWait(exam.at - now), title: exam.title, detail: '', line: glassWhen(exam.at, now, exam.timed), near: near(exam.at - now, 14 * DAY) });
    const [due] = deadlines;
    if (due) pages.push({ kind: 'task', when: shortWait(due.at - now), title: due.title, detail: '', line: glassWhen(due.at, now, due.timed), near: near(due.at - now, 2 * DAY), deadline: due });
    // The nearest first. A class later today still comes before an exam next week.
    const at = { class: next && Math.max(0, next.startsAt - now), exam: exam && exam.at - now, task: due && due.at - now };
    return pages.sort((a, b) => at[a.kind] - at[b.kind]);
  }

  /**
   * input: { now (Date), schedule, todos (null until loaded), forToday (how many of them want doing today), stats (the Study Hub's, null until loaded),
   *   coursework: { assignments, assessments, messages, courses }, pomodoro, signals, weekend, soonest (the next class on any day) }
   */
  function buildDay({ now, schedule, todos, forToday = null, stats, coursework = {}, pomodoro = {}, signals = [], weekend = false, soonest = null }) {
    const ms = now.getTime();
    const tasks = todos || [];
    const classes = classesOn(schedule, now);
    const classNow = classes.find((c) => ms >= c.startsAt && ms < c.endsAt) || null;
    const classNext = classes.find((c) => c.startsAt > ms) || null;
    const exam = nextExam(tasks, ms);
    const deadlines = deadlinesWithin(tasks, coursework, ms);
    const focusing = Boolean(pomodoro.active && pomodoro.phase === 'focus');
    const left = pomodoro.active && !pomodoro.paused && pomodoro.endTs ? Math.max(0, Math.ceil((pomodoro.endTs - ms) / 1000)) : Math.max(0, Number(pomodoro.remainingSec) || 0);
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const doneOn = (t) => { const d = new Date(t.completedAt || t.updatedAt || 0); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    const done = tasks.filter((t) => t.completed);
    const counts = (stats && stats.todayCounts) || {};
    return {
      now,
      studyKnown: Boolean(stats),
      due: Number(stats && stats.dueCount) || 0,
      cards: Number(stats && stats.totalCards) || 0,
      reviewed: Number(counts.reviewedToday) || 0,
      streak: Number(counts.streakDays) || 0,
      done: todos ? done.map((t) => ({ id: t.id, title: named(t.title) })) : null,
      doneToday: done.filter((t) => doneOn(t) === today).length,
      openTasks: tasks.length - done.length,
      dueToday: forToday ?? tasks.filter((t) => !t.completed && t.dueDate && t.dueDate <= today).length,
      unread: (coursework.messages || []).reduce((sum, m) => sum + (Number(m.unreadCount) || 0), 0),
      weekend,
      hasSchedule: Boolean(schedule && schedule.courses && schedule.courses.length),
      classNow,
      classNext,
      classSoon: classNext && classNext.startsAt - ms <= CLASS_LEAD_MIN * MIN ? { ...classNext, course: courseOf(classNext, coursework.courses) } : null,
      classesDone: classes.length > 0 && !classNow && !classNext,
      soonest,
      exam,
      deadlines,
      signals,
      pomodoro: { active: Boolean(pomodoro.active), paused: Boolean(pomodoro.paused), phase: pomodoro.phase || 'focus', completed: Number(pomodoro.completedToday) || 0, left, total: Math.max(1, Number(pomodoro.totalSec) || 1), round: Number(pomodoro.cycle) || 1, label: pomodoro.label || '' },
      focusSec: focusing ? Math.max(0, (Number(pomodoro.totalSec) || 0) - left) : 0,
      pages: pagesOf({ classNow, classNext, exam, deadlines, now: ms }),
    };
  }

  /** The words about one class. After the bell `classCd` is 'now'. */
  function classVars(cls, now) {
    const minutes = Math.max(1, Math.ceil((cls.startsAt - now) / MIN));
    let classCd = minutes < 60 ? `in ${minutes} minute${s(minutes)}` : `at ${hhmm(cls.startsAt)}`;
    if (cls.startsAt <= now) classCd = 'now';
    return {
      classCourse: named(cls.code),
      classLoc: named(cls.location) || 'room to be announced',
      classCd,
      classStatusLine: classCd === 'now' ? `${cls.code} is on right now.` : `${cls.code} starts ${classCd}.`,
    };
  }

  /** The words a line may fill in: {dueCards}, {classCourse}, ... Lines from addons use these names too, so none is renamed. */
  function varsOf(day) {
    const now = day.now.getTime();
    const cls = day.classNow || day.classNext;
    const [urgent] = day.deadlines;
    const hour = (h) => `${pad(h % 24)}:00`;
    const examMs = day.exam ? day.exam.at - now : 0;
    const p = day.pomodoro;
    const urgentCount = day.deadlines.filter((d) => d.at - now <= DAY).length;
    return {
      clock: hhmm(now),
      hourLabel: hour(day.now.getHours()),
      nextHourLabel: hour(day.now.getHours() + 1),
      dayName: DAY_NAMES[day.now.getDay()],
      ...(cls ? classVars(cls, now) : { classCourse: 'Next class', classLoc: 'room to be announced', classCd: 'soon', classStatusLine: 'Classes done for today!' }),
      soonestLabel: day.soonest ? `${plain(day.soonest.course)} on ${day.soonest.day} at ${day.soonest.time}` : 'a long way off',
      examTitle: day.exam ? day.exam.title : 'your next exam',
      examCourse: (day.exam && day.exam.course) || 'your course',
      examTag: day.exam ? shortWait(examMs) : 'a while',
      urgentTitle: urgent ? urgent.title : 'your next deadline',
      urgentCount: urgentCount || 1,
      urgentPlural: s(urgentCount),
      dueWhen: urgent ? urgent.when : 'soon',
      dueCards: day.due,
      duePlural: s(day.due),
      reviewedToday: day.reviewed,
      streakDays: day.streak,
      streak: day.streak,
      deckCount: 1,
      completedToday: day.doneToday,
      completedPlural: s(day.doneToday),
      unreadCount: day.unread,
      unreadPlural: s(day.unread),
      pomoTime: `${pad(Math.floor(p.left / 60))}:${pad(p.left % 60)}`,
      pomoCycle: p.round,
      pomoTotalCycles: 4,
      pomoLabel: p.label || 'your focus session',
      examDeckNote: '',
    };
  }

  const api = { buildDay, varsOf, classVars, shortWait, sayWhen, classesOn };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipDay = api;
})(typeof window !== 'undefined' ? window : globalThis);
