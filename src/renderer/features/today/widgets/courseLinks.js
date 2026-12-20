// Today widget: quick links to chosen courses (workspace and offline Vault folder).
(function attachPolyKitCourseLinksWidget(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;

  const MAX_COURSES = 8;
  const allCourses = (state) => {
    const legacy = state.allCourses?.length ? state.allCourses : state.courses || [];
    const extra = (root.PolyKitAddonSlots?.courseworkData?.('courses') || []).map((c) => ({
      ...c,
      id: c.key || c.id,
      shortname: c.code || c.title,
      fullname: c.title,
    }));
    const seen = new Set(legacy.map((c) => String(c.id)));
    return [...legacy, ...extra.filter((c) => !seen.has(String(c.id)))];
  };

  function render(w) {
    const { state, esc } = w;
    const ids = Array.isArray(w.config.courseIds) ? w.config.courseIds.map(String) : [];
    const byId = new Map(allCourses(state).map((c) => [String(c.id), c]));
    const vault = state.vaultStatus?.courses || {};
    const rows = ids.filter((id) => byId.has(id)).map((id) => {
      const c = byId.get(id);
      return `<div class="pk-link-row"><span class="pk-row-main" title="${esc(c.fullname || '')}">${esc(c.shortname)}</span><span class="pk-link-actions">`
        + `<button type="button" class="btn btn-ghost btn-xs" data-course-open="${esc(id)}" ${c.providerId ? `data-course-provider="${esc(c.providerId)}"` : ''}>Open</button>`
        + `<button type="button" class="btn btn-ghost btn-xs" data-course-vault="${esc(id)}" ${vault[id]?.courseDir ? '' : 'disabled title="Sync this course for offline use first"'}>Vault folder</button>`
        + '</span></div>';
    });
    const hasAnySource = state.moodleAuth || (root.PolyKitAddonSlots?.courseworkProviders?.().length || 0) > 0;
    w.root.querySelector('.pk-list').innerHTML = rows.length
      ? rows.join('')
      : `<div class="pk-muted-text">${hasAnySource ? 'Open Edit layout, then Settings on this card, to choose courses.' : 'Connect an LMS addon to add course links.'}</div>`;
  }

  async function configure(config, appCtx) {
    const courses = allCourses(appCtx.state);
    if (!courses.length) {
      appCtx.toast('Connect an LMS addon first, then add course links');
      return null;
    }
    const doc = root.document;
    const body = doc.createElement('div');
    body.className = 'pk-form pk-check-list';
    const chosen = new Set((config.courseIds || []).map(String));
    for (const c of courses) {
      const label = doc.createElement('label');
      label.className = 'pk-check';
      const box = doc.createElement('input');
      box.type = 'checkbox';
      box.value = String(c.id);
      box.checked = chosen.has(String(c.id));
      const text = doc.createElement('span');
      text.textContent = `${c.shortname} · ${c.fullname || ''}`;
      label.append(box, text);
      body.appendChild(label);
    }
    const result = await root.PolyKitSheet.open({
      title: 'Course links',
      text: `Choose up to ${MAX_COURSES} courses.`,
      body,
      wide: true,
      buttons: [
        { label: 'Cancel', value: false },
        {
          label: 'Save',
          primary: true,
          value: () => {
            const ids = [...body.querySelectorAll('input:checked')].map((i) => i.value);
            if (ids.length && ids.length <= MAX_COURSES) return { courseIds: ids };
            appCtx.toast(`Choose between 1 and ${MAX_COURSES} courses`);
            return undefined;
          },
        },
      ],
    });
    return result || null;
  }

  TODAY_WIDGETS.registerWidget({
    id: 'course-links',
    title: 'Course links',
    description: 'One-click access to the courses you choose.',
    order: 150,
    multiple: true,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    configure,
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-links';
      card.innerHTML = '<div class="section-heading"><span>Course links</span></div><div class="pk-list"></div>';
      return card;
    },
    mount(el, w) {
      el.addEventListener('click', async (e) => {
        const open = e.target.closest('[data-course-open]');
        if (open) {
          if (open.dataset.courseProvider) {
            root.PolyKitAddonSlots?.courseworkOpenItem?.({
              providerId: open.dataset.courseProvider,
              kind: 'courses',
              id: open.dataset.courseOpen.replace(/^[^:]+:/, ''),
            });
            return;
          }
          const hub = root.PolyKitAddonSlots?.getCapability?.('coursework-hub');
          if (hub?.openItem) {
            hub.openItem({ kind: 'courses', id: open.dataset.courseOpen });
          } else if (hub?.showTab) {
            hub.showTab('courses');
          }
          return;
        }
        const folder = e.target.closest('[data-course-vault]');
        if (!folder) return;
        const dir = w.state.vaultStatus?.courses?.[folder.dataset.courseVault]?.courseDir;
        if (!dir) return;
        const res = await w.polykit.vault.openFolder(dir);
        if (!res?.success) w.toast(res?.message || 'Could not open the folder');
      }, { signal: w.signal });
      render(w);
    },
    update: (_data, w) => render(w),
    onShow: (w) => render(w),
  });
})(typeof window !== 'undefined' ? window : globalThis);
