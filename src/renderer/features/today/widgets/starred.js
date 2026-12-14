// Today widget: starred courses and pinned assignments, using the existing star and pin state.
(function attachPolyKitStarredWidget(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;

  function render(w) {
    const { state, esc } = w;
    const courses = (state.allCourses?.length ? state.allCourses : state.courses || [])
      .filter((c) => c.isfavourite || state.favouriteCourseIds.has(Number(c.id)));
    const assigns = (state.assignments.length ? state.assignments : state.dashboard?.upcoming_assignments || [])
      .filter((a) => state.pinnedIds.includes(Number(a.id)));
    const courseRows = courses.slice(0, 12).map((c) =>
      `<button type="button" class="pk-row" data-starred-course="${Number(c.id)}"><span class="pk-row-main">★ ${esc(c.shortname)}</span><span class="pk-row-sub">${esc(c.fullname || '')}</span></button>`);
    const assignRows = assigns.slice(0, 12).map((a) =>
      `<button type="button" class="pk-row" data-starred-assign="${Number(a.id)}"><span class="pk-row-main">📌 ${esc(a.name)}</span><span class="pk-row-sub">${esc(a.course_shortname || '')}${a.duedate ? ` · due ${esc(new Date(a.duedate * 1000).toLocaleDateString())}` : ''}</span></button>`);
    const body = w.root.querySelector('.pk-list');
    body.innerHTML = courseRows.length || assignRows.length
      ? [...assignRows, ...courseRows].join('')
      : '<div class="pk-muted-text">Star a course in Moodle Hub or pin an assignment to see it here.</div>';
  }

  TODAY_WIDGETS.registerWidget({
    id: 'starred',
    title: 'Starred',
    description: 'Your starred courses and pinned assignments.',
    order: 140,
    multiple: true,
    single: true,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-starred';
      card.innerHTML = '<div class="section-heading"><span>Starred</span></div><div class="pk-list"></div>';
      return card;
    },
    mount(el, w) {
      el.addEventListener('click', async (e) => {
        const course = e.target.closest('[data-starred-course]');
        if (course) {
          const id = Number(course.dataset.starredCourse);
          w.features.shell.switchView('moodle');
          w.features.moodleLayout.switchMoodleTab('courses');
          await w.features.moodleCourses.loadCourseMaterials(id);
          return;
        }
        const assign = e.target.closest('[data-starred-assign]');
        if (!assign) return;
        w.features.shell.switchView('moodle');
        w.features.moodleLayout.switchMoodleTab('assignments');
        if (!w.state.assignments.length) await w.features.moodleAssignments.loadAssignments(false);
        w.features.moodleAssignments.selectAssignment(Number(assign.dataset.starredAssign));
      }, { signal: w.signal });
      render(w);
    },
    update: (_data, w) => render(w),
    onShow: (w) => render(w),
  });
})(typeof window !== 'undefined' ? window : globalThis);
