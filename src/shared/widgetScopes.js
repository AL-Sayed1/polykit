// Read-only data an AI widget may receive (UMD, pure). Every function picks fields one by one from
// the app's state, so tokens, credentials, file paths and portal URLs can never pass through.
(function attachPolyKitWidgetScopes(global) {
  'use strict';

  const LIMIT = 200;
  const text = (v, max = 200) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/(?:https?|file):\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const iso = (epochSec) => (Number(epochSec) > 0 ? new Date(Number(epochSec) * 1000).toISOString() : null);
  const list = (v) => (Array.isArray(v) ? v.slice(0, LIMIT) : []);
  const hhmm = (v) => {
    const s = String(v || '');
    return /^\d{4}$/.test(s) ? `${s.slice(0, 2)}:${s.slice(2)}` : '';
  };

  const courseOf = (a) => text(a.courseCode || a.course_shortname || a.coursename || a.course_name, 80);
  const assignmentsOf = (src) => list(src.assignments?.length ? src.assignments : src.dashboard?.upcoming_assignments);
  const dueOf = (a) => num(a.dueAt ?? a.duedate);
  const statusOf = (a) => text(a.status || a.submission_status?.status || 'unknown', 20);

  const BUILDERS = {
    assignments: (src) => assignmentsOf(src).map((a) => ({
      id: num(a.id),
      title: text(a.title ?? a.name),
      course: courseOf(a),
      courseId: num(a.courseId ?? a.course_id ?? a.courseid ?? a.course),
      dueAt: iso(dueOf(a)),
      status: statusOf(a),
    })),
    deadlines: (src) => {
      const now = Math.floor(num(src.now || Date.now()) / 1000);
      const fromAssignments = assignmentsOf(src)
        .filter((a) => {
          const st = statusOf(a).toLowerCase();
          return dueOf(a) >= now && st !== 'submitted' && st !== 'graded';
        })
        .map((a) => ({ id: num(a.id), title: text(a.title ?? a.name), course: courseOf(a), dueAt: iso(dueOf(a)), type: 'assignment' }));
      const fromQuizzes = list(src.quizzes)
        .filter((q) => num(q.closeAt ?? q.timeclose) >= now)
        .map((q) => ({ id: num(q.id), title: text(q.title ?? q.name), course: courseOf(q), dueAt: iso(q.closeAt ?? q.timeclose), type: 'quiz' }));
      return [...fromAssignments, ...fromQuizzes].sort((a, b) => String(a.dueAt).localeCompare(String(b.dueAt))).slice(0, LIMIT);
    },
    timetable: (src) => {
      // The coming seven days, today included, so a widget needs to know nothing of alternating weeks and holidays.
      const { DAY_CODES, meetsOn } = global.PolyKitClassSchedule || require('./classSchedule.js');
      const from = new Date(num(src.now) || Date.now());
      const dates = DAY_CODES.map((_, i) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + i));
      const out = [];
      for (const c of list(src.classSchedule?.courses)) {
        for (const m of list(c.meetings)) {
          for (const day of list(m.days)) {
            const date = dates.find((d) => DAY_CODES[d.getDay()] === day);
            if (!date || !meetsOn(src.classSchedule, m, date)) continue;
            out.push({
              course: text(`${c.subject || ''} ${c.courseNumber || ''}`, 40),
              title: text(c.title),
              day: text(day, 3),
              start: hhmm(m.beginTime),
              end: hhmm(m.endTime),
              location: text(m.locationLabel, 80),
              instructor: text(c.instructor, 80),
            });
          }
        }
      }
      return out.slice(0, LIMIT);
    },
    tasks: (src) => list(src.todos).map((t) => ({
      id: text(t.id, 64),
      title: text(t.title),
      dueDate: text(t.dueDate, 32) || null,
      dueTime: text(t.dueTime, 8),
      planDate: text(t.planDate, 10) || null,
      course: text(t.courseCode, 40),
      completed: Boolean(t.completed),
      priority: text(t.priority, 20),
      isExam: Boolean(t.isExam),
    })),
    'decks.stats': (src) => list(src.studyHubStats?.decks || src.studyDecks).map((d) => ({
      id: text(d.id, 64),
      title: text(d.title),
      courseCode: text(d.courseCode, 40),
      cardCount: num(d.cardCount),
      dueCount: num(d.dueCount),
      newCount: num(d.newCount),
      learningCount: num(d.learningCount),
      masteredCount: num(d.masteredCount),
    })),
    'study.today': (src) => {
      const s = src.studyHubStats || {};
      return {
        reviewedToday: num(s.todayCounts?.reviewedToday),
        streakDays: num(s.todayCounts?.streakDays),
        dueCount: num(s.dueCount),
        newCount: num(s.newCount),
        totalCards: num(s.totalCards),
      };
    },
    pomodoro: (src) => {
      const p = src.pomodoro || {};
      return {
        active: Boolean(p.active),
        paused: Boolean(p.paused),
        phase: text(p.phase, 20),
        remainingSec: num(p.remainingSec),
        totalSec: num(p.totalSec),
        completedToday: num(p.completedToday),
      };
    },
    kip: (src) => ({ level: num(src.kip?.level) || 1, xp: num(src.kip?.totalXp ?? src.kip?.xp), title: text(src.kip?.rankTitle, 40) }),
    courses: (src) => list(src.courses).map((c) => ({
      id: num(c.id),
      code: text(c.code ?? c.shortname, 80),
      name: text(c.title ?? c.fullname),
      progress: c.progress === null || c.progress === undefined ? null : num(c.progress),
      starred: Boolean(c.starred ?? c.isfavourite),
    })),
    grades: (src) => list(src.grades).map((g) => ({
      courseId: num(g.courseId ?? g.course_id),
      course: text(g.courseCode || g.course_shortname || g.course_name, 80),
      total: text(g.percentage || g.totalFormatted || g.course_total?.percentage || g.course_total?.grade_formatted, 20),
      items: list(g.items || g.grade_items).map((it) => ({
        name: text(it.name || it.itemname),
        grade: text(it.gradeFormatted ?? it.grade_formatted, 20),
        percentage: text(it.percentage, 20),
      })),
    })),
  };

  /** Throws for unknown scopes; the caller has already checked that the user approved this one. */
  function buildScope(name, sources = {}) {
    if (Object.prototype.hasOwnProperty.call(BUILDERS, name)) return BUILDERS[name](sources);
    const addonScope = global.PolyKitAddonSlots?.widgetScope?.(name);
    if (addonScope && typeof addonScope.read === 'function') {
      try {
        const raw = addonScope.read();
        return raw === undefined ? null : JSON.parse(JSON.stringify(raw));
      } catch {
        return null;
      }
    }
    if (/^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9._-]{0,39}$/.test(String(name || ''))) return null;
    throw new Error(`Unknown scope "${name}"`);
  }

  const api = { buildScope, SCOPE_NAMES: Object.freeze(Object.keys(BUILDERS)) };

  global.PolyKitWidgetScopes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
