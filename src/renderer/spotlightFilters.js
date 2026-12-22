// PolyKit: Spotlight's filter list, and which filters are offered (UMD; the app and Kip's panel).
(function attachPolyKitSpotlightFilters(global) {
  'use strict';

  const SPOTLIGHT_FILTER_DEFS = [
    {
      section: 'Search Filters',
      items: [
        { token: 'files:', label: 'files:', title: 'Inside File Contents', desc: 'Search text inside synced slides, PDFs & sheets' },
        { token: 'materials:', needs: 'materials', label: 'materials:', title: 'File & Material Names', desc: 'Search course materials & filenames' },
        { token: 'assign:', needs: 'assignments', label: 'assign:', title: 'Assignments', desc: 'Assignments & submission status' },
        { token: 'course:', label: 'course:', title: 'Course Code', desc: 'Filter results by course (e.g. course:IT7001)' },
        { token: 'quiz:', needs: 'quizzes', label: 'quiz:', title: 'Quizzes', desc: 'Quizzes & close dates' },
        { token: 'task:', label: 'task:', title: 'Tasks & Exams', desc: 'Search your personal tasks & exams' },
        { token: 'tag:', label: 'tag:', title: 'Tags', desc: 'Notes and decks that share a tag' },
        { token: 'is:pending', label: 'is:pending', title: 'Pending Work', desc: 'Unsubmitted assignments', alone: 'Tasks still to do' },
        { token: 'is:overdue', label: 'is:overdue', title: 'Overdue', desc: 'Past-due tasks & assignments', alone: 'Past-due tasks' },
      ],
    },
    {
      section: 'Quick Create & Focus',
      items: [
        { token: '+task ', label: '+task', title: 'Create Task', desc: 'Natural language (+ auto-detects exams)' },
        { token: '+exam ', label: '+exam', title: 'Create Exam', desc: 'Forces task type to Exam' },
        { token: '+note ', label: '+note', title: 'Quick Note', desc: "A line in today's journal" },
        { token: '+pomo ', label: '+pomo', title: 'Start Pomodoro', desc: 'Presets (classic/deep/sprint), timings & goal' },
      ],
    },
  ];

  // `needs` names what only an addon supplies: the filter is offered while one does. `alone` is the description
  // without any addon assignments.
  function addonFilters(slots) {
    const scopes = slots?.spotlightScopes?.() || [];
    const providers = slots?.courseworkProviders?.() || [];
    const scoped = (id) => scopes.some((s) => s.id === id || (s.aliases || []).includes(id));
    const data = (kind) => providers.some((p) => !p.capabilities?.length || p.capabilities.includes(kind));
    return {
      materials: scoped('materials'),
      assignments: scoped('assignments') || data('assignments'),
      quizzes: scoped('quizzes') || data('assessments'),
    };
  }

  function filterDefsFor(has = {}) {
    return SPOTLIGHT_FILTER_DEFS.map((group) => ({
      ...group,
      items: group.items
        .filter((it) => !it.needs || has[it.needs])
        .map((it) => (it.alone && !has.assignments ? { ...it, desc: it.alone } : it)),
    }));
  }

  /** False for a query that starts with a filter nothing here can answer. */
  function offersQuery(query, has = {}) {
    const text = String(query || '').replace(/`/g, '').trim().toLowerCase();
    return !SPOTLIGHT_FILTER_DEFS.some((group) => group.items.some((it) => it.needs && !has[it.needs] && text.startsWith(it.token)));
  }

  const api = Object.freeze({ SPOTLIGHT_FILTER_DEFS, addonFilters, filterDefsFor, offersQuery });
  global.PolyKitSpotlightFilters = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
