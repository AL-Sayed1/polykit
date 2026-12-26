// PolyKit renderer feature: Study Hub sections (Overview / PolyNotebooks / Decks) and the PolyNotebooks shell.
// Creates the other notebook features; app.js creates only this one.
(function attachPolyKitFeatureNotebook(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('notebook', function createNotebookFeature(appCtx) {
    const { polykit, state, $, views, prefs } = appCtx;
    const SECTIONS = ['overview', 'notes', 'practice'];
    const PREF = 'polykit_study_section';
    // Below this width a sidebar is a drawer: closed until asked for, and never saved that way.
    const NARROW_PX = 720;
    const SIDEBARS = {
      notes: { side: 'nb-side', resizer: 'nb-side-resizer', toggle: 'nb-sidebar-toggle', key: 'polykit_notes_sidebar' },
      practice: { side: 'study-side', resizer: 'study-side-resizer', toggle: 'study-sidebar-toggle', key: 'polykit_decks_sidebar' },
    };
    let current = SECTIONS.includes(prefs?.get(PREF)) ? prefs.get(PREF) : 'overview';

    const parts = {};
    for (const name of [
      'notebookMarkup', 'notebookVendor', 'notebookCrop', 'notebookImage', 'notebookTable', 'notebookBubble', 'notebookFold', 'notebookFind', 'notebookEditor', 'notebookCommands', 'notebookSuggest', 'notebookMath', 'notebookRecall',
      'notebookQuestion', 'notebookToolbar',
      'notebookRibbon', 'notebookFocus', 'notebookMaterials', 'notebookPreview', 'notebookPagePicker', 'notebookEmbed', 'notebookBlockMenu', 'notebookCitation', 'notebookHover', 'notebookPage', 'notebookOutline', 'notebookHistory', 'notebookMarks', 'notebookShelf', 'notebookTree', 'notebookPanels', 'notebookOverview', 'notebookCapture', 'studyDeckMenu',
    ]) {
      parts[name] = pkRoot.PolyKitFeatures.create(name, appCtx);
    }

    function show(section, { focus = false } = {}) {
      if (!SECTIONS.includes(section)) return;
      current = section;
      prefs?.set(PREF, section);
      if (section !== 'practice') pkRoot.PolyKitAddonSurfaces?.sessionEnd();
      for (const name of SECTIONS) {
        const tab = $(`study-tab-${name}`);
        const selected = name === section;
        tab?.classList.toggle('active', selected);
        tab?.setAttribute('aria-selected', String(selected));
        if (tab) tab.tabIndex = selected ? 0 : -1;
        $(`study-section-${name}`)?.classList.toggle('hidden', !selected);
      }
      if (focus) $(`study-tab-${section}`)?.focus();
      parts.notebookRibbon.show(section);
      $('view-study')?.classList.toggle('pk-notes-open', section === 'notes');
      $('view-study')?.classList.toggle('pk-overview-open', section === 'overview');
      $('view-study')?.classList.toggle('pk-decks-open', section === 'practice');
      if (section !== 'notes') {
        parts.notebookFocus.peek();
        parts.notebookPage.save({ final: true });
      }
      if (section === 'overview') parts.notebookOverview.render();
      if (SIDEBARS[section]) wireSidebar(section);
      if (section === 'notes') {
        parts.notebookTree.refresh().then(() => parts.notebookPage.ensureOpen());
        parts.notebookRecall.refresh();
      }
    }

    function syncToggle(section) {
      const { sidebar, toggle } = SIDEBARS[section];
      const focused = section === 'notes' && parts.notebookFocus.away();
      $(toggle)?.setAttribute('aria-pressed', String(!sidebar?.isCollapsed() && !focused));
    }

    function wireSidebar(section) {
      const spec = SIDEBARS[section];
      if (!spec.sidebar) {
        spec.sidebar = pkRoot.PolyKitSplitSidebar.wire({
          sidebar: $(spec.side),
          resizer: $(spec.resizer),
          syncGroup: 'study',
          defaultWidth: 260,
          minWidth: 200,
          maxWidth: 520,
          keys: {
            width: 'polykit_study_sidebar_w',
            legacyWidths: ['polykit_notes_sidebar_w', 'polykit_decks_sidebar_w'],
            collapsed: `${spec.key}_collapsed`,
            syncCollapse: false,
          },
        });
        if (spec.sidebar && pkRoot.ResizeObserver) {
          new pkRoot.ResizeObserver(([entry]) => {
            const { width } = entry.contentRect;
            if (!width || (width < NARROW_PX) === spec.narrow) return;
            spec.narrow = width < NARROW_PX;
            spec.sidebar.setCollapsed(spec.narrow || Boolean(spec.aside) || spec.sidebar.savedCollapsed(), false);
            syncToggle(section);
          }).observe($(`study-section-${section}`));
        }
      } else {
        // Keep width aligned with whichever Study Hub tab was resized most recently.
        pkRoot.PolyKitSplitSidebar.syncGroup('study', {
          width: 'polykit_study_sidebar_w',
          syncCollapse: false,
        }, 260);
      }
      syncToggle(section);
    }

    function toggleSidebar(section) {
      const { sidebar, narrow } = SIDEBARS[section];
      // In Focus Mode this brings the sidebar back rather than collapsing it.
      if (section === 'notes' && parts.notebookFocus.away()) parts.notebookFocus.peek();
      else sidebar?.setCollapsed(!sidebar.isCollapsed(), !narrow);
      syncToggle(section);
    }

    /** While a document is beside the note, a sidebar that leaves too little room (`px`) steps aside; then comes back. */
    function makeRoom(on, px = 0) {
      const spec = SIDEBARS.notes;
      if (on && $('study-section-notes').clientWidth - $('nb-side').offsetWidth < px && !spec.sidebar?.isCollapsed()) {
        spec.aside = true;
        spec.sidebar?.setCollapsed(true, false);
      } else if (!on && spec.aside) {
        spec.aside = false;
        spec.sidebar?.setCollapsed(spec.narrow || spec.sidebar.savedCollapsed(), false);
      }
      syncToggle('notes');
    }

    /** Picking something in a narrow window closes the drawer. */
    function closeDrawer(section) {
      const spec = SIDEBARS[section];
      if (!spec.narrow) return;
      spec.sidebar?.setCollapsed(true, false);
      syncToggle(section);
    }

    /** Opens a page or journal day from anywhere (Spotlight, Overview, a reference). */
    async function openDoc(target) {
      if (state.view !== 'study') appCtx.api.switchView('study');
      if (current !== 'notes') show('notes');
      if (!(await parts.notebookPage.open(target))) return false;
      if (target.kind === 'page') parts.notebookTree.reveal(target.id);
      else parts.notebookTree.select('journal');
      return true;
    }

    parts.notebookRibbon.wire();
    parts.notebookToolbar.mount($('nb-toolbar'), $('nb-quick'));
    parts.notebookRibbon.buildNotes();
    parts.notebookFocus.onChange(() => syncToggle('notes'));
    for (const [section, spec] of Object.entries(SIDEBARS)) $(spec.toggle)?.addEventListener('click', () => toggleSidebar(section));
    $('study-deck-list')?.addEventListener('click', (e) => { if (e.target.closest('[data-deck-id]')) closeDrawer('practice'); });
    SECTIONS.forEach((name) => $(`study-tab-${name}`)?.addEventListener('click', () => show(name)));
    $('nb-tree')?.addEventListener('click', (e) => {
      if (e.target.closest('.pk-nb-row:not(.is-notebook)') && !e.target.closest('button')) closeDrawer('notes');
    });
    $('nb-shelf')?.addEventListener('click', (e) => { if (e.target.closest('[data-shelf-id]')) closeDrawer('notes'); });
    $('study-section-tabs')?.addEventListener('keydown', (e) => {
      const at = SECTIONS.indexOf(current);
      const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: SECTIONS.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      show(SECTIONS[(next + SECTIONS.length) % SECTIONS.length], { focus: true });
    });

    views?.registerView({
      id: 'study',
      onShow: () => show(current),
      onHide: () => {
        parts.notebookFocus.peek();
        parts.notebookPage.save({ final: true });
      },
    });

    let treeTimer = null;
    let treeStale = false;
    polykit?.notebook?.onChanged?.((change) => {
      const ev = change || {};
      parts.notebookPage.onChanged(ev);
      parts.notebookRecall.refresh();
      if (ev.kind && ev.kind !== 'tree') parts.notebookTree.noteChanged();
      if (state.view !== 'study') return;
      // Kept until it runs: a page change right after must not call off the tree's.
      treeStale ||= !ev.kind || ev.kind === 'tree';
      clearTimeout(treeTimer);
      treeTimer = setTimeout(() => {
        if (current === 'notes' && treeStale) parts.notebookTree.refresh();
        treeStale = false;
        if (current === 'overview') parts.notebookOverview.render();
      }, 250);
    });
    polykit?.study?.onChanged?.(() => {
      if (current === 'notes') parts.notebookRecall.refresh();
      if (state.view === 'study' && current === 'overview') parts.notebookOverview.render();
    });

    // Spotlight lists note titles from the tree, so it is read once shortly after start.
    setTimeout(() => parts.notebookTree.refresh(), 1500);

    // The ribbon shows the section even before the Study view is first opened.
    parts.notebookRibbon.show(current);

    return { show, openDoc, makeRoom, section: () => current };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebook', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
