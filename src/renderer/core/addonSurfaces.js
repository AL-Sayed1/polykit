// Places addons reach into PolyKit's own screens: actions on things the person has (menus), viewers for file types
// PolyKit cannot show, going to a note, deck, card or task, and study sessions. Also the Import/Export menu entries
// that main modules add. Loaded before core/addons.js.
(function (root) {
  'use strict';

  const ACTION_KINDS = ['page', 'notebook', 'deck', 'card', 'task', 'selection'];
  const GO_KINDS = ['page', 'journal', 'notebook', 'deck', 'card', 'task', 'view', 'source'];

  const actions = [];
  const viewers = [];
  const sessionListeners = { start: new Set(), end: new Set() };
  const appListeners = { ready: new Set(), quit: new Set() };
  let ctx = null;
  let session = null;
  let ready = false;

  const remove = (list, item) => () => {
    const at = list.indexOf(item);
    if (at >= 0) list.splice(at, 1);
  };
  const safely = (who, what, fn) => {
    try {
      const out = fn();
      if (out && typeof out.catch === 'function') out.catch((err) => console.warn(`[addons] ${who}: ${what} failed`, err));
      return out;
    } catch (err) {
      console.warn(`[addons] ${who}: ${what} failed`, err);
      return undefined;
    }
  };

  /* ------------------------------------------------------------ actions */

  function addAction(addonId, def = {}) {
    const on = (Array.isArray(def.on) ? def.on : [def.on]).map(String);
    if (!on.length || on.some((k) => !ACTION_KINDS.includes(k))) throw new Error(`content.addAction: on is one or more of ${ACTION_KINDS.join(', ')}`);
    if (typeof def.run !== 'function') throw new Error('content.addAction needs run({ kind, ids, text })');
    const id = String(def.id || '');
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(id)) throw new Error('content.addAction: id must be lower-case letters, digits and dashes');
    const key = `${addonId}:${id}`;
    if (actions.some((a) => a.key === key)) throw new Error(`content.addAction: "${id}" is already added`);
    const action = { key, addonId, label: String(def.label || id).slice(0, 40), on, when: def.when, run: def.run };
    actions.push(action);
    // Task rows have their own buttons.
    if (on.includes('task')) {
      root.PolyKitAddonSlots?.addTaskAction({
        key,
        addonId,
        label: action.label,
        title: '',
        when: (task) => actions.includes(action) && (!action.when || action.when({ kind: 'task', ids: [task.id] })),
        run: (task) => action.run({ kind: 'task', ids: [task.id] }),
      });
    }
    const off = remove(actions, action);
    return () => {
      off();
      if (on.includes('task')) root.PolyKitAddonSlots?.removeTaskAction(key);
    };
  }

  /** Menu entries for one kind of thing: [{ label, run }]. */
  function actionItems(kind, ids, text) {
    const context = () => ({ kind, ids: [...ids].map(String), ...(text === undefined ? {} : { text: String(text) }) });
    return actions
      .filter((a) => a.on.includes(kind) && (!a.when || safely(a.addonId, 'when', () => a.when(context()))))
      .map((a) => ({ label: a.label, run: () => safely(a.addonId, `action "${a.label}"`, () => a.run(context())) }));
  }

  /* ------------------------------------------------------------ viewers */

  function addViewer(addonId, def = {}) {
    const extensions = (Array.isArray(def.extensions) ? def.extensions : []).map((e) => String(e).replace(/^\./, '').toLowerCase()).filter(Boolean);
    if (!extensions.length) throw new Error('views.addViewer needs extensions, like ["epub"]');
    if (typeof def.open !== 'function') throw new Error('views.addViewer needs open(el, { url, name, ext })');
    const viewer = { addonId, extensions, label: String(def.label || addonId).slice(0, 40), open: def.open };
    viewers.push(viewer);
    return remove(viewers, viewer);
  }

  /** Shows a file with an addon's viewer (the first loaded wins). False when none takes this type. */
  function view(el, file) {
    const ext = String(file.ext || '').replace(/^\./, '').toLowerCase();
    const viewer = viewers.find((v) => v.extensions.includes(ext));
    if (!viewer) return false;
    el.textContent = '';
    const host = el.ownerDocument.createElement('div');
    host.className = 'pk-addon-viewer';
    host.dataset.addon = viewer.addonId;
    el.appendChild(host);
    safely(viewer.addonId, 'viewer', () => viewer.open(host, { url: file.url, name: file.name, ext }));
    return true;
  }

  /* ------------------------------------------------------------ documents */

  /** Whether PolyKit's document reader shows this file: { name, mimetype? }. */
  const canReadDocument = (file) => Boolean(ctx && ctx.features.reader.canOpen(String(file?.name || ''), String(file?.mimetype || '')));

  /**
   * Opens a file of one of this addon's file sources in the document reader. True once it is on screen; false when it
   * is not a document or could not be opened (the reader then says why).
   */
  async function openDocument(addonId, def = {}) {
    const text = (value) => String(value ?? '').trim();
    if (!text(def.name)) throw new Error('documents.open needs name, the file\'s name');
    if (!/^https?:\/\//i.test(text(def.fileurl))) throw new Error('documents.open needs fileurl, the file\'s http or https address');
    if (!canReadDocument(def)) return false;
    const material = {
      kind: 'remote',
      provider: text(def.sourceId) || addonId,
      name: text(def.name),
      fileurl: text(def.fileurl),
      courseId: def.courseId,
      mimetype: text(def.mimetype),
      size: def.size,
      timemodified: def.timemodified,
    };
    return ctx.features.reader.open({ material }, { beside: def.beside === undefined ? undefined : Boolean(def.beside), name: material.name });
  }

  /* ------------------------------------------------------------ going places */

  /** { kind, id, anchor? } → true when it was opened, false when there is no such thing. */
  async function open(target = {}) {
    const { kind, id, anchor } = target;
    if (!ctx || !GO_KINDS.includes(kind) || typeof id !== 'string' || !id) return false;
    const { polykit, state } = ctx.api;
    const features = ctx.features;
    if (kind === 'view') {
      if (!root.document.getElementById(`view-${id.replace(/[^\w:-]/g, '')}`)) return false;
      await ctx.api.switchView(id);
      return true;
    }
    if (kind === 'source') return features.reader.openLink(root.PolyKitSourceDocs.linkFor(id, anchor));
    if (kind === 'page' || kind === 'journal') {
      if (kind === 'journal' && !/^\d{4}-\d{2}-\d{2}$/.test(id)) return false;
      if (kind === 'page') {
        const res = await polykit.notebook.readPage({ id }).catch(() => null);
        if (!res?.success) return false;
      }
      await features.notebook.openDoc({ kind, id, blockId: anchor });
      return true;
    }
    if (kind === 'notebook') {
      await ctx.api.switchView('study');
      features.notebook.show('notes');
      await features.notebookTree.refresh();
      if (!features.notebookTree.notebooks().some((n) => n.id === id)) return false;
      await features.notebookTree.activate(id);
      return true;
    }
    if (kind === 'task') {
      await ctx.api.loadTasksState();
      if (!(state.todos || []).some((t) => t.id === id)) return false;
      state.editingTaskId = id;
      await ctx.api.switchView('tasks');
      features.tasks.renderTasksView();
      const form = () => root.document.querySelector(`[data-t-edit-form="${id.replace(/[^\w-]/g, '')}"]`);
      if (!form()) {
        // Hidden by the person's search or filters: show everything.
        root.document.getElementById('btn-tasks-clear-filters')?.click();
        root.document.querySelector('#tasks-filter-tabs button[data-tfilter="all"]')?.click();
      }
      form()?.scrollIntoView({ block: 'center' });
      return Boolean(form());
    }
    const res = await polykit.study.getDeck(id).catch(() => null);
    if (!res?.success || !res.deck) return false;
    const card = kind === 'card' ? res.deck.cards.find((c) => c.id === anchor) : null;
    if (kind === 'card' && !card) return false;
    await ctx.api.switchView('study');
    await features.studyHub.openStudyScope({ scope: 'deck', deckId: id, mode: 'practice', queueMode: 'all' });
    if (card) features.studyCardEditor.openStudyCardModal(card, id);
    return true;
  }

  /** The polykit:// link to the page, deck or view on screen. */
  function place() {
    if (!ctx) return '';
    const { state } = ctx.api;
    const section = state.view === 'study' ? ctx.features.notebook?.section() : '';
    const doc = section === 'notes' ? ctx.features.notebookPage?.current() : null;
    const deck = section === 'practice' && state.studyScope === 'deck' ? state.selectedDeckId : null;
    if (doc?.id) return `polykit://open/${doc.kind === 'journal' ? 'journal' : 'page'}/${encodeURIComponent(doc.id)}`;
    if (deck) return `polykit://open/deck/${encodeURIComponent(deck)}`;
    return state.view ? `polykit://open/view/${encodeURIComponent(state.view)}` : '';
  }

  /* ------------------------------------------------------------ polykit:// links (main/deepLinks.js) */

  async function followLink(link) {
    const toast = ctx?.api?.toast;
    if (link.type === 'notice') return toast?.(link.message);
    if (link.type === 'store') return ctx?.features?.addonStore?.followLink(link.target);
    if (link.type === 'open') {
      if (!(await open(link.target))) toast?.('PolyKit has nothing at that link.');
      return undefined;
    }
    const doc = root.document;
    const always = doc.createElement('input');
    always.type = 'checkbox';
    const label = doc.createElement('label');
    label.className = 'row-flex';
    label.append(always, doc.createTextNode(' Always allow links for this addon'));
    const details = [link.path && `Page: ${link.path}`, link.query].filter(Boolean).join(' · ');
    const ok = await root.PolyKitSheet.open({
      title: `Open a link in ${link.name}?`,
      text: `A link outside PolyKit wants to pass something to this addon.${details ? ` ${details}` : ''}`,
      body: label,
      buttons: [{ label: 'Cancel', value: false }, { label: 'Open', value: true, primary: true }],
    });
    return root.polykit.links.answer(link.token, Boolean(ok), Boolean(ok) && always.checked);
  }

  function watchLinks() {
    const links = root.polykit?.links;
    if (!links) return;
    links.onLink((link) => followLink(link));
    links.ready().then(async (res) => {
      for (const link of res?.links || []) await followLink(link);
    }).catch(() => {});
  }

  // What beforeSave checks reported about the person's own save. It is already saved.
  function watchProblems() {
    root.polykit?.addons?.onContentProblems?.(({ problems = [] } = {}) => {
      if (problems.length) ctx?.api?.toast?.(`Saved. ${problems.slice(0, 2).join(' · ')}${problems.length > 2 ? ` (+${problems.length - 2} more)` : ''}`);
    });
  }

  /* ------------------------------------------------------------ study sessions and the app */

  function listen(map, name, addonId, event, fn) {
    if (!map[event]) throw new Error(`${name}.on: the events are ${Object.keys(map).join(' and ')}`);
    if (typeof fn !== 'function') throw new Error(`${name} needs a function`);
    const entry = { addonId, fn };
    map[event].add(entry);
    return () => map[event].delete(entry);
  }

  const emit = (set, what, payload) => {
    for (const entry of set) safely(entry.addonId, what, () => entry.fn(payload && { ...payload }));
  };

  const onSession = (addonId, event, fn) => listen(sessionListeners, 'study.onSession', addonId, event, fn);

  function sessionStart(info) {
    sessionEnd();
    session = { ...info, startedAt: new Date().toISOString() };
    emit(sessionListeners.start, 'session start', session);
  }

  function sessionEnd() {
    if (!session) return;
    const ended = { ...session, endedAt: new Date().toISOString() };
    session = null;
    emit(sessionListeners.end, 'session end', ended);
  }

  function onApp(addonId, event, fn) {
    const off = listen(appListeners, 'app', addonId, event, fn);
    if (event === 'ready' && ready) safely(addonId, 'ready', () => fn());
    return off;
  }

  /** Called by core/addons.js once every addon has started. */
  function start(appCtx) {
    ctx = appCtx;
    ready = true;
    emit(appListeners.ready, 'ready');
    const study = root.document?.getElementById('view-study');
    if (study && root.MutationObserver) {
      new root.MutationObserver(() => { if (study.classList.contains('hidden')) sessionEnd(); }).observe(study, { attributes: true, attributeFilter: ['class'] });
    }
    root.polykit?.addons?.onTransfers?.(() => refreshExporters());
    root.addEventListener?.('beforeunload', () => {
      sessionEnd();
      emit(appListeners.quit, 'quit');
    });
  }

  /* ------------------------------------------------------------ Import and Export entries */

  /** What main modules added for 'deck' or 'note': { importers, exporters }. */
  async function transfers(target) {
    const res = await root.polykit?.addons?.transfers?.().catch(() => null);
    const of = (list) => (Array.isArray(list) ? list.filter((t) => t.for === target) : []);
    return { importers: of(res?.importers), exporters: of(res?.exporters) };
  }

  async function runTransfer(kind, entry, ids, after, where) {
    const res = kind === 'import'
      ? await root.polykit.addons.runImport(entry.addonId, entry.id, where)
      : await root.polykit.addons.runExport(entry.addonId, entry.id, ids);
    if (res?.canceled) return;
    const toast = ctx?.api?.toast;
    toast?.(res?.message || (res?.success ? 'Done' : `${entry.label} failed`));
    if (res?.success && kind === 'import') after?.();
  }

  /**
   * For an Import button: with no addon importers it does what it always did; otherwise it offers a menu with that
   * first. `after` runs once an addon import succeeded.
   */
  async function importButton(button, target, own, after, where) {
    const { importers } = await transfers(target);
    const items = [].concat(own);
    if (!importers.length && items.length === 1) return items[0].run();
    root.PolyKitMenu.open({
      anchor: button,
      label: 'Import',
      items: [...items, ...importers.map((t) => ({ label: `${t.label}…`, run: () => runTransfer('import', t, null, after, where) }))],
    });
    return undefined;
  }

  let exporterCache = [];
  const refreshExporters = async () => {
    const res = await root.polykit?.addons?.transfers?.().catch(() => null);
    exporterCache = Array.isArray(res?.exporters) ? res.exporters : [];
  };

  /** More entries for an Export submenu. */
  const exportItems = (target, ids) => exporterCache
    .filter((t) => t.for === target)
    .map((t) => ({ label: `${t.label}…`, run: () => runTransfer('export', t, [...ids].map(String)) }));

  root.PolyKitAddonSurfaces = {
    ACTION_KINDS, GO_KINDS, addAction, actionItems, addViewer, view, canReadDocument, openDocument, open, place, onSession, sessionStart, sessionEnd,
    onApp, start: (appCtx) => { start(appCtx); refreshExporters(); watchLinks(); watchProblems(); }, importButton, exportItems, refreshExporters, followLink,
  };
})(typeof window !== 'undefined' ? window : globalThis);
