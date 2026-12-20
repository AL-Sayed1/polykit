// Today widget: starred courses and pinned assignments, using the existing star and pin state.
(function attachPolyKitStarredWidget(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;

  function render(w) {
    const { state, esc } = w;
    const providerCourses = (root.PolyKitAddonSlots?.courseworkData?.('courses') || [])
      .filter((c) => c.starred)
      .map((c) => ({ ...c, shortname: c.code || c.title, fullname: c.title }));
    const courses = [
      ...(state.allCourses?.length ? state.allCourses : state.courses || [])
        .filter((c) => c.isfavourite || state.favouriteCourseIds.has(Number(c.id))),
      ...providerCourses,
    ];
    const legacyAssigns = (state.assignments.length ? state.assignments : state.dashboard?.upcoming_assignments || [])
      .filter((a) => state.pinnedIds.includes(Number(a.id)));
    const seenAssignIds = new Set(legacyAssigns.map((a) => String(a.id)));
    const providerAssigns = (root.PolyKitAddonSlots?.courseworkData?.('assignments') || [])
      .filter((a) => !seenAssignIds.has(String(a.id)) && (state.pinnedIds.includes(Number(a.id)) || state.pinnedIds.includes(a.key)))
      .map((a) => ({ ...a, name: a.title, course_shortname: a.courseCode, duedate: a.dueAt }));
    const assigns = [...legacyAssigns, ...providerAssigns];
    const courseRows = courses.slice(0, 12).map((c) =>
      `<button type="button" class="pk-row" ${c.providerId ? `data-cw-provider="${esc(c.providerId)}" data-cw-kind="courses" data-cw-id="${esc(c.id)}"` : `data-starred-course="${Number(c.id)}"`}><span class="pk-row-main">★ ${esc(c.shortname)}</span><span class="pk-row-sub">${esc(c.fullname || '')}</span></button>`);
    const assignRows = assigns.slice(0, 12).map((a) =>
      `<button type="button" class="pk-row" ${a.providerId ? `data-cw-provider="${esc(a.providerId)}" data-cw-kind="assignments" data-cw-id="${esc(a.id)}"` : `data-starred-assign="${Number(a.id)}"`}><span class="pk-row-main">📌 ${esc(a.name)}</span><span class="pk-row-sub">${esc(a.course_shortname || '')}${a.duedate ? ` · due ${esc(new Date(a.duedate * 1000).toLocaleDateString())}` : ''}</span></button>`);
    const body = w.root.querySelector('.pk-list');
    body.innerHTML = courseRows.length || assignRows.length
      ? [...assignRows, ...courseRows].join('')
      : '<div class="pk-muted-text">Star a course or pin an assignment from an LMS addon to see it here.</div>';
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
        const cw = e.target.closest('[data-cw-provider]');
        if (cw) {
          root.PolyKitAddonSlots?.courseworkOpenItem?.({ providerId: cw.dataset.cwProvider, kind: cw.dataset.cwKind, id: cw.dataset.cwId });
          return;
        }
        const hub = root.PolyKitAddonSlots?.getCapability?.('coursework-hub');
        const course = e.target.closest('[data-starred-course]');
        if (course) {
          if (hub?.showTab) hub.showTab('courses');
          else w.toast?.('Install an LMS addon to open courses.');
          return;
        }
        const assign = e.target.closest('[data-starred-assign]');
        if (!assign) return;
        if (hub?.showTab) hub.showTab('assignments');
        else w.toast?.('Install an LMS addon to open assignments.');
      }, { signal: w.signal });
      render(w);
    },
    update: (_data, w) => render(w),
    onShow: (w) => render(w),
  });
})(typeof window !== 'undefined' ? window : globalThis);
