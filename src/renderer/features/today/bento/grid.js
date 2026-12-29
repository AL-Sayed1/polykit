// PolyKit renderer feature: Today bento grid. Wraps every card in a grid cell, places cells from the
// saved layout, mounts repeatable widgets into new cells and runs edit mode. The layout model is in
// src/shared/bentoGrid.js.
(function attachPolyKitFeatureTodayBento(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
  const factory = pkRegistry.define('todayBento', function createTodayBentoFeature(appCtx) {
  const { polykit, $, toast } = appCtx;
  const Grid = pkRoot.PolyKitBentoGrid;
  const registry = pkRoot.PolyKitTodayWidgets.getRegistry('today');
  const Sheet = pkRoot.PolyKitSheet;

  const gridEl = $('pk-bento-grid');
  const parking = $('pk-bento-parking');
  const view = $('view-dashboard');

  const headerRow = view?.querySelector('.dash-header .wrap-flex');
  let aiReadyBtn = $('btn-bento-ai-ready');
  if (headerRow && !aiReadyBtn) {
    aiReadyBtn = view.ownerDocument.createElement('button');
    aiReadyBtn.type = 'button';
    aiReadyBtn.id = 'btn-bento-ai-ready';
    aiReadyBtn.className = 'btn btn-sm pk-ai-ready-pill hidden';
    aiReadyBtn.textContent = 'New AI widget ready — Review & Add';
    headerRow.appendChild(aiReadyBtn);
  }
  if (headerRow && !$('btn-bento-edit')) {
    headerRow.appendChild(pkRoot.PolyKitBentoDock.iconButton(view.ownerDocument, {
      id: 'btn-bento-edit', icon: 'edit', label: 'Customize', title: 'Customize Today layout', text: 'Rearrange, resize, add or remove Today cards.',
    }));
  }
  $('btn-bento-edit')?.setAttribute('aria-pressed', 'false');

  let layout = Grid.defaultLayout();
  let bp = 'lg';
  let editing = false;
  let announced = null; // custom widget ids already reported to the user
  const opening = new Set(); // shared widgets being added right now: no "ready to add" toast for them
  let aiWidgets = [];
  let started = false; // init() has read the page and every addon has been loaded
  const cells = new Map(); // instance id -> { cell, root, item, observer }
  // The sidebar's pages are arranged here too: move them in the sidebar, re-add removed ones from the dock.
  const pages = pkRoot.PolyKitSidebarPages?.get(view?.ownerDocument);
  const PAGE_KEY = 'page:';

  const persistence = pkRoot.PolyKitBentoPersistence.createPersistence({
    api: polykit?.dashboard,
    onError: (message) => toast(message),
    onConflict: async () => {
      toast('The layout changed elsewhere, so it was reloaded');
      await init();
    },
  });

  const slots = () => pkRoot.PolyKitAddonSlots;
  /** The cards on the page, wherever the window puts them. */
  const cards = () => Grid.layoutForBreakpoint(layout, 'lg');
  const isCustom = (item) => item.widget.startsWith('custom:');
  const typeOf = (item) => (isCustom(item) ? 'ai-widget' : item.widget);
  const specOf = (item) => registry.get(typeOf(item));
  const aiRecord = (item) => aiWidgets.find((w) => w.id === item.widget.slice('custom:'.length)) || null;
  const configOf = (item) => (isCustom(item) ? { widgetId: item.widget.slice('custom:'.length), record: aiRecord(item) } : item.config || {});
  const titleOf = (item) => (isCustom(item)
    ? aiRecord(item)?.title || 'Custom widget'
    : item.config?.title || specOf(item)?.title || item.widget);

  // The smallest size at which a card still displays cleanly, in 12-column units.
  const minOf = (item) => {
    const min = specOf(item)?.minSize;
    const own = (isCustom(item) && aiRecord(item)?.minSize) || {};
    return { w: Math.max(own.w || 1, min?.w || 1), h: Math.max(own.h || 1, min?.h || 1) };
  };

  const dragLayer = pkRoot.PolyKitBentoDrag.createDragLayer({
    gridEl,
    cols: () => Grid.COLS[bp],
    bottomInset: () => dock?.height() || 0,
  });

  const board = {
    gridEl,
    drag: dragLayer,
    cols: () => Grid.COLS[bp],
    items: () => Grid.enforceMinimums(Grid.layoutForBreakpoint(layout, bp), minOf, bp),
    /** Saves `items` for the current breakpoint, unless nothing moved. Cards glide to their new places. */
    commit(items) {
      if (Grid.sameLayout(items, board.items())) {
        place(board.items(), { animate: true }); // still settles a card that was dragged and let go
        return false;
      }
      layout = Grid.withBreakpoint(layout, bp, items);
      persistence.save(layout);
      place(board.items(), { animate: true });
      return true;
    },
    remove: (id) => removeWidget(id),
    configure: (id) => configureWidget(id),
    titleOf,
    minSizeOf: (item) => Grid.minForBreakpoint(minOf(item), bp),
    canConfigure: (item) => Boolean(specOf(item)?.configure),
    canShare: (item) => (isCustom(item) ? Boolean(aiRecord(item)) : item.widget === 'web-page' && Boolean(item.config?.url)),
    share: (id) => shareWidget(id),
  };
  const editMode = pkRoot.PolyKitBentoEdit.createEditMode(board);
  const dock = view && pkRoot.PolyKitBentoDock.createDock({
    onDone: () => setEditing(false),
    onReset: () => resetLayout(),
    onImport: () => openSharedFile(),
    host: view,
    drag: dragLayer,
    landingFor,
    onAdd: (key, options) => addWidget(key, options),
    // Removed sidebar pages go back where they are dropped in the sidebar.
    pageDrag: pages && {
      over: (key, x, y) => pages.dragIn(key.slice(PAGE_KEY.length), x, y),
      drop: (key, rect) => pages.dropIn(key.slice(PAGE_KEY.length), rect),
      cancel: () => pages.dragOut(),
    },
  });
  // A page dragged out of the sidebar onto the dock is taken out of the sidebar.
  pages?.setRemoveZone(
    (x, y) => {
      const el = dock?.element;
      if (!el || el.classList.contains('hidden')) return false;
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    },
    (over) => dock?.element.classList.toggle('is-page-drop', over),
  );

  /**
   * A card always keeps its place and size. One that hides its own content (an addon's may, until it has something to
   * show) says so there instead of leaving a hole.
   */
  function showNone(entry) {
    const none = entry.root.classList.contains('hidden');
    let note = entry.cell.querySelector(':scope > .pk-bento-none');
    if (!none) {
      note?.remove();
      return;
    }
    if (!note) {
      note = pkRoot.document.createElement('div');
      note.className = 'card pk-bento-none';
      entry.root.after(note);
    }
    note.innerHTML = `<div class="section-heading"><span>${appCtx.esc(titleOf(entry.item))}</span></div>${pkRoot.PolyKitTodayCardParts.emptyHtml('Nothing to show right now.')}`;
  }

  const reducedMotion = () => pkRoot.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function place(items, { animate = false } = {}) {
    // FLIP: remember where each card is on screen, move it, then play the difference back.
    const before = animate && !reducedMotion()
      ? new Map([...cells].map(([id, entry]) => [id, entry.cell.getBoundingClientRect()]))
      : null;
    gridEl.style.setProperty('--pk-cols', String(Grid.COLS[bp]));
    gridEl.dataset.bp = bp;
    const positions = new Map(items.map((it) => [it.i, it]));
    for (const [id, entry] of cells) {
      const pos = positions.get(id);
      entry.cell.classList.toggle('hidden', !pos);
      if (!pos) continue;
      entry.cell.style.gridColumn = `${pos.x + 1} / span ${pos.w}`;
      entry.cell.style.gridRow = `${pos.y + 1} / span ${pos.h}`;
      entry.cell.style.setProperty('--pk-h', String(pos.h));
      entry.cell.style.transform = '';
    }
    if (!before) return;
    for (const [id, entry] of cells) {
      const from = before.get(id);
      if (!from || !from.width || entry.cell.classList.contains('hidden')) continue;
      const to = entry.cell.getBoundingClientRect();
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      entry.cell.animate?.([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
  }

  function createCell(item) {
    const spec = specOf(item);
    if (!spec) return null;
    const root = spec.multiple ? spec.create(pkRoot.document) : spec.root(pkRoot.document);
    if (!root) return null;
    const cell = pkRoot.document.createElement('div');
    cell.className = spec.fill ? 'pk-bento-cell pk-fill' : 'pk-bento-cell';
    cell.dataset.i = item.i;
    cell.dataset.widget = item.widget;
    cell.appendChild(root);
    gridEl.appendChild(cell);
    const entry = { cell, root, item, configKey: JSON.stringify(configOf(item)) };
    entry.observer = new MutationObserver(() => showNone(entry));
    entry.observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    cells.set(item.i, entry);
    showNone(entry);
    if (spec.multiple) registry.mount(spec.id, root, { instanceId: item.i, config: configOf(item) });
    else if (!registry.isMounted(spec.id)) registry.mount(spec.id);
    if (editing) editMode.decorate(cell, item);
    return entry;
  }

  function destroyCell(id) {
    const entry = cells.get(id);
    if (!entry) return;
    dragLayer.cancel();
    cells.delete(id);
    entry.observer.disconnect();
    const spec = specOf(entry.item);
    if (spec?.multiple) registry.unmount(id);
    else {
      if (spec) registry.unmount(spec.id);
      parking.appendChild(entry.root); // keep the markup so the card can be added back
    }
    entry.cell.remove();
  }

  /** Brings the cells in line with the layout. Existing cells are never moved in the DOM (iframes would reload). */
  function render() {
    const items = board.items();
    const wanted = new Map(items.map((it) => [it.i, it]));
    for (const [id, entry] of [...cells]) {
      const item = wanted.get(id);
      if (!item || item.widget !== entry.item.widget || JSON.stringify(configOf(item)) !== entry.configKey) destroyCell(id);
    }
    // Cards that are in the markup but not in the layout are parked.
    for (const spec of registry.list()) {
      if (spec.multiple || Grid.FIXED_WIDGETS.includes(spec.id) || wanted.has(spec.id)) continue;
      const root = spec.root?.(pkRoot.document);
      if (root && root.parentElement !== parking) {
        registry.unmount(spec.id);
        parking.appendChild(root);
      }
    }
    for (const item of items) {
      const entry = cells.get(item.i) || createCell(item);
      if (!entry) continue;
      entry.item = item;
      if (editing) editMode.decorate(entry.cell, item);
      else editMode.undecorate(entry.cell);
    }
    place(items);
    syncAiReadyBadge();
    if (editing) dock?.update(catalogEntries());
  }

  function syncAiReadyBadge() {
    if (!aiReadyBtn) return;
    const present = new Set(cards().map((it) => it.widget));
    const unplaced = aiWidgets.filter((w) => !present.has(`custom:${w.id}`));
    aiReadyBtn.classList.toggle('hidden', !unplaced.length || editing);
    if (unplaced.length) {
      aiReadyBtn.textContent = unplaced.length === 1
        ? `AI widget "${unplaced[0].title}" ready — Review & Add`
        : `${unplaced.length} AI widgets ready — Review & Add`;
    }
  }

  const refreshData = () => appCtx.features.todayCore?.renderDashboard();

  function update(next) {
    layout = next;
    persistence.save(layout);
    render();
  }

  async function removeWidget(id) {
    const item = cards().find((it) => it.i === id);
    if (!item) return;
    const spec = specOf(item);
    if (spec?.confirmRemove && !(await spec.confirmRemove(item, appCtx))) return;
    update(Grid.removeItem(layout, id));
    spec?.removed?.(item, appCtx);
  }

  async function configureWidget(id) {
    const item = cards().find((it) => it.i === id);
    const spec = item && specOf(item);
    if (!spec?.configure) return;
    const config = await spec.configure(item.config || {}, appCtx);
    if (!config) return;
    const breakpoints = {};
    for (const [key, items] of Object.entries(layout.breakpoints)) {
      breakpoints[key] = items.map((it) => (it.i === id ? { ...it, config } : it));
    }
    update(Grid.takeOver({ ...layout, breakpoints }));
    refreshData();
  }

  function sizeFor(key) {
    const item = { widget: key };
    const declared = (isCustom(item) ? aiRecord(item)?.defaultSize : specOf(item)?.defaultSize) || { w: 4, h: 4 };
    const min = minOf(item);
    return { w: Math.max(declared.w, min.w), h: Math.max(declared.h, min.h) };
  }

  const widthOnBoard = (w) => (bp === 'lg' ? w : bp === 'sm' ? 1 : w > 6 ? 6 : 3);

  /** Where a card dragged from the dock would land with the pointer over `cell`. */
  function landingFor(key, cell) {
    const size = sizeFor(key);
    const item = { i: 'pk-new', widget: key, w: widthOnBoard(size.w), h: size.h };
    const at = { x: cell.col - Math.floor(item.w / 2), y: cell.row };
    return Grid.insertItem(board.items(), item, at, board.cols()).find((it) => it.i === item.i);
  }

  function catalogEntries() {
    const present = new Set(cards().map((it) => it.widget));
    const removedPages = (pages?.removed() || []).map((p) => ({
      key: `${PAGE_KEY}${p.id}`,
      title: p.title,
      description: `Put ${p.title} back in the sidebar.`,
      page: true,
      icon: p.icon,
    }));
    const entries = registry.list()
      .filter((s) => !Grid.FIXED_WIDGETS.includes(s.id) && s.id !== 'ai-widget')
      .filter((s) => (s.multiple && !s.single) || !present.has(s.id))
      .map((s) => ({ key: s.id, title: s.title, description: s.description || '', category: s.category, preview: s.preview }));
    for (const w of aiWidgets) {
      if (present.has(`custom:${w.id}`)) continue;
      entries.push({
        key: `custom:${w.id}`,
        title: w.title,
        description: w.description || (w.source === 'shared' ? 'Shared with you' : 'Built by your AI assistant'),
        custom: true,
        onDelete: () => deleteAiWidget(w),
      });
    }
    return [...entries, ...removedPages];
  }

  async function deleteAiWidget(widget) {
    const ok = await Sheet.confirm({
      title: `Delete "${widget.title}"?`,
      text: 'The widget and its code are removed. This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    await polykit.dashboard.removeWidget(widget.id);
    await syncAiWidgets();
  }

  async function addWidget(key, { at, keyboard, preset } = {}) {
    if (key.startsWith(PAGE_KEY)) {
      pages?.restorePage(key.slice(PAGE_KEY.length));
      return undefined;
    }
    const custom = key.startsWith('custom:');
    const spec = custom ? registry.get('ai-widget') : registry.get(key);
    if (!spec) return;
    let config;
    if (!custom && spec.configure) {
      config = await spec.configure(preset || {}, appCtx);
      if (!config) return;
    }
    const size = sizeFor(key);
    const i = spec.multiple ? Grid.nextInstanceId(layout, key.replace(':', '_')) : key;
    const item = { i, widget: key, w: size.w, h: size.h };
    if (config) item.config = config;
    let next = Grid.addItem(layout, item);
    if (next === layout) {
      if (!cards().some((it) => it.i === i)) toast('The page is full. Remove a card first.');
      return;
    }
    // `lg` holds every card; a dropped card also takes its place in the arrangement on screen.
    if (at) {
      const dropped = { ...item, w: widthOnBoard(item.w) };
      next = Grid.withBreakpoint(next, bp, Grid.insertItem(board.items(), dropped, at, board.cols()));
    }
    update(next);
    refreshData();
    const needsApproval = custom && !aiRecord(item)?.approved;
    if (needsApproval) {
      setEditing(false);
      toast('Widget added — review and approve it on its card.');
    }
    const cell = cells.get(i)?.cell;
    cell?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    if (keyboard && !needsApproval) cell?.querySelector(':scope > .pk-bento-edit')?.focus({ preventScroll: true });
    return i;
  }

  // Sharing. A widget leaves as a .pkwidget file (from its Share button in Customize); a file a
  // classmate sent comes back through Customize or by dropping it on Today. Shared AI widgets arrive
  // unapproved and Web pages go through their settings, so the person opening it always decides.
  async function shareWidget(id) {
    const item = cards().find((it) => it.i === id);
    if (!item) return;
    const res = isCustom(item)
      ? await polykit.dashboard.exportWidget({ id: item.widget.slice('custom:'.length) })
      : await polykit.dashboard.exportWidget({ web: { ...item.config, title: titleOf(item) } });
    if (res?.cancelled) return;
    toast(res?.success ? `Saved ${res.name}. Send it to a classmate, then they drop it on their Today page.` : res?.message || 'The widget could not be saved');
  }

  async function addShared(res) {
    if (!res || res.cancelled) return;
    if (!res.success) {
      toast(res.message || 'That widget could not be opened');
      return;
    }
    if (res.kind === 'web-page') {
      await addWidget('web-page', { preset: res.config });
      return;
    }
    opening.add(res.id);
    try {
      await syncAiWidgets();
      await addWidget(`custom:${res.id}`);
    } finally {
      opening.delete(res.id);
    }
  }

  // `openId`: a .pkwidget opened from the file manager; without it a file dialog asks for one.
  const openSharedFile = async (openId) => addShared(await polykit?.dashboard?.openWidgetFile?.(openId ? { openId } : undefined));

  const isWidgetFile = (file) => /\.pkwidget$/i.test(file?.name || '');
  const draggingFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  view?.addEventListener('dragover', (e) => {
    if (!draggingFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  view?.addEventListener('drop', async (e) => {
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    e.preventDefault();
    const file = files.find(isWidgetFile);
    if (!file) {
      toast('Drop a .pkwidget file here to add a shared widget.');
      return;
    }
    if (file.size > 512 * 1024) {
      toast('The file is too large to be a PolyKit widget.');
      return;
    }
    await addShared(await polykit.dashboard.importWidget(await file.text()));
  });

  /** Custom widgets are never placed automatically: they wait in the dock. Deleted ones leave the page. */
  async function syncAiWidgets() {
    const res = await polykit?.dashboard?.listWidgets?.().catch(() => null);
    if (!res?.success) return;
    aiWidgets = res.widgets || [];
    const ids = new Set(aiWidgets.map((w) => w.id));
    let next = layout;
    for (const item of layout.breakpoints.lg) {
      if (isCustom(item) && !ids.has(item.widget.slice(7))) next = Grid.removeItem(next, item.i);
    }
    const known = announced || new Set(layout.customWidgets);
    const fresh = aiWidgets.filter((w) => !known.has(w.id) && !opening.has(w.id));
    if (fresh.length) {
      const what = fresh.length === 1 ? `"${fresh[0].title}" is` : `${fresh.length} widgets are`;
      toast(`${what} ready to add from Customize on Today.`);
    }
    announced = ids;
    const customWidgets = [...ids];
    const changed = next !== layout || customWidgets.join() !== layout.customWidgets.join();
    layout = { ...next, customWidgets };
    if (changed) persistence.save(layout);
    render();
  }

  function setEditing(on, { category } = {}) {
    if (editing !== on) {
      editing = on;
      dragLayer.cancel();
      dock?.show(on);
      pages?.setArranging(on);
      pkRoot.PolyKitSidebarLinks?.get?.(pkRoot.document)?.setArranging(on);
      view.classList.toggle('is-editing', on);
      const btn = $('btn-bento-edit');
      if (btn) {
        btn.setAttribute('aria-pressed', String(on));
        btn.classList.toggle('btn-primary', on);
        const lbl = btn.querySelector('.pk-labeled-btn-text');
        if (lbl) lbl.textContent = on ? 'Done' : 'Customize';
      }
      render();
      if (!on) persistence.flush();
    }
    if (on && category) dock?.selectCategory?.(category);
  }

  function enterEdit(category) {
    setEditing(true, { category });
  }

  async function resetLayout() {
    const ok = await Sheet.confirm({
      title: 'Reset Today and the sidebar?',
      text: 'Cards go back to their original places and widgets you added are taken off the page. The sidebar shows every page again, in its first order.',
      confirmLabel: 'Reset layout',
      danger: true,
    });
    if (!ok) return;
    layout = (await persistence.reset()) || Grid.defaultLayout();
    pages?.reset();
    pkRoot.PolyKitSidebarLinks?.get?.(pkRoot.document)?.reset();
    // The default layout includes the cards addons place on their first run.
    try {
      const auto = new Set(registry.list().filter((s) => s.autoAdd).map((s) => s.id));
      const seen = JSON.parse(pkRoot.localStorage?.getItem(AUTO_ADDED_KEY) || '[]').filter((id) => !auto.has(id));
      pkRoot.localStorage?.setItem(AUTO_ADDED_KEY, JSON.stringify(seen));
    } catch {
      /* storage off: addon cards stay off the reset layout */
    }
    placeAutoWidgets();
    courseCards.follow();
    await syncAiWidgets();
    render();
    refreshData();
  }

  // Widgets that ask for it (addon widgets use `autoAdd`) are placed once, the first time they appear.
  // Removing such a card afterwards is respected: it is never placed again on its own.
  const AUTO_ADDED_KEY = 'polykit_bento_auto_added_v1';
  function placeAutoWidgets() {
    let seen;
    try {
      seen = new Set(JSON.parse(pkRoot.localStorage?.getItem(AUTO_ADDED_KEY) || '[]'));
    } catch {
      seen = new Set();
    }
    // What an addon adds by itself is not the person's change: the page stays what it was otherwise.
    const { base, away, before, ...plain } = layout;
    let next = plain;
    let changed = false;
    // A card registered with formerIds takes over saved cards that still use one of its old ids.
    for (const spec of registry.list()) {
      const former = (Array.isArray(spec.formerIds) ? spec.formerIds : []).filter((f) => !registry.get?.(f));
      if (!former.length || spec.multiple) continue;
      for (const f of former) if (seen.has(f)) seen.add(spec.id);
      for (const [bpName, items] of Object.entries(next.breakpoints)) {
        if (!items.some((it) => former.includes(it.widget))) continue;
        let kept = items.some((it) => it.widget === spec.id);
        const moved = [];
        for (const it of items) {
          if (!former.includes(it.widget)) { moved.push(it); continue; }
          if (kept) continue; // already on the board under its new id
          kept = true;
          moved.push({ ...it, i: spec.id, widget: spec.id });
        }
        next = Grid.withBreakpoint(next, bpName, moved);
        changed = true;
      }
    }
    for (const spec of registry.list()) {
      if (!spec.autoAdd || spec.multiple || Grid.FIXED_WIDGETS.includes(spec.id) || seen.has(spec.id)) continue;
      seen.add(spec.id);
      changed = true;
      if (next.breakpoints.lg.some((it) => it.i === spec.id)) continue;
      const size = sizeFor(spec.id);
      const item = { i: spec.id, widget: spec.id, w: size.w, h: size.h };
      // autoAdd: { x, y, shareWith } asks for a spot; with shareWith, that card gives up the top of its space.
      const at = spec.autoAdd && typeof spec.autoAdd === 'object' ? spec.autoAdd : null;
      if (at && Number.isFinite(at.x) && Number.isFinite(at.y)) {
        const lg = next.breakpoints.lg;
        const items = at.shareWith ? Grid.shareItem(lg, item, at, String(at.shareWith), Grid.COLS.lg, registry.get?.(String(at.shareWith))?.minSize?.h || 3) : Grid.insertItem(lg, item, at, Grid.COLS.lg);
        next = Grid.withBreakpoint(next, 'lg', items);
      } else {
        next = Grid.addItem(next, item);
      }
    }
    if (!changed) return;
    try {
      pkRoot.localStorage?.setItem(AUTO_ADDED_KEY, JSON.stringify([...seen]));
    } catch {
      /* storage full: the card is simply offered again next time */
    }
    if (next !== plain) {
      layout = { ...next, ...(base ? { base } : {}), ...(away ? { away } : {}), ...(before ? { before } : {}) };
      persistence.save(layout);
    }
  }

  /**
   * A page from PolyKit 4.4.0 or before did not draw the cards that had nothing to show: course cards without a course
   * addon, pins without one. They are put away once, so the page looks as it did and from now on is what it says.
   */
  async function settlePage() {
    if (layout.exact) return;
    const pins = (await polykit?.tasks?.getState?.().catch(() => null))?.pinnedAssignmentIds || [];
    const courses = hasCourses();
    if (courses) courseCards.know(true); // these people have had the course cards, or took them off
    layout = Grid.settle(layout, (it) => (Grid.COURSE_WIDGETS.includes(it.widget) && !courses) || (it.widget === 'pinned-strip' && !(courses && pins.length)));
    persistence.save(layout);
  }

  const hasCourses = () => Boolean(slots()?.courseworkProviders?.().length);
  const courseCards = pkRoot.PolyKitBentoCourseCards.create({
    host: gridEl,
    grid: Grid,
    hasCourses,
    layout: () => layout,
    save(next) {
      layout = next;
      persistence.save(layout);
      render();
      refreshData();
    },
    refresh: refreshData,
    reveal: (widget) => gridEl.querySelector(`.pk-bento-cell[data-widget="${widget}"]`)?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' }),
  });

  /** Says that an assignment was pinned, and where: a page without a card for pins offers one. */
  function pinned() {
    if (Grid.isAway(layout, 'pinned-strip')) {
      layout = { ...layout, away: layout.away.filter((id) => id !== 'pinned-strip') };
      persistence.save(layout);
      render();
    }
    if (cards().some((it) => ['pinned-strip', 'starred'].includes(it.widget))) toast('Assignment pinned to Today');
    else toast('Assignment pinned', { actionLabel: 'Show on Today', onAction: () => addWidget('pinned-strip') });
  }

  async function init() {
    const saved = await persistence.load();
    if (saved) layout = saved;
    await settlePage();
    placeAutoWidgets();
    render();
    started = true;
    courseCards.follow();
    await syncAiWidgets();
  }

  /** An addon started while PolyKit is open: its cards join Today as they would at a start. */
  function addonsChanged() {
    placeAutoWidgets();
    render();
    courseCards.follow();
    if (editing) dock?.update(catalogEntries());
  }
  slots()?.onChange?.((what) => {
    if (started && (what === 'courseworkProviders' || what === 'rollback')) courseCards.follow();
  });

  $('btn-bento-edit')?.addEventListener('click', () => setEditing(!editing));
  aiReadyBtn?.addEventListener('click', () => enterEdit('ai'));

  if (typeof ResizeObserver !== 'undefined' && gridEl) {
    new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width || 0;
      if (!width) return; // Today is hidden
      const next = Grid.breakpointForWidth(width);
      if (next === bp) return;
      bp = next;
      dragLayer.cancel();
      pkRoot.requestAnimationFrame(render);
    }).observe(gridEl);
  }
  if (typeof MutationObserver !== 'undefined' && view) {
    new MutationObserver(() => {
      if (view.classList.contains('hidden') && editing) setEditing(false);
    }).observe(view, { attributes: true, attributeFilter: ['class'] });
  }
  polykit?.dashboard?.onChanged?.((change) => {
    if (change?.type === 'note') return; // the sticky note itself listens
    if (change?.type !== 'layout') syncAiWidgets();
    else if (editing || persistence.waiting()) persistence.keepMine();
    else init();
  });
  pages?.onChange(() => { if (editing) dock?.update(catalogEntries()); });

  return {
    init,
    addonsChanged,
    pinned,
    addWidget,
    removeWidget,
    setEditing,
    enterEdit,
    syncAiWidgets,
    openSharedFile,
    getLayout: () => layout,
  };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'todayBento', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
