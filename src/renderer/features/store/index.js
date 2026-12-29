// PolyKit renderer feature: the addon store, a full page opened from the Addons button at the bottom of the sidebar
// (button.js), Settings, search and polykit:// links. This file keeps what is shown and answers the clicks; pages.js draws; the main process
// (src/main/addonStore.js) knows the lists and does the installing.
(function attachPolyKitStore(pkRoot) {
  'use strict';

  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('addonStore', function createAddonStoreFeature(appCtx) {
    const doc = pkRoot.document;
    const Pages = pkRoot.PolyKitStorePages;
    const Filter = pkRoot.PolyKitStoreFilter;
    const Changes = pkRoot.PolyKitAddonChanges;
    const { views: VIEWS, toast } = appCtx;
    const appApi = appCtx.api;
    const api = () => pkRoot.polykit?.addonStore;
    const root = doc?.getElementById('view-addons');
    if (!root || !Pages) return {};

    const FILTERS = Filter.NOTHING;
    const ui = {
      page: 'discover', // discover | search | addon | installed | updates | repositories
      addon: '', // "<repository>/<id>" of the addon shown
      slide: 0,
      leave: '', // the view to go back to, or '' when it was opened from the sidebar, where every page is one press away
      fresh: '', // the addon that was installed last, for its "Ready to use"
      filtering: false, // the filter menu is open
      ...FILTERS,
    };
    /** What Back goes to: earlier pages with their filters and scroll. */
    let trail = [];
    let data = { addons: [], repositories: [], installed: [], updates: [], recent: [], featured: [], ready: [], checkedAt: 0 };
    let read = false;
    let checking = false;
    /** addon id → what is happening to it ("Getting…"). */
    const busy = new Map();
    /** Pictures already fetched: "<key>#<index>" → data: address, or null when it could not be loaded. */
    const pictures = new Map();

    // ------------------------------------------------------------------ what the pages show

    const waitsFor = (a) => (a.pendingInstall ? 'install' : a.pendingUpdate ? 'update' : a.pendingRemoval ? 'remove' : a.pendingToggle ? 'switch' : '');

    /** An installed addon as the pages need it: what it waits for, and everything worth telling about it. */
    function installedOne(a) {
      const page = pkRoot.PolyKitAddons?.list?.().find((x) => x.id === a.id);
      const failed = page?.status === 'failed' ? `Could not start: ${page.error}` : '';
      const error = a.error || failed;
      return {
        ...a,
        name: a.name || a.id,
        status: error ? 'error' : a.status,
        error,
        waits: waitsFor(a),
        notes: [...new Set([...(a.notices || []), ...(pkRoot.PolyKitAddons?.notices?.(a.id) || [])])],
      };
    }

    /** What an installed addon's button does besides being there: its page, its theme or its settings; '' for none. */
    const viewOf = (id) => VIEWS.list().find((v) => v.addon === id);
    const themesOf = (id) => (pkRoot.PolyKitThemes?.list?.() || []).filter((t) => t.id.startsWith(`${id}:`));
    const settingsOf = (id) => doc.querySelector(`#view-settings .pk-set-section[data-addon="${id}"]`) || doc.querySelector(`#view-settings [data-addon="${id}"]:not(.notif-cat-tile)`);
    function opens(id) {
      if (viewOf(id)) return 'Open';
      const themes = themesOf(id);
      if (themes.length) return themes.some((t) => t.id === pkRoot.PolyKitThemes.current()) ? '' : themes.length > 1 ? 'See Themes' : 'Use Theme';
      return settingsOf(id) ? 'Settings' : '';
    }

    /** What is typed and picked now. Only the search page has any of it. */
    const inUse = () => (ui.page === 'search' ? { query: ui.query, category: ui.category, tags: ui.tags, source: ui.source } : FILTERS);

    function model() {
      const addons = data.addons.map((a) => ({ ...a, key: `${a.source}/${a.id}` }));
      const installed = data.installed.map(installedOne);
      const repos = data.repositories;
      const repo = (id) => repos.find((r) => r.id === id) || null;
      const byKey = (key) => addons.find((a) => a.key === key) || null;
      // An addon from a file belongs to the official list when that has it, and so does its next version.
      const listed = (own, a) => own.dev || own.source === a.source || (!own.source && a.source === 'official');
      const own = (a) => installed.find((x) => x.id === a.id && listed(x, a)) || null;
      const official = addons.filter((a) => a.source === 'official');
      return {
        ...ui,
        ...{ checking, busy, addons, installed, repos, repo, byKey, own, opens },
        safeMode: Boolean(data.safeMode),
        checkedAt: data.checkedAt,
        recent: data.recent,
        loading: !read || checking,
        leaveTo: VIEWS.get(ui.leave)?.title || '',
        updates: data.updates,
        updateFor: (a) => data.updates.find((u) => u.id === a.id && u.source === a.source) || null,
        listingOf: (entry) => addons.find((a) => a.id === entry.id && listed(entry, a)) || null,
        repoName: (id) => repo(id)?.name || (id === 'official' ? 'PolyKit' : /^removed\b/.test(id) ? 'a repository you removed' : 'a file'),
        stories: data.featured.map((f) => ({ ...f, a: byKey(`official/${f.id}`) })).filter((f) => f.a),
        shelves: Pages.shelvesOf(official, pkRoot.PolyKitAddonCategories.CATEGORIES),
        // A picture that could not be had is as good as none.
        hasPicture: (a) => a.pictures.length > 0 && pictures.get(`${a.key}#0`) !== null,
        ...looked(addons, (id) => repo(id)?.name || ''),
        filters: ui.filtering ? Filter.options(addons, inUse(), repos, (id) => repo(id)?.name || '') : null,
      };
    }

    /** What a search or a category leaves. A category with nothing in it, as a button elsewhere may open, shows every addon. */
    function looked(addons, nameOf) {
      const found = Filter.find(addons, ui, nameOf);
      const only = ui.category && !ui.query && !ui.source && !ui.tags.length;
      return { found: found.length || !only ? found : addons, instead: !found.length && Boolean(only) };
    }

    // ------------------------------------------------------------------ drawing

    const scroller = () => doc.getElementById('workspace-scroll');
    const shown = () => appCtx.state.view === 'addons';
    let drawn = '';
    let drawnAt = '';
    /** The rows that scroll: an addon's pictures, and shelves with more cards than fit. */
    const strips = () => [...root.querySelectorAll('.pk-store-strip > :first-child')];

    /** A way to find the focused control again after the page was drawn anew. */
    function focused() {
      const at = doc.activeElement;
      if (!at || !root.contains(at)) return null;
      const mark = at.id ? [`#${at.id}`] : [...at.attributes].filter((x) => x.name.startsWith('data-')).map((x) => `${at.localName}[${x.name}="${CSS.escape(x.value)}"]`);
      return mark.length ? { mark: mark[0], caret: at.id && typeof at.selectionStart === 'number' ? at.selectionStart : null } : null;
    }

    function draw({ top = null } = {}) {
      if (!shown()) return;
      const html = Pages.page(model());
      if (html !== drawn) {
        const was = focused();
        const rows = strips().map((row) => row.scrollLeft);
        const menu = root.querySelector('.pk-store-filters')?.scrollTop || 0;
        const looking = root.querySelector('#pk-store-filter-find')?.value || '';
        drawn = html;
        root.innerHTML = html;
        // The same page keeps its rows where they were; another page starts at their beginnings.
        const where = `${ui.page} ${ui.addon}`;
        if (where === drawnAt) strips().forEach((row, i) => { if (rows[i]) row.scrollTo({ left: rows[i], behavior: 'instant' }); });
        drawnAt = where;
        dress();
        if (looking) findFilter(looking);
        if (menu && root.querySelector('.pk-store-filters')) root.querySelector('.pk-store-filters').scrollTop = menu;
        if (was) {
          const el = root.querySelector(was.mark);
          el?.focus({ preventScroll: true });
          if (el && was.caret !== null) el.setSelectionRange(was.caret, was.caret);
        }
      }
      if (top !== null && scroller()) scroller().scrollTop = top;
    }

    /** Narrows the filter menu to the choices with a word in them. */
    function findFilter(text) {
      const box = root.querySelector('#pk-store-filter-find');
      if (!box) return;
      if (box.value !== text) box.value = text;
      const words = Filter.wordsOf(text);
      for (const group of root.querySelectorAll('.pk-store-filter-group')) {
        let some = false;
        for (const option of group.querySelectorAll('[role="menuitemcheckbox"], [role="menuitemradio"]')) {
          const fits = words.every((w) => option.textContent.toLowerCase().includes(w));
          option.hidden = !fits;
          some = some || fits;
        }
        group.hidden = !some;
      }
      root.querySelector('.pk-store-filter-none').hidden = [...root.querySelectorAll('.pk-store-filter-group')].some((g) => !g.hidden);
    }

    function showFilters(on) {
      if (ui.filtering === on) return;
      ui.filtering = on;
      draw();
      (on ? root.querySelector('#pk-store-filter-find') || root.querySelector('.pk-store-filters button') : root.querySelector('[data-filter]'))?.focus();
    }

    /** Fills in what markup cannot carry: pictures, Kip, and which way the row of pictures can still go. */
    function dress() {
      showPictures(root);
      for (const spot of root.querySelectorAll('.pk-store-kip')) {
        try { spot.replaceChildren(pkRoot.PolyKitKipPortrait.portrait(spot.dataset.face)); } catch { spot.remove(); }
      }
      for (const row of strips()) {
        const ends = () => {
          row.parentElement.classList.toggle('at-start', row.scrollLeft < 8);
          row.parentElement.classList.toggle('at-end', row.scrollLeft + row.clientWidth > row.scrollWidth - 8);
        };
        row.addEventListener('scroll', ends, { passive: true });
        if (typeof ResizeObserver === 'function') new ResizeObserver(ends).observe(row);
        ends();
      }
    }

    const near = typeof IntersectionObserver === 'function' ? new IntersectionObserver((seen) => {
      for (const s of seen) if (s.isIntersecting) { near.unobserve(s.target); load(s.target); }
    }, { rootMargin: '500px' }) : null;

    function showPictures(within) {
      for (const img of within.querySelectorAll('img[data-picture]')) fetchPicture(img, near);
    }
    /** Puts a picture in its place, asking for it now or, given `near`, when it is about to be seen. */
    function fetchPicture(img, watcher = null) {
      const src = pictures.get(`${img.dataset.picture}#${img.dataset.index}`);
      if (src !== undefined) place(img, src);
      else if (watcher) watcher.observe(img);
      else load(img);
    }
    async function load(img) {
      const { picture: key, index } = img.dataset;
      const [source, id] = key.split('/');
      const res = await api().picture(source, id, index).catch(() => null);
      pictures.set(`${key}#${index}`, res?.src || null);
      if (!res?.src) draw();
      if (img.isConnected) place(img, res?.src);
    }
    function place(img, src) {
      if (src) img.src = src;
      else img.classList.add('is-missing');
    }

    // ------------------------------------------------------------------ getting around

    const here = () => ({ page: ui.page, addon: ui.addon, query: ui.query, category: ui.category, tags: [...ui.tags], source: ui.source, top: scroller()?.scrollTop || 0 });

    function go(page, more = {}, { keep = false } = {}) {
      if (!keep) ui.filtering = false;
      const next = { addon: '', ...(keep ? {} : FILTERS), ...more, page };
      if (next.page !== ui.page || next.addon !== ui.addon || (!keep && page === 'search')) {
        trail.push(here());
        if (trail.length > 30) trail.shift();
      }
      if (next.addon.split('/')[1] !== ui.fresh) ui.fresh = '';
      Object.assign(ui, next);
      draw({ top: 0 });
      root.querySelector('.pk-store-page')?.setAttribute('tabindex', '-1');
    }

    function back() {
      ui.filtering = false;
      const { top, ...was } = trail.pop() || { page: 'discover', addon: '', ...FILTERS, top: 0 };
      Object.assign(ui, was);
      draw({ top });
    }

    /**
     * Opens the store from anywhere in PolyKit: `open('addon', { addon: 'official/anki' })`, `open('updates')`…
     * `back`: whether it offers the way back to the page it was opened from.
     */
    function open(page = 'discover', more = {}, { back: returns = true } = {}) {
      if (!shown() || !returns) trail = [];
      if (!returns) ui.leave = '';
      Object.assign(ui, FILTERS, { addon: '', page, filtering: false }, more);
      if (shown()) return draw({ top: 0 });
      offersBack = returns;
      return appApi.switchView('addons');
    }

    function leave() {
      appApi.switchView(ui.leave);
      if (ui.leave === 'settings') pkRoot.PolyKitSettingsLayout?.reveal('set-addons-card');
    }

    // ------------------------------------------------------------------ what is known

    async function readState(ask = '') {
      const res = await api()?.state(ask).catch(() => null);
      if (!res?.success) return;
      data = res;
      read = true;
      draw();
    }

    /** Asks the repositories again; without `force` only the ones that were not just asked. */
    async function check(force = false) {
      if (checking) return;
      checking = true;
      draw();
      await readState(force ? 'force' : 'ask');
      checking = false;
      draw();
      const failed = data.repositories.filter((r) => r.problem);
      if (force && failed.length) toast(failed.length === data.repositories.length ? 'The addon lists could not be reached. Check your connection.' : `${failed.map((r) => r.name).join(', ')} could not be reached.`);
    }

    // ------------------------------------------------------------------ installing, updating, removing

    const nameOf = (id) => data.installed.find((a) => a.id === id)?.name || data.addons.find((a) => a.id === id)?.name || id;
    const later = (note) => toast(note, { actionLabel: 'Restart Now', onAction: () => pkRoot.polykit.addons.restart(), duration: 10000 });

    /** One change to an installed or new addon: shows it is under way, does it, and brings the page in line. */
    async function change(id, saying, work, { done = '', waiting = '' } = {}) {
      const why = data.installed.some((a) => a.id === id) && Changes.busyWith();
      if (why) return toast(why);
      if (busy.has(id)) return undefined;
      busy.set(id, saying);
      draw();
      const res = await Promise.resolve(work()).catch((err) => ({ success: false, message: err?.message }));
      busy.delete(id);
      const said = !res?.success ? res?.message || 'That did not work. Try again.' : res.live ? done : '';
      await Changes.apply([{ id, page: res?.page }], said);
      if (res?.success && !res.live && !res.asks && waiting) later(waiting);
      await readState();
      return res;
    }

    /** Gets an addon or its new version. Asks first where PolyKit did not make it, or when it can do more now. */
    async function get(key) {
      const m = model();
      const a = m.byKey(key);
      if (!a) return;
      const own = m.own(a);
      const elsewhere = own ? null : m.installed.find((x) => x.id === a.id);
      if (!own && a.source !== 'official' && !(await ask(Pages.trustSheet(m, a, elsewhere)))) return;
      if (!own && a.source === 'official' && elsewhere && !(await ask(Pages.switchSheet(m, a, elsewhere)))) return;
      const was = own || elsewhere;
      if (!was) ui.fresh = a.id;
      const said = { done: was ? `${a.name} is now ${a.version}` : '', waiting: `${a.name} ${was ? 'updates' : 'starts'} when PolyKit restarts` };
      const fetch = (agreed) => () => api().get(a.source, a.id, agreed);
      const res = await change(a.id, was ? 'Updating…' : 'Getting…', fetch(false), said);
      if (res?.asks && (await ask(Pages.moreSheet([{ addon: res.addon, added: res.asks }])))) await change(a.id, 'Updating…', fetch(true), said);
    }

    /** Every update at once, with one question for all that can do more than before and one page load at the end. */
    async function updateAll() {
      const why = Changes.busyWith();
      if (why) return toast(why);
      const list = [...data.updates];
      const ready = data.ready.filter((id) => !list.some((u) => u.id === id));
      for (const u of list) busy.set(u.id, 'Waiting…');
      for (const id of ready) busy.set(id, 'Waiting…');
      const pages = [];
      const problems = [];
      const asks = [];
      let waits = 0;
      let good = 0;
      const one = async (id, work, source = '') => {
        busy.set(id, 'Updating…');
        draw();
        const res = await work().catch((err) => ({ success: false, message: err?.message }));
        busy.delete(id);
        if (res?.asks) return asks.push({ id, source, addon: res.addon, added: res.asks });
        if (!res?.success) problems.push(`${nameOf(id)}: ${res?.message || 'could not be updated.'}`);
        else if (res.live) good += 1;
        else waits += 1;
        return pages.push({ id, page: res?.page });
      };
      for (const u of list) await one(u.id, () => api().get(u.source, u.id, false), u.source);
      for (const id of ready) await one(id, () => api().finish(id));
      if (asks.length && (await ask(Pages.moreSheet(asks)))) for (const u of asks.splice(0)) await one(u.id, () => api().get(u.source, u.id, true));
      const note = [good && `${good} ${good === 1 ? 'addon' : 'addons'} updated`, waits && `${waits} more with the next restart`, ...problems].filter(Boolean).join('. ');
      await Changes.apply(pages, note);
      return readState();
    }

    async function remove(id) {
      const name = nameOf(id);
      const entry = data.installed.find((a) => a.id === id);
      const fresh = entry?.pendingInstall;
      if (!fresh && !(await pkRoot.PolyKitSheet.confirm({ title: `Remove ${name}?`, text: 'Everything it saved goes with it. What you made in PolyKit stays.', confirmLabel: 'Remove', danger: true }))) return;
      await change(id, 'Removing…', () => api().uninstall(id), { done: `${name} was removed`, waiting: fresh ? '' : `${name} goes when PolyKit restarts` });
    }

    const setOn = (id, on) => change(id, on ? 'Switching on…' : 'Switching off…', () => api().setEnabled(id, on), { waiting: `${nameOf(id)} is ${on ? 'on' : 'off'} after a restart` });
    const finish = (id) => change(id, 'Updating…', () => api().finish(id), { done: `${nameOf(id)} is up to date`, waiting: `${nameOf(id)} updates when PolyKit restarts` });

    /** A picked .pkaddon once the person said yes to what it is: { bytes, addon }, or null. */
    async function reviewed(file) {
      const maxMb = pkRoot.PolyKitProjectMeta.ADDON_LIMITS.maxPackageMb;
      const no = (why) => { toast(why); return null; };
      if (!file) return null;
      if (!/\.pkaddon$/i.test(file.name || '')) return no('Pick a .pkaddon file');
      if (file.size > maxMb * 1024 * 1024) return no(`That file is larger than ${maxMb} MB`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const about = await pkRoot.polykit.addons.describe(bytes).catch((err) => ({ success: false, message: err?.message }));
      if (!about?.success) return no(about?.message || 'That file is not a PolyKit addon');
      return (await pkRoot.PolyKitAddonReview.open(about.addon)) ? { bytes, addon: about.addon } : null;
    }

    /** Installs a .pkaddon the person picked, after showing what it is. */
    async function installFile(file) {
      const picked = await reviewed(file);
      if (!picked) return;
      await readState(); // the store may not have been opened yet, and an exam only matters to an installed addon
      const { bytes, addon: { id, name } } = picked;
      await change(id, 'Installing…', () => api().installFile(bytes), { done: `${name} is ready`, waiting: `${name} starts when PolyKit restarts` });
    }

    function pickFile(take = installFile) {
      const input = doc.createElement('input');
      input.type = 'file';
      input.accept = '.pkaddon';
      input.addEventListener('change', () => take(input.files?.[0]));
      input.addEventListener('cancel', () => take(null));
      input.click();
    }

    /** Several addons in one question, for api.addons.get (many.js). */
    function getMany(wanted, reason) {
      const why = Changes.busyWith();
      if (why) { toast(why); return Promise.resolve(null); }
      return pkRoot.PolyKitStoreMany.get(wanted, reason, {
        ask,
        api: api(),
        Pages,
        icon: (name, size) => pkRoot.PolyKitIcons.svg(name, size),
        pickFile: (row) => new Promise((resolve) => {
          pickFile(async (file) => {
            const picked = await reviewed(file);
            if (picked && picked.addon.id !== row.id) { toast(`That is ${picked.addon.name}, not ${row.name}`); return resolve(null); }
            return resolve(picked?.bytes || null);
          });
        }),
        loadOne: (id) => pkRoot.PolyKitAddons.loadOne(id),
        finish: async (again) => { await Changes.apply(again ? [{ id: '', page: 'reload' }] : []); await readState(); },
        restart: () => pkRoot.polykit.addons.restart(),
      });
    }

    function openAddon(key) {
      const id = key.split('/')[1];
      const view = viewOf(id);
      if (view) return appApi.switchView(view.id);
      const themes = themesOf(id);
      if (themes.length === 1) return pkRoot.PolyKitThemes.use(themes[0].id).then(() => draw());
      const spot = themes.length ? 'settings-theme-cards' : settingsOf(id);
      appApi.switchView('settings');
      return pkRoot.PolyKitSettingsLayout?.reveal(spot);
    }

    // ------------------------------------------------------------------ menus

    function menuFor(id, anchor, key = '') {
      const a = data.installed.find((x) => x.id === id);
      if (!a) return;
      const m = model();
      const listing = m.listingOf(a);
      const items = [];
      if (listing && !key) items.push({ label: 'View in the Store', run: () => go('addon', { addon: listing.key }) });
      if (a.pendingRemoval) items.push({ label: 'Keep It', run: async () => { await pkRoot.polykit.addons.cancelRemove(id); readState(); } });
      else if (!a.pendingInstall && key) items.push({ label: a.enabled === false ? 'Switch On' : 'Switch Off', run: () => setOn(id, a.enabled === false) });
      if (a.enabled !== false && settingsOf(id)) items.push({ label: 'Settings', run: () => { appApi.switchView('settings'); pkRoot.PolyKitSettingsLayout?.reveal(settingsOf(id)); } });
      if (a.linksAllowed) items.push({ label: 'Ask Before Its Links Open', run: async () => { await pkRoot.polykit.addons.revokeLinks(id); toast(`PolyKit will ask before ${a.name} opens a link`); readState(); } });
      if (a.homepage) items.push({ label: 'Source Code', run: () => pkRoot.polykit.openExternal(a.homepage) });
      if (!a.pendingRemoval) items.push(...(items.length ? [{ divider: true }] : []), { label: a.pendingInstall ? 'Cancel' : 'Remove…', danger: true, run: () => remove(id) });
      pkRoot.PolyKitMenu.open({ anchor, label: `${a.name || id} options`, items });
    }

    function menuForRepo(id, anchor) {
      const r = data.repositories.find((x) => x.id === id);
      if (!r) return;
      pkRoot.PolyKitMenu.open({
        anchor,
        label: `${r.name} options`,
        items: [
          { label: 'Copy Link', run: async () => { await pkRoot.navigator.clipboard.writeText(`https://${r.where}`); toast('Link copied'); } },
          { divider: true },
          { label: 'Remove Repository…', danger: true, run: () => dropRepo(r) },
        ],
      });
    }

    async function dropRepo(r) {
      const mine = data.installed.filter((a) => a.source === r.id);
      const why = mine.length && Changes.busyWith();
      if (why) return toast(why);
      const how = await ask(Pages.dropSheet(r, mine));
      if (!how) return undefined;
      const res = await api().remove(r.id, how === 'remove');
      if (!res?.success) return toast(res?.message || 'It could not be removed.');
      await Changes.apply([{ id: '', page: res.page }], `${r.name} was removed`);
      return readState();
    }

    // ------------------------------------------------------------------ sheets

    let sheet = null;
    /** Shows one of pages.js's sheets. Resolves with what was chosen: true, the value of data-drop, or false. */
    function ask(html, wire = null) {
      sheet?.close(false);
      const focusBack = doc.activeElement;
      return new Promise((resolve) => {
        const el = doc.createElement('div');
        el.className = 'sheet-backdrop pk-store-sheet-back';
        el.innerHTML = html;
        const close = (answer) => {
          if (sheet?.el !== el || sheet.stays?.()) return;
          sheet = null;
          pkRoot.removeEventListener('keydown', onKey, true);
          el.remove();
          focusBack?.focus?.({ preventScroll: true });
          resolve(answer);
        };
        const onKey = (e) => {
          if ([...doc.querySelectorAll('.sheet-backdrop')].at(-1) !== el) return; // another question is on top
          if (e.key === 'Escape') close(false);
          else if (e.key === 'Tab') {
            const stops = [...el.querySelectorAll('button:not([disabled]), input')];
            const at = stops.indexOf(doc.activeElement) + (e.shiftKey ? -1 : 1);
            stops[(at + stops.length) % stops.length]?.focus();
          } else if (!sheet.onKey?.(e)) return;
          e.preventDefault();
          e.stopPropagation();
        };
        sheet = { el, close };
        doc.body.append(el);
        if (!el.querySelector('.pk-store-viewer')) showPictures(el);
        el.addEventListener('pointerdown', (e) => { if (e.target === el) close(false); });
        el.addEventListener('click', (e) => {
          if (e.target.closest('[data-close-sheet]')) close(false);
          else if (e.target.closest('[data-sure]')) close(true);
          else if (e.target.closest('[data-drop]')) close(e.target.closest('[data-drop]').dataset.drop);
        });
        pkRoot.addEventListener('keydown', onKey, true);
        wire?.(sheet);
        el.tabIndex = -1;
        (el.querySelector('input') || el.querySelector('[data-sure]') || el.querySelector('button'))?.focus();
      });
    }

    /** An addon's pictures, large, from the one that was pressed. Closing goes back to the one that was looked at last. */
    async function openShot(index) {
      const a = model().byKey(ui.addon);
      if (!a?.pictures.length) return;
      let view = null;
      await ask(Pages.viewer({}, a), (s) => {
        s.el.classList.add('is-shot');
        for (const img of s.el.querySelectorAll('img[data-picture]')) fetchPicture(img);
        view = pkRoot.PolyKitStoreViewer.wire(s.el.firstElementChild, () => s.close(false));
        view.show(Math.min(index, a.pictures.length - 1));
        s.onKey = view.key;
      });
      if (!sheet) root.querySelector(`[data-shot="${view.at}"]`)?.focus();
    }

    /** Pasting a repository's link shows what is in it before it is added. */
    function addRepository(link = '') {
      return ask(Pages.addSheet(link), (s) => {
        const input = s.el.querySelector('input');
        const spot = s.el.querySelector('[data-link-result]');
        const add = s.el.querySelector('[data-add-repo]');
        let turn = 0;
        let timer = null;
        const look = async () => {
          const text = input.value.trim();
          const mine = (turn += 1);
          add.disabled = true;
          if (!text) { spot.innerHTML = Pages.linkHelp(); return; }
          const waiting = pkRoot.setTimeout(() => { if (mine === turn) spot.innerHTML = Pages.linkBusy(); }, 150);
          const res = await api().preview(text).catch(() => null);
          pkRoot.clearTimeout(waiting);
          if (mine !== turn || sheet !== s) return;
          if (res?.success) spot.innerHTML = Pages.linkFound(res.repository);
          else spot.innerHTML = res?.reason === 'link' ? Pages.linkHelp(res.message) : Pages.linkProblem(res?.message || 'That did not work. Try again.');
          add.disabled = !res?.success;
        };
        const submit = async () => {
          if (add.disabled) return;
          add.disabled = true;
          add.textContent = 'Adding…';
          const res = await api().add(input.value.trim()).catch(() => null);
          if (!res?.success) {
            add.textContent = 'Add Repository';
            spot.innerHTML = Pages.linkProblem(res?.message || 'It could not be added. Try again.');
            return;
          }
          s.close(true);
          await readState();
          if (shown()) go('search', { source: res.id });
          else open('search', { source: res.id });
        };
        input.addEventListener('input', () => {
          add.disabled = true;
          turn += 1;
          pkRoot.clearTimeout(timer);
          timer = pkRoot.setTimeout(look, 350);
        });
        add.addEventListener('click', submit);
        s.onKey = (e) => {
          if (e.key !== 'Enter' || e.target !== input) return false;
          submit();
          return true;
        };
        if (link) look();
      });
    }

    // ------------------------------------------------------------------ clicks

    async function acceptMove(id) {
      const res = await api().acceptMove(id).catch(() => null);
      if (!res?.success) toast(res?.message || 'That did not work. Try again.');
      readState();
    }

    /** One more or one less filter, on top of what is searched now. Without any left, the store goes back to Discover. */
    function narrow(change) {
      const next = { ...inUse(), ...change };
      const any = Filter.some(next);
      if (ui.page === 'search' && any) {
        Object.assign(ui, next);
        draw({ top: 0 });
      } else go(any ? 'search' : 'discover', any ? next : {}, { keep: true });
    }

    /** data-attribute → what a click on it does. The first one found from the inside out wins, in this order. */
    const CLICKS = [
      ['leave', leave],
      ['back', back],
      ['more', (v, el) => menuFor(v.split('/')[1], el, v)],
      ['more-installed', (v, el) => menuFor(v, el)],
      ['repo-more', (v, el) => menuForRepo(v, el)],
      ['get', get],
      ['finish', (v) => finish(v.split('/')[1])],
      ['restart', () => pkRoot.polykit.addons.restart()],
      ['switch-on', (v) => setOn(v.split('/')[1], true)],
      ['open-addon', openAddon],
      ['update-all', updateAll],
      ['check', () => check(true)],
      ['refresh', () => check(true)],
      ['install-file', () => pickFile()],
      ['add-repository', () => addRepository()],
      ['accept-move', acceptMove],
      ['homepage', (v) => pkRoot.polykit.openExternal(v)],
      ['page', (v) => go(v)],
      ['slide', (v) => { ui.slide = Number(v); draw(); }],
      ['filter', () => showFilters(!ui.filtering)],
      ['set-category', (v) => narrow({ category: inUse().category === v ? '' : v })],
      ['set-source', (v) => narrow({ source: inUse().source === v ? '' : v })],
      ['set-tag', (v) => narrow({ tags: Filter.toggleTag(inUse().tags, v) })],
      ['category', (v) => go('search', { category: v })],
      ['tag', (v) => go('search', { tags: [v] })],
      ['repo', (v) => go('search', { source: v })],
      ['clear', () => go('discover')],
      ['shot', (v) => openShot(Number(v))],
      ['strip', (v, el) => { const row = el.closest('.pk-store-strip').firstElementChild; row.scrollBy({ left: Number(v) * row.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }],
      ['addon', (v) => go('addon', { addon: v })],
    ];
    root.addEventListener('click', (e) => {
      if (e.target.closest('.pk-store-switch, .pk-store-auto')) return;
      for (const [name, run] of CLICKS) {
        const el = e.target.closest(`[data-${name}]`);
        if (el && root.contains(el)) {
          run(el.getAttribute(`data-${name}`), el);
          return;
        }
      }
    });

    root.addEventListener('keydown', (e) => {
      if (!ui.filtering) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        showFilters(false);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const stops = [...root.querySelectorAll('.pk-store-filters input, .pk-store-filters button')].filter((el) => !el.hidden && !el.closest('[hidden]'));
        if (!stops.includes(doc.activeElement)) return;
        e.preventDefault();
        stops[(stops.indexOf(doc.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + stops.length) % stops.length].focus();
      }
    });
    doc.addEventListener('pointerdown', (e) => {
      if (!ui.filtering || e.target.closest?.('.pk-store-filter')) return;
      ui.filtering = false;
      // The press may be on something the page draws anew; let its click arrive first.
      pkRoot.setTimeout(() => draw(), 0);
    });
    root.addEventListener('input', (e) => {
      if (e.target.id === 'pk-store-filter-find') return findFilter(e.target.value);
      if (e.target.id !== 'pk-store-search') return undefined;
      // A search typed on another page looks through everything; Back returns to that page.
      if (ui.page !== 'search') {
        trail.push(here());
        Object.assign(ui, FILTERS, { addon: '' });
      }
      ui.query = e.target.value;
      ui.page = Filter.some(ui) ? 'search' : 'discover';
      return draw({ top: 0 });
    });
    root.addEventListener('change', async (e) => {
      const { on, auto } = e.target.dataset;
      if (on) await setOn(on, e.target.checked);
      if (auto) await api().setAuto(auto, e.target.checked);
      if (!on && !auto) return;
      drawn = ''; // the box shows what the person did; draw what became of it
      readState();
    });

    // ------------------------------------------------------------------ the view

    /** The page loaded again and comes back here, so the way out stays what it was. */
    let restored = false;
    let offersBack = true;
    VIEWS.registerView({
      id: 'addons',
      onShow: (_ctx, from) => {
        if (from && from !== 'addons' && !restored) ui.leave = offersBack ? from : '';
        restored = false;
        offersBack = true;
        drawn = '';
        draw({ top: 0 });
        readState().then(() => check());
      },
      onHide: () => {
        ui.filtering = false;
        sheet?.close(false);
      },
    });
    Changes.keepPlace('addons', { save: () => ({ ui: { ...ui, filtering: false }, trail }), restore: (was) => {
      if (!was) return;
      Object.assign(ui, was.ui);
      trail = was.trail || [];
      restored = true;
    } });
    api()?.onChange?.(() => { if (shown() && !busy.size) readState(); });
    doc.addEventListener('polykit:addons-changed', () => { if (shown()) { drawn = ''; draw(); } });
    const fileInput = doc.getElementById('set-addon-file'); // Settings → Addons
    fileInput?.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      await installFile(file);
    });
    // Buttons elsewhere that open the store: data-store-open, with a page, or a category to look through.
    doc.addEventListener('click', (e) => {
      const el = e.target?.closest?.('[data-store-open], [data-store-category]');
      if (!el) return;
      if (el.dataset.storeCategory) open('search', { category: el.dataset.storeCategory });
      else open(el.dataset.storeOpen || 'discover', {}, { back: !el.closest('.sidebar') });
    });

    /** The store's addons as rows for PolyKit's search. The first search only starts reading them. */
    function searchRows() {
      if (!read) readState();
      return data.addons.map((a) => ({
        badge: 'Addon',
        label: a.name,
        sub: data.installed.some((x) => x.id === a.id) ? 'Installed' : 'In the Addon Store',
        searchText: `${a.name} ${a.summary} ${a.category} ${a.tags.join(' ')} addon store`.toLowerCase(),
        action: () => open('addon', { addon: `${a.source}/${a.id}` }),
      }));
    }

    /** What a polykit://store or polykit://repository link asks for (main/deepLinks.js). Nothing is added or installed by it. */
    async function followLink(target) {
      if (target.repository) {
        open('repositories');
        return addRepository(target.repository);
      }
      if (!target.addon) return open();
      await readState();
      const at = () => data.addons.find((a) => a.id === target.addon);
      if (!at()) await readState('ask');
      const a = at();
      return a ? open('addon', { addon: `${a.source}/${a.id}` }) : open('search', { query: target.addon });
    }

    return { open, installFile, getMany, searchRows, followLink };
  });

  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'addonStore', factory };
})(typeof window !== 'undefined' ? window : globalThis);
