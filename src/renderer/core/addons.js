// Addon runtime (renderer).
//
// Installed addons can bring scripts and styles for the app page (manifest `renderer`). PolyKit loads
// them at start-up, before the Today grid is drawn, from polykit-addon://<id>/<path>. Each script
// registers itself:
//
//   PolyKitAddons.register('my-addon', async (api) => { …use api… });
//
// `api` is documented in Help → Addons → "Build an addon" (src/renderer/features/help/pages/addons.js).
// Everything an addon adds goes through the hooks below, so core code never needs to know about it.
(function attachPolyKitAddons(pkRoot) {
  'use strict';

  const ID_RE = /^[a-z][a-z0-9-]{1,39}$/;
  const INIT_TIMEOUT_MS = 8000;
  const SCRIPT_TIMEOUT_MS = 8000;

  const inits = new Map(); // id → init function registered by the addon's scripts
  const loaded = new Map(); // id → { id, name, version, status, error }
  const syncHooks = [];
  const hydrateHooks = [];
  const statusChips = [];
  const spotlightProviders = [];
  const notices = new Map(); // addon id -> [text]: conflicts PolyKit settled, shown in Settings → Addons
  function addNotice(addonId, text) {
    const list = notices.get(addonId) || [];
    const t = cleanText(text, 200);
    if (t && !list.includes(t)) list.push(t);
    notices.set(addonId, list);
  }
  const brand = { name: '', sub: '', footer: '', title: '' };
  const brandOwners = new Map(); // field -> addonId
  let appCtx = null;
  let loadPromise = null;

  // Spotlight asks this for extra results (features/spotlight.js).
  pkRoot.PolyKitSpotlightProviders = {
    list: () => spotlightProviders.map((p) => p.fn),
  };

  const doc = () => pkRoot.document;
  const el = (id) => doc()?.getElementById(id) || null;

  function fromHtml(html) {
    const tpl = doc().createElement('template');
    tpl.innerHTML = String(html || '').trim();
    return tpl.content;
  }

  function cleanText(v, max = 120) {
    return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  }

  function safeUrl(url) {
    try {
      const u = new URL(String(url || ''));
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
    } catch {
      return '';
    }
  }

  function withTimeout(promise, ms, label) {
    let timer;
    return Promise.race([
      Promise.resolve(promise).finally(() => clearTimeout(timer)),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} took too long`)), ms);
      }),
    ]);
  }

  const ADDON_URL_RE = /^polykit-addon:\/\/[a-z][a-z0-9-]{1,39}\//;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (!ADDON_URL_RE.test(String(src))) return reject(new Error(`not an addon file: ${src}`));
      const s = doc().createElement('script');
      s.src = src;
      s.async = false;
      const timer = setTimeout(() => reject(new Error(`could not load ${src}`)), SCRIPT_TIMEOUT_MS);
      s.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      s.onerror = () => {
        clearTimeout(timer);
        reject(new Error(`could not load ${src}`));
      };
      doc().body.appendChild(s);
    });
  }

  function loadStyle(href, addonId = '1') {
    if (!ADDON_URL_RE.test(String(href))) return;
    const link = doc().createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.addonStyle = String(addonId || '1');
    doc().head.appendChild(link);
  }

  // ------------------------------------------------------------------ brand

  function applyBrand() {
    if (brand.name && el('brand-name')) el('brand-name').textContent = brand.name;
    if (brand.sub && el('brand-sub')) el('brand-sub').textContent = brand.sub;
    if (brand.footer && el('poly-footer-note')) el('poly-footer-note').textContent = brand.footer;
    if (brand.title) doc().title = brand.title;
  }

  // ------------------------------------------------------------------ status chips (sidebar)

  let refreshingStatus = false;
  function refreshStatus() {
    if (refreshingStatus) return;
    refreshingStatus = true;
    try {
      for (const chip of statusChips) {
        let online = false;
        try {
          online = Boolean(chip.isOnline());
        } catch {
          online = false;
        }
        chip.dot.classList.toggle('online', online);
        const label = typeof chip.label === 'function' ? chip.label(online) : chip.label;
        chip.text.textContent = cleanText(label, 40);
        // The dot alone carries the state on screen, so say it for screen readers.
        chip.dot.parentNode?.setAttribute('aria-label', `${chip.text.textContent}: ${online ? 'connected' : 'not connected'}`);
      }
      const api = appCtx?.api;
      if (typeof api?.updatePortalStatusUI === 'function') {
        api.updatePortalStatusUI({ skipStatusChips: true });
      }
      if (typeof api?.renderSettingsAccounts === 'function' && el('set-accounts-providers')) {
        api.renderSettingsAccounts();
      }
    } finally {
      refreshingStatus = false;
    }
  }

  // ------------------------------------------------------------------ the per-addon API

  const SETTINGS_SECTIONS = pkRoot.PolyKitProjectMeta?.SETTINGS_SECTIONS || [];
  /** The named part of Settings (SETTINGS_PLACES) `before` or `after` points at: { target, side }. An unknown name gives null. */
  function besideInSettings({ before, after }, addonId) {
    if (before === undefined && after === undefined) return null;
    const side = before === undefined ? 'after' : 'before';
    const name = String((side === 'before' ? before : after) || '');
    const target = [...(el('view-settings')?.querySelectorAll('[data-place]') || [])].find((node) => node.dataset.place === name && !node.closest('[data-addon]'));
    if (!target) console.warn(`[addon ${addonId}] Settings has nothing called "${name}", so this goes to the end of its section.`);
    return target ? { target, side } : null;
  }
  /** The section a card or row belongs to when its spot is not known: the one named, or the first word of the spot. */
  function sectionOf({ section, before, after }) {
    const word = String(before || after || '').split('.')[0];
    return section ?? (SETTINGS_SECTIONS.includes(word) ? word : 'addons');
  }

  const ownPageId = (addonId) => `set-sec-addon-${addonId}`;
  function settingsPage(addonId, title) {
    const page = doc().createElement('section');
    page.className = 'pk-set-section';
    page.id = ownPageId(addonId);
    page.dataset.addon = addonId;
    page.dataset.title = cleanText(title, 40);
    return page;
  }
  /** One plain line where an addon's settings are, saying what went wrong with them. No text takes it away. */
  function settingsFailed(addonId, text) {
    const part = (kind) => doc()?.querySelector?.(`#view-settings ${kind}[data-addon="${addonId}"]`);
    const host = el(ownPageId(addonId)) || part('.card') || part('.settings-row')?.firstElementChild;
    host?.querySelector('.pk-set-failed')?.remove();
    if (!host || !text) return;
    const line = doc().createElement('p');
    line.className = 'pk-set-failed';
    line.setAttribute('role', 'status');
    line.textContent = text;
    if (host.firstElementChild) host.firstElementChild.after(line);
    else host.appendChild(line);
  }
  /** The element of a section of Settings by its name; 'own' is the page the addon added with addPage. */
  function settingsSection(section, addonId) {
    const name = String(section || '');
    if (name === 'own') {
      const page = el(ownPageId(addonId));
      if (!page) throw new Error('section "own" is the page from api.settings.addPage: add that first');
      return page;
    }
    if (!SETTINGS_SECTIONS.includes(name)) throw new Error(`Settings has no section "${name}". Use one of: ${SETTINGS_SECTIONS.join(', ')}`);
    const host = el(`set-sec-${name}`);
    if (!host) throw new Error(`The ${name} section of Settings is not on the page`);
    return host;
  }

  function createApi(addon) {
    const { id } = addon;
    const cleanups = addon.cleanups || (addon.cleanups = []);
    let sceneCount = 0; // api.kip.sceneSvg: each drawing gets its own SVG ids
    const polykit = pkRoot.polykit;
    const appApi = appCtx.api;
    const VIEWS = appCtx.views;
    const ownIds = (raw, kind) => {
      const v = String(raw || '');
      if (!/^[a-z][a-z0-9-]{0,39}$/.test(v)) throw new Error(`${kind} id must be lower-case letters, digits and dashes`);
      return v;
    };

    /** What a call that added to a slot returns: takes it off again. */
    const remover = (entry, after) => () => {
      pkRoot.PolyKitAddonSlots.remove(entry);
      after?.();
    };
    const drop = (list, entry) => {
      const at = list.indexOf(entry);
      if (at >= 0) list.splice(at, 1);
    };

    const api = {
      id,
      name: addon.name,
      version: addon.version,
      toast: (msg) => appApi.toast(String(msg ?? '')),
      ui: {
        /** Opens PolyKit's confirmation sheet ({ title, text, confirmLabel?, cancelLabel?, danger? }) -> Promise<boolean>. */
        async confirm({ title = 'Are you sure?', text = '', confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false } = {}) {
          const sheet = pkRoot.PolyKitSheet;
          if (!sheet?.confirm) return false;
          return Boolean(await sheet.confirm({
            title: cleanText(title, 120) || 'Are you sure?',
            text: cleanText(text, 400),
            confirmLabel: cleanText(confirmLabel, 40) || 'Confirm',
            cancelLabel: cleanText(cancelLabel, 40) || 'Cancel',
            danger: Boolean(danger),
          }));
        },
        /** Opens a Warm Studio modal sheet ({ title, text?, html?, buttons?, wide? }) -> Promise<unknown>. */
        async sheet({ title = '', text = '', html = '', buttons = null, wide = false } = {}) {
          const sheet = pkRoot.PolyKitSheet;
          if (!sheet?.open) return null;
          const body = html ? fromHtml(html) : undefined;
          return sheet.open({
            title: cleanText(title, 120),
            text: text ? cleanText(text, 500) : '',
            body,
            wide: Boolean(wide),
            buttons: Array.isArray(buttons) && buttons.length ? buttons : [{ label: 'Close', value: null, primary: true }],
          });
        },
        /**
         * Opens a small panel under something: { anchor (an element, or a box { left, top, right, bottom } like a selection
         * action's `at`), label, html, onClose? }. Returns { root, close() }, or null when a second call for the same
         * element closed it. Escape and a press outside close it.
         */
        popover({ anchor, label, html = '', onClose } = {}) {
          const isBox = anchor && [anchor.left, anchor.top, anchor.right, anchor.bottom].every(Number.isFinite);
          if (!isBox && typeof anchor?.getBoundingClientRect !== 'function') throw new Error('ui.popover needs an anchor: an element, or { left, top, right, bottom }');
          const name = cleanText(label, 80);
          if (!name) throw new Error('ui.popover needs a label (what the panel is, for screen readers)');
          const opened = pkRoot.PolyKitPopover.open({
            anchor,
            label: name,
            className: 'pk-addon-popover',
            build: (panel) => panel.append(fromHtml(html)),
            onClose: () => {
              if (typeof onClose !== 'function') return;
              try { onClose(); } catch (err) { console.warn(`[addons] ${id}: popover onClose failed`, err); }
            },
          });
          if (!opened) return null;
          cleanups.push(() => opened.close(false));
          return Object.freeze({ root: opened.panel, close: () => opened.close(true) });
        },
        /** Guarded confirmation for irreversible actions (e.g. assignment submission). Requires explicit user click. */
        async confirmSubmission({ title = 'Confirm submission', summary = '', warning = 'This cannot be undone.', confirmLabel = 'Submit' } = {}) {
          const sheet = pkRoot.PolyKitSheet;
          if (!sheet?.open) return false;
          const wrap = doc().createElement('div');
          const p = doc().createElement('p');
          p.textContent = cleanText(warning, 300);
          const checkLabel = doc().createElement('label');
          checkLabel.className = 'row-flex';
          const box = doc().createElement('input');
          box.type = 'checkbox';
          checkLabel.append(box, doc().createTextNode(' I reviewed this and want to proceed'));
          wrap.append(p, checkLabel);
          const res = await sheet.open({
            title: cleanText(title, 120),
            text: cleanText(summary, 500),
            body: wrap,
            buttons: [
              { label: 'Cancel', value: false },
              { label: cleanText(confirmLabel, 40) || 'Submit', primary: true, danger: true, value: () => (box.checked ? true : undefined) },
            ],
          });
          return res === true;
        },
        /** Sanitized in-app reader sheet for HTML pages / chapters. */
        async openDocumentViewer({ title = 'Document', subtitle = '', html = '' } = {}) {
          const sheet = pkRoot.PolyKitSheet;
          if (!sheet?.open) return null;
          const wrap = doc().createElement('div');
          if (subtitle) {
            const sub = doc().createElement('div');
            sub.className = 'pk-muted-text';
            sub.textContent = cleanText(subtitle, 160);
            wrap.appendChild(sub);
          }
          const article = doc().createElement('div');
          article.className = 'pk-addon-doc-body';
          article.appendChild(fromHtml(html));
          wrap.appendChild(article);
          return sheet.open({
            title: cleanText(title, 120),
            body: wrap,
            wide: true,
            buttons: [{ label: 'Close', value: null, primary: true }],
          });
        },
        /** Shared resizable, collapsible split-view sidebar helper (reused by Study Hub & LMS addons). */
        wireSplitSidebar: (opts) => pkRoot.PolyKitSplitSidebar?.wire?.(opts) || null,
      },

      /** Your own small JSON storage in PolyKit's windows (shared/addonStorage.js). Removing the addon wipes it. */
      storage: pkRoot.PolyKitAddonStorage ? pkRoot.PolyKitAddonStorage.create(id, pkRoot.localStorage, { onListen: () => pkRoot.polykit?.addons?.takesStorage?.(id) }) : null,

      /** Calls a handler your main module registered with api.ipc.handle(name, fn). */
      invoke: (name, ...args) => polykit.addons.invoke(id, name, args),
      /** Listens for api.emit(name, payload) from your main module. Returns an unsubscribe function. */
      on(name, fn) {
        if (typeof fn !== 'function') return () => {};
        const off = polykit.addons?.onEvent?.((evt) => {
          if ((evt?.id ?? evt?.addonId) === id && evt?.name === name) fn(evt.payload);
        }) || (() => {});
        cleanups.push(off);
        return off;
      },

      views: {
        /**
         * Adds a page with a sidebar button. def: { id, title, navLabel?, icon? (svg markup), html,
         * badgeId?, spotlight?: [{ label }], onShow?, onHide?, lazyLoad? }
         */
        add(def) {
          const wanted = ownIds(def?.id, 'View');
          // Another addon's page, or one PolyKit got since, may have this id. Both pages stay.
          const viewId = VIEWS.has(wanted) && VIEWS.get(wanted).addon !== id ? `${id}-${wanted}` : wanted;
          if (VIEWS.has(viewId)) throw new Error(`A view called "${viewId}" already exists`);
          if (viewId !== wanted) pkRoot.PolyKitAddonSlots.nameView(id, wanted, viewId);
          const title = cleanText(def.title, 60) || viewId;
          const section = doc().createElement('section');
          section.id = `view-${viewId}`;
          const isFull = def.layout === 'full' || def.standalone === true;
          section.className = isFull ? 'view is-full hidden' : 'view hidden';
          section.dataset.addon = id;
          section.appendChild(fromHtml(def.html));
          el('addon-views-slot')?.appendChild(section);

          const btn = doc().createElement('button');
          btn.className = 'nav-btn';
          btn.dataset.nav = viewId;
          btn.dataset.view = viewId;
          btn.dataset.addon = id;
          btn.title = title;
          btn.innerHTML = `<span class="nav-btn-left"><span class="nav-icon"></span><span class="nav-label"></span></span>`;
          btn.querySelector('.nav-icon').appendChild(fromHtml(def.icon || '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/></svg>'));
          btn.querySelector('.nav-label').textContent = cleanText(def.navLabel || title, 40);
          if (def.badgeId) {
            const badge = doc().createElement('span');
            badge.className = 'nav-badge hidden';
            badge.id = String(def.badgeId);
            badge.textContent = '0';
            btn.appendChild(badge);
          }
          btn.addEventListener('click', () => appApi.switchView(viewId));
          btn.dataset.navTitle = title;
          // The page joins the sidebar's pages: people can move or remove it in Customize on Today, and its
          // tooltip shows the keys that open it, by its number in the sidebar or a shortcut of its own.
          el('sidebar-pages')?.appendChild(btn);
          pkRoot.PolyKitSidebarPages?.get?.(doc())?.refreshTitles();

          VIEWS.registerView({
            id: viewId,
            addon: id,
            title,
            workspaceTab: Boolean(def.workspaceTab),
            standalone: def.layout === 'full' || def.standalone === true,
            role: typeof def.role === 'string' ? cleanText(def.role, 40) : '',
            spotlight: Array.isArray(def.spotlight)
              ? def.spotlight.map((s) => ({ label: cleanText(s.label, 60), run: typeof s.run === 'function' ? s.run : null }))
              : [{ label: title }],
            // The page's own hooks run without PolyKit's app object, which is not part of the API.
            ...Object.fromEntries(['onShow', 'onHide', 'lazyLoad'].filter((hook) => typeof def[hook] === 'function').map((hook) => [hook, () => def[hook]()])),
          });
          cleanups.push(() => {
            section.remove();
            btn.remove();
            VIEWS.unregisterView?.(viewId);
          });
          return section;
        },
        show: (viewId) => appApi.switchView(pkRoot.PolyKitAddonSlots.viewFor(id, viewId)),
      },

      /**
       * Shortcuts listed in addon.json (`shortcuts`). They show in Settings → Shortcuts and Help, can be rebound,
       * and never share keys with another action. on(name, fn) runs fn when the keys are pressed.
       */
      shortcuts: {
        on(name, fn) {
          const actionId = `addon.${id}.${ownIds(name, 'Shortcut')}`;
          if (!pkRoot.PolyKitShortcuts?.getAction?.(actionId)) throw new Error(`"${name}" is not in this addon's manifest shortcuts`);
          if (typeof fn !== 'function') throw new Error('shortcuts.on needs a function');
          shortcutHandlers.set(actionId, fn);
          const off = () => shortcutHandlers.delete(actionId);
          cleanups.push(off);
          return off;
        },
        /** The keys as stored ('Mod+Shift+K'), or '' when the shortcut has none. */
        keys: (name) => pkRoot.PolyKitShortcutState?.binding(`addon.${id}.${name}`) || '',
        /** The keys as the person reads them ('Ctrl+Shift+K' or '⇧⌘K'), or 'Not set'. */
        label: (name) => pkRoot.PolyKitShortcutState?.label(`addon.${id}.${name}`) || 'Not set',
        onChange: (fn) => pkRoot.PolyKitShortcutState?.onChange?.(() => fn()) || (() => {}),
      },

      /** Calendar: layers with their own on/off pill next to Tasks, Class Timetable and the others. */
      calendar: {
        /**
         * def: { id, label, color (CSS colour), items(start: Date, end: Date) → [{ title, start: Date|ISO|'YYYY-MM-DD',
         * end?, allDay?, sub?, location?, url? (https), view? }] }. items() runs each time Calendar draws.
         */
        addLayer(def = {}) {
          if (typeof def.items !== 'function') throw new Error('calendar.addLayer needs items(start, end)');
          const color = /^(#[0-9a-f]{3,8}|var\(--[a-z0-9-]+\)|(rgb|hsl)a?\([0-9.,%\s]+\))$/i.test(String(def.color || '')) ? def.color : 'var(--accent)';
          const layer = pkRoot.PolyKitAddonSlots.addCalendarLayer({
            key: `addon:${id}:${ownIds(def.id, 'Layer')}`,
            addonId: id,
            label: cleanText(def.label, 40) || def.id,
            color,
            items: def.items,
          });
          return remover(layer, () => appApi.renderCalendarView?.());
        },
        /** Draws Calendar again, for example after your data changed. */
        refresh: () => appApi.renderCalendarView?.(),
      },

      /** Tasks: entries in each task's menu, and the panel that shows a task. */
      tasks: {
        /** def: { id, label, title?, when?(task) → boolean, run(task) }. run gets a copy of the task. */
        addAction(def = {}) {
          if (typeof def.run !== 'function') throw new Error('tasks.addAction needs run(task)');
          const action = pkRoot.PolyKitAddonSlots.addTaskAction({
            key: `${id}:${ownIds(def.id, 'Action')}`,
            addonId: id,
            label: cleanText(def.label, 30) || def.id,
            title: cleanText(def.title || '', 120),
            when: def.when,
            run: def.run,
          });
          appCtx.features?.tasks?.renderTasksView?.();
          return remover(action, () => appCtx.features?.tasks?.renderTasksView?.());
        },
        /**
         * Shows a task in the panel beside the page: a task id, or { kind: 'assignments' | 'assessments', id, provider? } for
         * coursework of this addon (`provider` when it registered several). → whether there was one to show.
         */
        open(ref) {
          const { openTask, openWork } = appCtx.features?.tasks || {};
          if (!openTask) return false;
          if (typeof ref === 'string') return Boolean(openTask(ref));
          if (!['assignments', 'assessments'].includes(ref?.kind) || ref.id === undefined) throw new Error('tasks.open needs a task id or { kind, id }');
          const provider = ref.provider || pkRoot.PolyKitAddonSlots.courseworkProviders().find((p) => p.addonId === id)?.id;
          return openWork({ provider, kind: ref.kind, id: ref.id });
        },
        /** All tasks, as copies. */
        list: () => (appApi.state.todos || []).map((t) => ({ ...t })),
      },

      /** Adds markup (sheets, drawers, menus) at the end of the page. Returns the inserted nodes' parent. */
      overlays: {
        add(html) {
          const wrap = doc().createElement('div');
          wrap.dataset.addon = id;
          wrap.appendChild(fromHtml(html));
          el('addon-overlays-slot')?.appendChild(wrap);
          return wrap;
        },
      },

      /**
       * The stage: one layer over the whole window (core/stage.js), for a game, a focus mode or a slideshow.
       * open({ label, html, className?, fullScreen?, onClose?(reason), onDismiss?(reason) -> false keeps it open,
       * onFullScreenChange?(on) }) returns { element, close(), setFullScreen(on), isFullScreen(), isOpen() }.
       */
      stage: {
        open(def = {}) {
          const Stage = pkRoot.PolyKitStage;
          if (!Stage) throw new Error('This PolyKit has no stage');
          const label = cleanText(def.label, 80);
          if (!label) throw new Error('stage.open needs a label (what the stage is, for screen readers)');
          const content = doc().createElement('div');
          content.className = 'pk-stage-content';
          content.dataset.addon = id;
          content.appendChild(fromHtml(def.html || ''));
          const className = String(def.className || '').split(/\s+/).filter((c) => /^[a-z][a-z0-9_-]{0,60}$/i.test(c)).join(' ');
          const handle = Stage.open({
            owner: id,
            label,
            content,
            className,
            fullScreen: Boolean(def.fullScreen),
            onClose: (reason) => {
              pkRoot.polykit?.addons?.inUse?.(id, false);
              def.onClose?.(reason);
            },
            onDismiss: def.onDismiss,
            onFullScreenChange: def.onFullScreenChange,
          });
          if (handle) {
            pkRoot.polykit?.addons?.inUse?.(id, true);
            cleanups.push(() => handle.close());
          }
          return handle;
        },
        /** True while any stage is open. */
        isOpen: () => Boolean(pkRoot.PolyKitStage?.isOpen()),
      },

      /** The Pomodoro timer: read it, hear its changes, and add things to do in a break. */
      pomodoro: {
        /** A copy of the timer: { phase, running, paused, remainingSec, totalSec, cycle, completedToday, label, focusCompleted }. */
        state: () => pkRoot.PolyKitAddonSlots.pomodoroState(appCtx.state.pomodoro || {}),
        /**
         * fn(state, previous) runs when the timer starts, pauses, stops or changes phase (not every second).
         * Returns a function that stops listening.
         */
        onChange(fn) {
          if (typeof fn !== 'function') throw new Error('pomodoro.onChange needs a function');
          let prev = api.pomodoro.state();
          const key = (st) => [st.phase, st.running, st.paused, st.cycle, st.focusCompleted].join('|');
          const listener = () => {
            const next = api.pomodoro.state();
            if (key(next) === key(prev)) return;
            const before = prev;
            prev = next;
            try {
              fn(next, before);
            } catch (err) {
              console.error(`[addons] ${id} pomodoro.onChange:`, err);
            }
          };
          doc().addEventListener('polykit:pomodoro', listener);
          const off = () => doc().removeEventListener('polykit:pomodoro', listener);
          cleanups.push(off);
          return off;
        },
        /**
         * An action in the Pomodoro sheet and on Today's Pomodoro card: def { id, label, title?, icon? (svg markup),
         * when?(state) -> boolean, run() }. Without when it shows in every break; when gets the same copy as state().
         */
        addAction(def = {}) {
          if (typeof def.run !== 'function') throw new Error('pomodoro.addAction needs run()');
          const label = cleanText(def.label, 30);
          if (!label) throw new Error('pomodoro.addAction needs a label');
          if (def.when !== undefined && typeof def.when !== 'function') throw new Error('pomodoro.addAction: when must be a function');
          if (def.icon !== undefined && !pkRoot.PolyKitTopbarButtons?.iconNode(def.icon)) throw new Error('pomodoro.addAction: icon must be svg markup (up to 4000 characters)');
          const entry = pkRoot.PolyKitAddonSlots.addPomodoroAction({
            key: `${id}:${ownIds(def.id, 'Pomodoro action')}`,
            addonId: id,
            label,
            title: cleanText(def.title || '', 120),
            icon: def.icon || '',
            when: def.when,
            run: def.run,
          });
          pkRoot.PolyKitPomodoroActions?.render?.();
          return entry.key;
        },
      },

      /** The top bar: your own buttons beside Search, Pomodoro and Sync. */
      topbar: {
        /**
         * Adds a button to the top bar: def { id, label, text?, title?, description?, icon? (svg markup), tone?:
         * 'neutral' | 'accent' | 'green', badge?: 'busy' | 'attention', after?: 'search' | 'pomodoro' | 'sync' (default 'sync'), hidden?,
         * shortcut? (the name of one of your addon.json shortcuts), onClick() }. It looks and hovers like the built-in
         * buttons. Returns { id, setHidden(on), isHidden(), update(next), remove() }; you decide when it shows.
         */
        addButton(def = {}) {
          const Bar = pkRoot.PolyKitTopbarButtons;
          if (!Bar) throw new Error('This PolyKit has no top bar buttons');
          if (typeof def.onClick !== 'function') throw new Error('topbar.addButton needs onClick()');
          const label = cleanText(def.label, 40);
          if (!label) throw new Error('topbar.addButton needs a label (what the button does, for its hover card and screen readers)');
          const buttonId = ownIds(def.id, 'Topbar button');
          if (def.after !== undefined && !Object.prototype.hasOwnProperty.call(Bar.ANCHORS, def.after)) {
            throw new Error(`topbar.addButton: after must be one of ${Object.keys(Bar.ANCHORS).join(', ')}`);
          }
          if (def.tone !== undefined && !Bar.TONES.includes(def.tone)) throw new Error(`topbar.addButton: tone must be one of ${Bar.TONES.join(', ')}`);
          if (def.badge && !Bar.BADGES.includes(def.badge)) throw new Error(`topbar.addButton: badge must be one of ${Bar.BADGES.join(', ')}`);
          if (def.icon !== undefined && !Bar.iconNode(def.icon)) throw new Error('topbar.addButton: icon must be svg markup (up to 4000 characters)');
          const shortcutName = typeof def.shortcut === 'string' ? def.shortcut : '';
          const shortcutId = shortcutName ? `addon.${id}.${shortcutName}` : '';
          if (shortcutId && !pkRoot.PolyKitShortcuts?.getAction?.(shortcutId)) {
            throw new Error(`topbar.addButton: "${shortcutName}" is not one of this addon's shortcuts in addon.json`);
          }
          const handle = Bar.add({
            key: `${id}:${buttonId}`,
            addonId: id,
            label,
            text: def.text,
            title: cleanText(def.title || '', 60),
            description: def.description,
            icon: def.icon,
            tone: def.tone,
            badge: def.badge,
            after: def.after,
            hidden: Boolean(def.hidden),
            shortcutId,
            onClick: def.onClick,
          });
          cleanups.push(() => handle.remove());
          return Object.freeze({
            id: buttonId,
            element: handle.element,
            setHidden: (on) => handle.setHidden(on),
            isHidden: () => handle.isHidden(),
            update: (next) => handle.update(next),
            remove: () => handle.remove(),
          });
        },
      },

      widgets: {
        /**
         * Adds a Today card. spec is a Today widget spec (id, title, order, defaultSize, minSize, root or
         * create, mount, update, …, `category` for its widget shelf section: 'overview', 'schedule', 'coursework',
         * 'focus' or 'tools', and `preview`: up to 12 [x, y, w, h, accent] boxes on a 96 x 52 canvas for its
         * shelf picture) plus optional `html` (the card's markup) and `autoAdd` (place the card
         * on Today the first time the addon runs: true for the first free spot, or { x, y, shareWith } for a spot,
         * taking the top of the `shareWith` card's space).
         */
        register(spec, { autoAdd = false, formerIds = [] } = {}) {
          const def = { ...spec };
          // Two addons may call their card the same: both cards stay, and the later one goes by "<addon id>-<id>".
          const full = `${id}-${def.id}`;
          const holder = appApi.TODAY_WIDGETS.get?.(def.id);
          if (holder && holder.addon !== id) def.id = full;
          // Ids this card used before: Today moves a saved card with one of them over to the new id.
          const former = (Array.isArray(formerIds) ? formerIds : [])
            .filter((f) => typeof f === 'string' && /^[a-z][a-z0-9-]*$/.test(f) && f !== def.id)
            .slice(0, 5);
          def.formerIds = [...former, def.id === full ? String(spec?.id) : full];
          if (def.html && !def.root && !def.create) {
            const holder = doc().createElement('div');
            holder.appendChild(fromHtml(def.html));
            const root = holder.firstElementChild;
            if (root) root.dataset.addon = id;
            (el('pk-bento-parking') || doc().body).appendChild(root);
            def.root = () => root;
          } else if (!def.multiple && !def.root && typeof def.create === 'function') {
            const root = def.create(doc());
            if (root) root.dataset.addon = id;
            if (root) (el('pk-bento-parking') || doc().body).appendChild(root);
            def.root = () => root;
          }
          delete def.html;
          if (autoAdd) {
            const at = autoAdd && typeof autoAdd === 'object' ? autoAdd : null;
            def.autoAdd = at && Number.isFinite(at.x) && Number.isFinite(at.y)
              ? { x: at.x, y: at.y, ...(typeof at.shareWith === 'string' ? { shareWith: at.shareWith } : {}) }
              : true;
          }
          def.addon = id;
          // An addon's card gets its own things, not PolyKit's app object, and a copy of the dashboard data.
          const views = new WeakMap();
          const view = (w) => {
            if (!views.has(w)) views.set(w, { id: w.id, instanceId: w.instanceId, config: w.config, root: w.root, signal: w.signal, timers: w.timers });
            return views.get(w);
          };
          const { mount, update, unmount, onShow, onHide } = def;
          if (mount) def.mount = (root, w) => mount.call(def, root, view(w));
          if (update) def.update = (data, w) => update.call(def, data ? structuredClone(data) : data, view(w));
          if (unmount) def.unmount = (w) => unmount.call(def, view(w));
          if (onShow) def.onShow = (w) => onShow.call(def, view(w));
          if (onHide) def.onHide = (w) => onHide.call(def, view(w));
          const out = appApi.TODAY_WIDGETS.registerWidget(def);
          if (!def.multiple) appApi.TODAY_WIDGETS.mount(def.id);
          cleanups.push(() => appApi.TODAY_WIDGETS?.unregisterWidget?.(def.id));
          return out;
        },
        /**
         * Adds a card to Today's Stat Cards row, after PolyKit's own. def: { id, label, value({ schedule, stats }) → text }.
         * value runs each time Today draws; nothing (or '') shows a dash.
         */
        addStat(def = {}) {
          if (typeof def.value !== 'function') throw new Error('widgets.addStat needs value(ctx)');
          const label = cleanText(def.label, 40);
          if (!label) throw new Error('widgets.addStat needs a label');
          return remover(pkRoot.PolyKitAddonSlots.addStatCard({
            key: `${id}-${ownIds(def.id, 'Stat card')}`,
            addonId: id,
            label,
            value: def.value,
          }), () => api.render());
        },
        /**
         * Adds a button to Up Next while it shows your next class. def: { id, label, title?, view? | run(nextClass) }.
         * view opens that page; run gets a copy of the class Up Next shows.
         */
        addUpNextAction(def = {}) {
          const view = typeof def.view === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(def.view) ? def.view : null;
          if (!view && typeof def.run !== 'function') throw new Error('widgets.addUpNextAction needs view or run(nextClass)');
          return remover(pkRoot.PolyKitAddonSlots.addUpNextAction({
            key: `${id}:${ownIds(def.id, 'Up Next button')}`,
            addonId: id,
            label: cleanText(def.label, 30) || def.id,
            title: cleanText(def.title || '', 120),
            view: view && pkRoot.PolyKitAddonSlots.viewFor(id, view),
            run: view ? null : def.run,
          }), () => api.render());
        },
        /**
         * Registers a read-only AI widget data scope named "<addon id>:<name>".
         * def: { name, label?, description?, personal?: true, sensitive?: false, read() -> Json }.
         */
        registerScope(def = {}) {
          if (typeof def.read !== 'function') throw new Error('widgets.registerScope needs read()');
          const scopeName = `${id}:${ownIds(def.name, 'Widget scope')}`;
          pkRoot.PolyKitAddonSlots.addWidgetScope({
            name: scopeName,
            addonId: id,
            label: cleanText(def.label || def.name, 40) || def.name,
            description: cleanText(def.description || '', 200),
            personal: def.personal !== false,
            sensitive: Boolean(def.sensitive),
            read: def.read,
          });
          return scopeName;
        },
      },

      help: {
        /**
         * Adds Help pages (format: src/shared/helpDocs.js). Pages go under Addons unless they name a group
         * ('start', 'everyday', 'study', 'moodle', 'power', 'help' ...) or sit next to a page: `after: 'tasks'`
         * or `before: 'calendar'` puts the page right there, in that page's group.
         */
        addPages(pages) {
          pkRoot.PolyKitHelpDocs.addPages((pages || []).map((p) => ({ group: 'addons', ...p, addon: id })));
          appCtx.features?.help?.refresh?.();
        },
        /** Adds sections to an existing page (yours or PolyKit's). opts.after: the section to follow. */
        addSections(pageId, sections, opts = {}) {
          pkRoot.PolyKitHelpDocs.addSections(pageId, (sections || []).map((sec) => ({ ...sec, addon: id })), opts);
          appCtx.features?.help?.refresh?.();
        },
        /**
         * Adds a "Show me" target for ['showme', '<addonId>:<name>', label] blocks: the view to open and the control
         * to point at. Returns the full id to use in blocks.
         */
        addShowMe(name, { view = null, section = null, selector, label } = {}) {
          const full = `${id}:${name}`;
          pkRoot.PolyKitHelpShowMe.add(full, { view: view && pkRoot.PolyKitAddonSlots.viewFor(id, view), section, selector, label });
          return full;
        },
        /** Registers an animated Help showcase demo for ['showcase', '<addonId>:<name>'] blocks. Returns its full id. */
        registerShowcase(name, factory) {
          if (typeof factory !== 'function') throw new Error('help.registerShowcase needs a factory function');
          const full = `${id}:${ownIds(name, 'Showcase')}`;
          pkRoot.PolyKitHelpShowcase?.define?.(full, factory);
          return full;
        },
        /** Opens the Help view directly to a docs page (and optional section id). */
        open(pageId, sectionId = null) {
          const target = String(pageId || '').trim();
          if (!target) throw new Error('help.open needs a pageId');
          const opts = sectionId ? { section: String(sectionId) } : {};
          appCtx.features?.help?.open?.(target, opts);
          appCtx.api?.switchView?.('help');
        },
      },

      updates: {
        /** The update checker's current state: { status, current, latest, progress, error, checkedAt, installable, mode }. */
        status: () => polykit.updates?.status?.() ?? Promise.resolve(null),
        /** Looks for a new PolyKit version now, as the Check for Updates button does. Resolves with the new state. */
        check: () => polykit.updates?.check?.() ?? Promise.resolve(null),
        /** Calls fn(state) whenever the update state changes. Returns an unsubscribe function. */
        onStatus(fn) {
          if (typeof fn !== 'function' || !polykit.updates?.onStatus) return () => {};
          return polykit.updates.onStatus((s) => {
            try { fn(s); } catch (err) { console.warn(`[addon ${id}] updates.onStatus`, err); }
          });
        },
      },

      settings: {
        /**
         * Adds a row to one of PolyKit's own Settings sections, laid out like the rows around it: a title and
         * description on the left, your controls (html) on the right. section: 'accounts', 'calendar', 'appearance',
         * 'general', 'notifications', 'study', 'data' or 'addons'. `before` or `after` puts it beside a named card or row
         * (SETTINGS_PLACES) instead of at the end. Returns the row element.
         */
        addRow({ section, title, description = '', html = '', before, after } = {}) {
          const host = settingsSection(sectionOf({ section, before, after }), id);
          const spot = besideInSettings({ before, after }, id);
          const row = doc().createElement('div');
          row.className = 'settings-row';
          row.dataset.addon = id;
          const text = doc().createElement('div');
          const head = doc().createElement('div');
          head.className = 'ix-85';
          head.textContent = cleanText(title || addon.name, 80);
          text.appendChild(head);
          if (description) {
            const desc = doc().createElement('div');
            desc.className = 'ix-4';
            desc.textContent = cleanText(description, 300);
            text.appendChild(desc);
          }
          const controls = doc().createElement('div');
          controls.className = 'wrap-flex';
          controls.appendChild(fromHtml(html));
          row.append(text, controls);
          if (spot?.target.closest('.settings-group')) return pkRoot.PolyKitPlaces.beside(row, spot.target, spot.side);
          const placed = spot ? `${spot.side} ${pkRoot.PolyKitPlaces.nameOf(spot.target)}` : 'end';
          let group = [...(spot ? spot.target.parentElement : host).querySelectorAll(`.settings-group[data-addon="${id}"]`)].find((g) => g.dataset.placed === placed);
          if (!group) {
            group = doc().createElement('div');
            group.className = 'settings-group';
            group.dataset.addon = id;
            if (spot) pkRoot.PolyKitPlaces.beside(group, spot.target, spot.side);
            else pkRoot.PolyKitPlaces.last(group, host);
          }
          group.appendChild(row);
          return row;
        },
        /**
         * Adds a card to Settings → Addons, or to another section with `section`. position: 'start' | 'end', or `before` or
         * `after` a named card or row: beside a row means beside the group it is in. Returns the card element.
         */
        addSection({ title, html, section, position = 'end', before, after } = {}) {
          const spot = besideInSettings({ before, after }, id);
          const inSection = sectionOf({ section, before, after });
          const card = doc().createElement('div');
          card.className = 'card ix-16';
          card.dataset.addon = id;
          const head = doc().createElement('div');
          head.className = 'section-heading ix-7';
          const span = doc().createElement('span');
          span.textContent = cleanText(title || addon.name, 80);
          head.appendChild(span);
          card.appendChild(head);
          card.appendChild(fromHtml(html));
          const host = inSection === 'addons' ? el('addon-settings-slot') : settingsSection(inSection, id);
          if (spot) pkRoot.PolyKitPlaces.beside(card, spot.target.closest('.settings-group') || spot.target, spot.side);
          else if (host) {
            // "start" is the top of the section, under its heading.
            if (position === 'start') pkRoot.PolyKitPlaces.first(card, host, host.querySelector(':scope > .pk-set-heading'));
            else pkRoot.PolyKitPlaces.last(card, host);
          }
          return card;
        },
        /**
         * Gives this addon an entry of its own in the list of Settings, and returns its page: fill it with `html`, or with
         * addRow and addSection and section: 'own'. For an addon with more to set than a card holds; one each. The pages
         * of addons stand together under PolyKit's sections, sorted by name. It is searched like them and goes with the addon.
         */
        addPage({ title, html = '' } = {}) {
          if (el(ownPageId(id))) throw new Error('This addon has its page in Settings already');
          const page = settingsPage(id, title || addon.name);
          page.appendChild(fromHtml(html));
          pkRoot.PolyKitSettingsLayout.addPage(page);
          cleanups.push(() => pkRoot.PolyKitSettingsLayout.removePage(page));
          return page;
        },
        /** Opens Settings at a card or row: switches to its section, opens collapsed blocks around it and scrolls. */
        reveal(element) {
          appApi.switchView('settings');
          pkRoot.PolyKitSettingsLayout?.reveal(element);
        },
        /** Runs fn whenever Settings is opened or refreshed. */
        onShow(fn) {
          if (typeof fn !== 'function') throw new Error('settings.onShow needs a function');
          pkRoot.PolyKitAddonSlots.addSettingsOnShow(id, fn, (err) => settingsFailed(id, err && `${addon.name} could not load these settings.`));
        },
      },

      themes: {
        /**
         * Adds a theme card to Settings → Appearance. def: { id, label, base: 'light'|'dark',
         * vars: { '--accent': '#…', '--bg-canvas': '#…', … }, swatch?: { background, text } }. Returns the theme id
         * ("<addon id>:<id>"). It reaches every PolyKit window, Kip included.
         */
        register(def = {}) {
          const themeId = `${id}:${ownIds(def.id, 'Theme')}`;
          if (!pkRoot.PolyKitThemes) throw new Error('Themes are not available');
          const registered = pkRoot.PolyKitThemes.register({ ...def, id: themeId, label: cleanText(def.label, 40) || def.id });
          cleanups.push(() => pkRoot.PolyKitThemes?.unregister?.(themeId));
          return registered;
        },
        use: (themeId) => pkRoot.PolyKitThemes?.use(themeId),
        current: () => pkRoot.PolyKitThemes?.current() || null,
      },

      addons: {
        /**
         * Offers several addons in one question of PolyKit's own, where the person ticks what they want.
         * list: [{ id, name?, repository }], repository as api.addons.installed() gives it in the main module.
         */
        async get(list, { reason = '' } = {}) {
          if (!Array.isArray(list) || !list.length || list.some((a) => !ID_RE.test(String(a?.id || '')))) throw new Error('addons.get needs [{ id, repository }]');
          const wanted = [...new Map(list.slice(0, 100).map((a) => [a.id, { id: a.id, name: cleanText(a.name, 60), repository: String(a.repository || '') }])).values()];
          return appCtx.features.addonStore.getMany(wanted, cleanText(reason, 160));
        },
      },

      /** Shows a note under this addon in Settings → Addons (for example, a setting someone should look at). */
      notice: (text) => addNotice(id, text),

      study: {
        /** The full id of one of this addon's question types: "<addon id>:<name>". */
        typeId: (name) => `${id}:${ownIds(name, 'Question type')}`,
        /**
         * Adds a question type to the Study Hub (see Help → Addons). def: { name, label, render(q, deps) -> true,
         * isAnswered?(card, answer), grade?(card, answer, selfGrade), editor?: { populate(card), render(host, deps),
         * collect(card) -> card | { error } }, answerBox? }. Cards of the type keep their own fields in `card.data`.
         * Returns the type id.
         */
        registerQuestionType(def = {}) {
          const type = `${id}:${ownIds(def.name, 'Question type')}`;
          const widgets = pkRoot.PolyKitStudyWidgets;
          if (!widgets?.registerFullQuestionType) throw new Error('The Study Hub is not available');
          if (widgets.QTYPE_LABELS?.[type]) throw new Error(`Question type "${type}" already exists`);
          if (typeof def.render !== 'function') throw new Error('registerQuestionType needs render(q, deps)');
          widgets.registerFullQuestionType({ ...def, type, label: cleanText(def.label, 60) || def.name });
          return type;
        },
        /**
         * The cards PolyKit's scheduler wants now, in its order, within the person's daily limits (shared/studyQueue.js).
         * opts: { deckIds?, types?, due? (false: every card), limit? }.
         */
        async queue(opts = {}) {
          const Queue = pkRoot.PolyKitStudyQueue;
          const res = await pkRoot.polykit.study.buildQueue(Queue.toStoreOptions(opts));
          if (!res?.success) throw new Error(res?.message || 'study.queue: the queue could not be read');
          return Queue.shape(res.queue, opts);
        },
        /**
         * Asks one card in host, with PolyKit's own question panel (core/questionPanel.js): the answer fields,
         * the marking, the rating bar and the saved review. Resolves to { element, result(), focus(), close() }.
         */
        async mountQuestion(host, { deckId, cardId, onAnswer, onRated } = {}) {
          if (!host?.ownerDocument || typeof host.appendChild !== 'function') throw new Error('study.mountQuestion needs the element to show the question in');
          if (typeof deckId !== 'string' || !deckId || typeof cardId !== 'string' || !cardId) throw new Error('study.mountQuestion needs { deckId, cardId }, as api.study.queue gives them');
          for (const [name, fn] of Object.entries({ onAnswer, onRated })) {
            if (fn !== undefined && typeof fn !== 'function') throw new Error(`study.mountQuestion: ${name} is a function`);
          }
          const study = pkRoot.polykit.study;
          const [deckRes, previewRes] = await Promise.all([study.getDeck(deckId), study.previewReview(deckId, cardId)]);
          const card = deckRes?.deck?.cards?.find((c) => c.id === cardId);
          if (!card) throw new Error(`study.mountQuestion: there is no card "${cardId}" in deck "${deckId}"`);
          if (!previewRes?.success) throw new Error(previewRes?.message || 'study.mountQuestion: the card could not be scheduled');
          const panel = pkRoot.PolyKitQuestionPanel.mount(host, {
            card,
            deckId,
            deckTitle: deckRes.deck.title,
            preview: previewRes.preview,
            save: (rating) => study.reviewCard(deckId, cardId, rating),
            onAnswer,
            onRated,
          });
          // A game asks hundreds: a closed panel is forgotten, not kept until the addon stops.
          const close = () => {
            drop(cleanups, close);
            panel.close();
          };
          cleanups.push(close);
          return Object.freeze({ ...panel, close });
        },
        /** Registers an assessment/question-bank importer entry in Study Hub. */
        addImportSource(def = {}) {
          if (typeof def.open !== 'function') throw new Error('study.addImportSource needs open(ctx)');
          const sid = ownIds(def.id, 'Import source');
          const entry = pkRoot.PolyKitAddonSlots.addStudyImportSource({
            key: `${id}:${sid}`,
            addonId: id,
            id: sid,
            label: cleanText(def.label || sid, 40) || sid,
            description: cleanText(def.description || '', 160),
            open: def.open,
          });
          return remover(entry);
        },
      },

      spotlight: {
        /** Opens Spotlight with `query` already typed, such as "in:PHY101 files: ". */
        open(query = '') {
          appCtx.api.openSpotlight(cleanText(query, 200));
        },
        /** fn(query, { scope }) → [{ label, sub?, badge?, searchText?, action }] */
        addProvider(fn) {
          const entry = { addon: id, fn };
          if (typeof fn === 'function') spotlightProviders.push(entry);
          return () => drop(spotlightProviders, entry);
        },
        /** Registers a named filter scope prefix (e.g. 'assign', 'quiz') for Spotlight search & filter menu. */
        addScope(def = {}) {
          const sid = ownIds(def.id, 'Spotlight scope');
          if (typeof def.search !== 'function') throw new Error('spotlight.addScope needs search(query, ctx)');
          const aliases = Array.isArray(def.aliases) ? def.aliases.map((a) => cleanText(a, 24).toLowerCase()).filter(Boolean).slice(0, 8) : [];
          return remover(pkRoot.PolyKitAddonSlots.addSpotlightScope({
            key: `${id}:${sid}`,
            addonId: id,
            id: sid,
            aliases,
            label: cleanText(def.label || sid, 40) || sid,
            description: cleanText(def.description || '', 140),
            search: def.search,
          }));
        },
        /** Supplies course codes/titles ({ code, title, id }) for natural-language Spotlight parsing. */
        addCourseProvider(fn) {
          if (typeof fn !== 'function') throw new Error('spotlight.addCourseProvider needs a function');
          return remover(pkRoot.PolyKitAddonSlots.addCourseProvider(id, fn));
        },
      },
      /** Unified surface action slots (sidebar create bar, ribbon, empty states, toolbars). */
      surfaces: {
        list: () => [...(pkRoot.PolyKitAddonSlots?.SURFACES || [])],
        addAction(def = {}) {
          const surface = String(def.surface || '');
          const aid = ownIds(def.id, 'Surface action');
          if (typeof def.run !== 'function') throw new Error('surfaces.addAction needs run()');
          if (def.icon !== undefined && !pkRoot.PolyKitTopbarButtons?.iconNode?.(def.icon)) {
            throw new Error('surfaces.addAction: icon must be svg markup (up to 4000 characters)');
          }
          const label = cleanText(def.label || aid, 40) || aid;
          const entry = pkRoot.PolyKitAddonSlots.addSurfaceAction({
            key: `${id}:${aid}`,
            addonId: id,
            surface,
            label,
            title: cleanText(def.title || label, 120),
            icon: def.icon || '',
            tone: ['neutral', 'primary', 'accent'].includes(def.tone) ? def.tone : 'neutral',
            order: Number.isFinite(Number(def.order)) ? Number(def.order) : 100,
            when: typeof def.when === 'function' ? def.when : null,
            run: def.run,
          });
          if (pkRoot.PolyKitAddonSlots.RETIRED_SURFACES.includes(surface)) addNotice(id, `PolyKit has no place called "${surface}" any more, so the button "${label}" shows nowhere.`);
          return remover(entry);
        },
      },
      /** Generic Coursework Hub tabs (shared across LMS and campus addons). */
      hub: {
        addTab(def = {}) {
          const tabId = `${id}-${ownIds(def.id, 'Hub tab')}`;
          const panel = doc().createElement('div');
          panel.appendChild(fromHtml(def.html || ''));
          const entry = pkRoot.PolyKitAddonSlots.addHubTab({
            id: tabId,
            addonId: id,
            label: cleanText(def.label || def.id, 30) || def.id,
            after: typeof def.after === 'string' ? def.after : '',
            panel,
            onShow: def.onShow,
            onHide: def.onHide,
          });
          cleanups.push(() => pkRoot.PolyKitAddonSlots.remove(entry));
          return panel;
        },
        show(tab) {
          const slots = pkRoot.PolyKitAddonSlots;
          // An addon names its tab as it added it ('files'); the hub knows it as '<addon id>-files'.
          const own = `${id}-${tab}`;
          const name = slots.hubTabs?.().some((t) => t.id === own) ? own : tab;
          const hub = slots.courseworkHubs?.(name)[0] || slots.getCapability?.('coursework-hub');
          return hub?.showTab ? hub.showTab(name) : undefined;
        },
      },
      /** Generic LMS/coursework data provider registry (multi-LMS, namespaced by providerId). */
      coursework: {
        registerProvider(def = {}) {
          const pid = ownIds(def.id || id, 'Coursework provider');
          if (typeof def.getData !== 'function') throw new Error('coursework.registerProvider needs getData(kind, ctx)');
          const schema = pkRoot.PolyKitCourseworkSchema;
          const allowed = schema?.CAPABILITIES || [];
          const capabilities = Array.isArray(def.capabilities)
            ? def.capabilities.filter((c) => !allowed.length || allowed.includes(c))
            : [];
          const off = pkRoot.PolyKitAddonSlots.addCourseworkProvider({
            id: pid,
            addonId: id,
            label: cleanText(def.label || pid, 60) || pid,
            capabilities,
            getData: def.getData,
            openItem: typeof def.openItem === 'function' ? def.openItem : null,
            account: typeof def.account === 'function' ? def.account : null,
            syncedAt: typeof def.syncedAt === 'function' ? def.syncedAt : null,
          });
          cleanups.push(off);
          return off;
        },
        providers: () => pkRoot.PolyKitAddonSlots.courseworkProviders().map(({ id: pid, addonId, label, capabilities }) => ({ id: pid, addonId, label, capabilities })),
        list: (kind, ctx) => pkRoot.PolyKitAddonSlots.courseworkData(String(kind || ''), ctx),
      },
      /** Accounts of any kind in Settings → Accounts. `courses` says whether it brings courses (addonSlots.courseAccounts). */
      accounts: {
        register(def = {}) {
          const aid = ownIds(def.id || id, 'Account');
          const entry = pkRoot.PolyKitAddonSlots.addAccountProvider({
            key: `${id}:${aid}`,
            addonId: id,
            id: aid,
            label: cleanText(def.label || addon.name, 60) || addon.name,
            description: cleanText(def.description || '', 200),
            courses: typeof def.courses === 'boolean' ? def.courses : undefined,
            isConnected: typeof def.isConnected === 'function' ? def.isConnected : () => false,
            statusLabel: typeof def.statusLabel === 'function' ? def.statusLabel : null,
            getUser: typeof def.getUser === 'function' ? def.getUser : null,
            openConnect: typeof def.openConnect === 'function' ? def.openConnect : null,
            signOut: typeof def.signOut === 'function' ? def.signOut : null,
          });
          return remover(entry);
        },
        list: () => pkRoot.PolyKitAddonSlots.accountProviders().map(({ key, addonId, id: aid, label, description, isConnected }) => {
          let connected = false;
          try { connected = Boolean(isConnected?.()); } catch { /* it cannot say: not signed in, as in Settings */ }
          return { key, addonId, id: aid, label, description, connected };
        }),
        /** Opens an account's own sign-in, as its button in Settings → Accounts does. False when there is none. */
        async open(key) {
          const provider = pkRoot.PolyKitAddonSlots.accountProviders().find((p) => p.key === key);
          if (!provider?.openConnect) return false;
          await provider.openConnect();
          appCtx.api.renderSettingsAccounts?.();
          return true;
        },
      },
      /** Generic renderer capability bus for clean addon-to-addon composition. */
      capabilities: {
        provide(name, impl) {
          const key = String(name || '').trim();
          if (!/^[a-z][a-zA-Z0-9._-]{1,63}$/.test(key)) throw new Error('capabilities.provide: invalid capability name');
          const off = pkRoot.PolyKitAddonSlots.provideCapability(id, key, impl);
          cleanups.push(off);
          return off;
        },
        get: (name) => pkRoot.PolyKitAddonSlots.getCapability(name),
        list: (name) => pkRoot.PolyKitAddonSlots.listCapabilities(name),
        when(name, fn) {
          if (typeof fn !== 'function') throw new Error('capabilities.when needs a function');
          const off = pkRoot.PolyKitAddonSlots.whenCapability(id, String(name || '').trim(), fn);
          cleanups.push(off);
          return off;
        },
      },

      brand: {
        /** { name?, sub?, footer?, title? } */
        set(next = {}) {
          const claim = (key) => {
            const prev = brandOwners.get(key);
            if (prev && prev !== id) addNotice(id, `Brand field "${key}" was already set by "${prev}"; keeping the first one.`);
            if (prev && prev !== id) return false;
            brandOwners.set(key, id);
            cleanups.push(() => {
              if (brandOwners.get(key) === id) {
                brandOwners.delete(key);
                brand[key] = '';
              }
            });
            return true;
          };
          for (const k of ['name', 'sub', 'footer', 'title']) {
            if (typeof next[k] === 'string' && claim(k)) brand[k] = cleanText(next[k], 80);
          }
          applyBrand();
        },
      },

      links: {
        /** Adds a web link under "Web Links" in the sidebar: { label, url, title? } (https or http only). */
        add({ label, url, title } = {}) {
          const href = safeUrl(url);
          if (!href) throw new Error('links.add needs an http(s) url');
          const controller = pkRoot.PolyKitSidebarLinks?.get?.(doc());
          if (controller) {
            const handle = controller.registerAddonLink({
              addonId: id,
              label: cleanText(label, 40),
              url: href,
              title: cleanText(title || label, 80),
            });
            cleanups.push(() => handle.remove());
            return handle;
          }
          const btn = doc().createElement('button');
          btn.className = 'nav-btn';
          btn.dataset.addon = id;
          btn.title = cleanText(title || label, 80);
          btn.innerHTML = '<span class="nav-btn-left"><span class="nav-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></span><span class="nav-label"></span></span>';
          btn.querySelector('.nav-label').textContent = cleanText(label, 40);
          btn.addEventListener('click', () => polykit.window.openExternal(href));
          el('addon-links-slot')?.appendChild(btn);
          cleanups.push(() => btn.remove());
          return btn;
        },
      },

      status: {
        /** A connection chip in the sidebar account card: { id, label: string | (online) => string, isOnline, title?, onClick? } */
        add({ id: chipId, label, isOnline, title, onClick } = {}) {
          ownIds(chipId, 'Status');
          const btn = doc().createElement('button');
          btn.type = 'button';
          btn.className = 'portal-chip';
          btn.id = `addon-chip-${chipId}`;
          btn.dataset.addon = id;
          btn.title = cleanText(title || '', 80);
          const dot = doc().createElement('span');
          dot.className = 'status-dot';
          const text = doc().createElement('span');
          btn.append(dot, text);
          btn.addEventListener('click', () => (typeof onClick === 'function' ? onClick() : appApi.switchView('settings')));
          const chips = el('account-portal-chips');
          chips?.insertBefore(btn, chips.firstChild);
          const chip = { addon: id, dot, text, label, isOnline: typeof isOnline === 'function' ? isOnline : () => false };
          statusChips.push(chip);
          refreshStatus();
          return () => {
            drop(statusChips, chip);
            btn.remove();
          };
        },
        refresh: refreshStatus,
      },

      sync: {
        /**
         * fn({ force, reason, render }) runs on every sync. reason: 'start' (PolyKit opened), 'auto' (hourly and after a
         * change in Settings), 'manual' (the person pressed Refresh) or 'addon' (an addon called sync.run).
         */
        register(fn) {
          const entry = { addon: id, fn };
          if (typeof fn === 'function') syncHooks.push(entry);
          return () => drop(syncHooks, entry);
        },
        /** fn() runs once per sync before the network, to paint saved data straight away. */
        onHydrate(fn) {
          const entry = { addon: id, fn };
          if (typeof fn === 'function') hydrateHooks.push(entry);
          return () => drop(hydrateHooks, entry);
        },
        run: (force = true) => appApi.syncAllPortals(Boolean(force), { reason: 'addon' }),
      },

      /** Kip companion in the main window: extra speech lines and context-aware alert/calm signals. */
      kip: {
        /** Appends lines to one of Kip's message banks (e.g. 'mug', 'weekend', 'chill', 'notes'). */
        addLines(bank, lines) {
          const Kip = pkRoot.PolyKitKipData;
          if (!Kip?.MESSAGE_BANK) return;
          const parts = String(bank || '').split('.').filter(Boolean);
          if (!parts.length) throw new Error('kip.addLines needs a bank name');
          // Same rule as Kip's own window (src/renderer/boot/addonWindow.js): only the bank's own keys, never the prototype.
          if (parts.some((p) => p === '__proto__' || p === 'constructor' || p === 'prototype')) throw new Error(`Kip has no message bank "${bank}"`);
          let node = Kip.MESSAGE_BANK;
          for (const part of parts.slice(0, -1)) {
            if (!node || typeof node !== 'object' || !Object.prototype.hasOwnProperty.call(node, part)) throw new Error(`Kip has no message bank "${bank}"`);
            node = node[part];
          }
          const key = parts[parts.length - 1];
          if (!Array.isArray(node[key])) node[key] = [];
          for (const line of lines || []) {
            const cleaned = Kip.noDashes ? Kip.noDashes(String(line)) : String(line);
            if (cleaned && !node[key].includes(cleaned)) node[key].push(cleaned);
          }
        },
        /**
         * Registers a context signal for Kip's mood and speech rotation.
         * def: { id, priority?: 'alert'|'calm', expression?: one of kip.expressions(),
         * label, pillTone?, when() -> false | true | { expression?, label?, pillTone?, priority?, lines?: string[] } }.
         * pillTone is accepted for older addons; since 4.1 Kip's bubble has no mood colour, so it shows nowhere.
         */
        addSignal(def = {}) {
          if (typeof def.when !== 'function') throw new Error('kip.addSignal needs when()');
          return pkRoot.PolyKitAddonSlots.addKipSignal({
            key: `${id}:${ownIds(def.id, 'Kip signal')}`,
            addonId: id,
            priority: def.priority,
            expression: def.expression,
            label: cleanText(def.label || '', 24),
            pillTone: def.pillTone,
            when: def.when,
            onUnknownFace: (face) => addNotice(id, `Kip has no face called "${face}"; see api.kip.expressions().`),
          });
        },
        /** Every face Kip can make, for addSignal and sceneSvg's mood. */
        expressions: () => pkRoot.PolyKitAddonSlots.kipExpressions(),
        /** What sceneSvg accepts: { moods, vibes, weathers }. */
        sceneOptions() {
          const Kip = pkRoot.PolyKitKipData || {};
          return { moods: api.kip.expressions(), vibes: [...(Kip.VIBES || [])], weathers: [...(Kip.WEATHERS || [])] };
        },
        /** Kip's level now: { level, rankTitle, xp, levelXp, nextLevelXp }. */
        progress() {
          const prog = appApi.computeCompanionProgress?.() || {};
          return {
            level: Math.max(1, Number(prog.level) || 1),
            rankTitle: String(prog.rankTitle || ''),
            xp: Math.max(0, Number(prog.totalXp) || 0),
            levelXp: Math.max(0, Number(prog.inLevelXp) || 0),
            nextLevelXp: Math.max(1, Number(prog.span) || 1),
          };
        },
        /**
         * Kip at his desk as SVG markup, with his current level and look: a drawing, not the live room on his Today card.
         * sceneSvg({ mood?, vibe?, weather?, lampOn?, speakerOn? }) -> string ('' when PolyKit cannot draw him).
         * mood, vibe and weather come from sceneOptions(); anything else throws.
         */
        sceneSvg(opts = {}) {
          const Scene = pkRoot.PolyKitKipScene;
          if (!Scene) return '';
          const known = api.kip.sceneOptions();
          const pick = (name, list, fallback) => {
            if (opts[name] === undefined) return fallback;
            if (!list.includes(opts[name])) throw new Error(`kip.sceneSvg: unknown ${name} "${opts[name]}". Use one of: ${list.join(', ')}`);
            return opts[name];
          };
          const scene = {
            mood: pick('mood', known.moods, 'due_study'),
            vibe: pick('vibe', known.vibes, 'study'),
            weather: pick('weather', known.weathers, 'stars'),
          };
          sceneCount += 1;
          return String(Scene.buildCompanionSceneSvg({
            ...scene,
            lampOn: opts.lampOn !== false,
            speakerOn: opts.speakerOn !== false,
            level: api.kip.progress().level,
            idPrefix: `addon_${id}_${sceneCount}_`,
          }) || '');
        },
        /**
         * How Kip looks now, as chosen in his wardrobe: { phosphorTheme (screen colour id), accessories: { <id>: true },
         * windowScene (scene id or 'auto'), shell, place, tape }.
         */
        appearance() {
          const { phosphorTheme, accessories, windowScene, shell, place, tape } = pkRoot.PolyKitKipLevels.loadKipCustomization(api.kip.progress().level);
          return { phosphorTheme, accessories, windowScene, shell, place, tape };
        },
        /**
         * Gives Kip XP for something done in your addon (1 to 1000 points a call). It counts toward his level like
         * PolyKit's own XP and is removed with the addon. Returns the XP your addon has given in all.
         */
        awardXp(points, { reason = '' } = {}) {
          const n = Math.round(Number(points));
          if (!Number.isFinite(n) || n < 1 || n > 1000) throw new Error('kip.awardXp takes 1 to 1000 points');
          const store = pkRoot.PolyKitCompanionStorage;
          if (!store) return 0;
          const all = store.get('addonXp') || {};
          const total = Math.min(1e7, Math.max(0, Number(all[id]) || 0) + n);
          store.set('addonXp', { ...all, [id]: total });
          appApi.renderDeskCompanionCard?.();
          const why = cleanText(reason, 60);
          if (why) appApi.toast(`+${n} Kip XP: ${why}`);
          return total;
        },
        /**
         * Kip says this now, for a few seconds (2 to 15), wherever he is: his Today card or the desktop. Nothing happens
         * while nobody can see him or PolyKit is not in focus. Start with a face in brackets to pick one, as in '[proud] Done!'.
         */
        say(text, { seconds = 7 } = {}) {
          const line = cleanText(pkRoot.PolyKitKipData.noDashes(String(text ?? '')), 220);
          if (!line) return;
          const ms = Math.max(2, Math.min(15, Number(seconds) || 7)) * 1000;
          appCtx.features.todayKipVoice?.kipSays('', { line, ms, raw: true });
        },
        /**
         * Adds rewards to the Levels shelf of Kip's wardrobe and his level-up lines: [{ id, level (2 to 50),
         * name, description }]. Use your own checks (kip.progress().level) to unlock what the reward names.
         */
        addUnlocks(list) {
          if (!Array.isArray(list) || !list.length) throw new Error('kip.addUnlocks needs a list of rewards');
          const added = [];
          for (const u of list.slice(0, 30)) {
            const level = Math.round(Number(u?.level));
            if (!Number.isFinite(level) || level < 2 || level > 50) throw new Error('A Kip reward needs a level from 2 to 50');
            const name = cleanText(u.name, 60);
            if (!name) throw new Error('A Kip reward needs a name');
            added.push(pkRoot.PolyKitAddonSlots.addKipUnlock({
              key: `${id}:${ownIds(u.id, 'Kip reward')}`,
              addonId: id,
              id: `${id}:${u.id}`,
              level,
              category: 'addon',
              name,
              desc: cleanText(u.description, 140),
            }));
          }
          return () => added.forEach((entry) => pkRoot.PolyKitAddonSlots.remove(entry));
        },
        /**
         * Adds a choice to Kip's wardrobe: def { id, tab: 'wardrobe' (Wear) or 'studio' (Room), title,
         * options: [{ id, label, level?, line? }], value() -> option id, choose(optionId) }. Options above Kip's level
         * show locked. `line` is what Kip says when it is picked.
         */
        addChoice(def = {}) {
          if (typeof def.value !== 'function' || typeof def.choose !== 'function') throw new Error('kip.addChoice needs value() and choose(id)');
          const options = (Array.isArray(def.options) ? def.options : []).slice(0, 12).map((o) => ({
            id: ownIds(o?.id, 'Choice option'),
            label: cleanText(o.label, 40) || o.id,
            level: Math.max(1, Math.min(50, Math.round(Number(o.level) || 1))),
            line: cleanText(o.line || '', 160),
          }));
          if (options.length < 2) throw new Error('kip.addChoice needs at least two options');
          if (def.tab !== undefined && !['wardrobe', 'studio'].includes(def.tab)) throw new Error("kip.addChoice: tab must be 'wardrobe' or 'studio'");
          return remover(pkRoot.PolyKitAddonSlots.addKipChoice({
            key: `${id}:${ownIds(def.id, 'Choice')}`,
            addonId: id,
            tab: def.tab || 'studio',
            title: cleanText(def.title, 50) || def.id,
            options,
            value: def.value,
            choose: def.choose,
          }));
        },
        /**
         * Adds things to Kip's wardrobe: hats, ears and glasses he wears, and things for his desk and room.
         * list: [{ id, spot: 'head'|'ears'|'face'|'desk'|'garland', name, description, line?, label?, overlap?,
         * unlock?: { level } | { hint, when() }, puff?, onPress?, picture: { width, height, colors, frames, ... } }].
         * Pictures are data (kip/extras.js checks and paints them). Kip takes them off with the addon and puts them back
         * on when it returns. Returns { update(id, patch), remove() }.
         */
        addCosmetics(list) {
          const { LIMITS, all, checkPiece, checkPatch } = pkRoot.PolyKitKipExtras;
          const slots = pkRoot.PolyKitAddonSlots;
          const tidy = pkRoot.PolyKitKipData.noDashes;
          if (!Array.isArray(list) || !list.length) throw new Error('kip.addCosmetics needs a list of pieces');
          if (all().filter((p) => p.addonId === id).length + list.length > LIMITS.pieces) throw new Error(`An addon can add ${LIMITS.pieces} Kip cosmetics at most`);
          const pieces = slots.addKipCosmetics(list.map((def) => checkPiece(def, { addonId: id, from: addon.name, tidy })));
          return Object.freeze({
            /** Changes the name, description, line, label or picture of one of them. */
            update(pid, patch = {}) {
              const piece = pieces.find((p) => p.id === `${id}:${pid}`);
              if (!piece) throw new Error(`Kip has no cosmetic "${pid}" from this call`);
              slots.updateKipCosmetic(piece, checkPatch(piece, patch, tidy));
            },
            remove: () => slots.removeKipCosmetics(pieces.splice(0)),
          });
        },
      },

      /** AI Integration & MCP page: list your addon's MCP tools alongside PolyKit's built-in ones. */
      mcp: {
        addToolCard({ name, description = '' } = {}) {
          const toolName = String(name || '').trim();
          if (!/^[a-z][a-z0-9_]{1,63}$/.test(toolName)) throw new Error('mcp.addToolCard needs a snake_case tool name');
          return pkRoot.PolyKitAddonSlots.addMcpToolCard({
            key: `${id}:${toolName}`,
            addonId: id,
            name: toolName,
            description: cleanText(description, 160),
          });
        },
      },

      schedule: {
        /** The timetable PolyKit shows: { term, termDescription, courses: [{ id, subject, courseNumber, title, instructor, meetings: [...] }] } */
        get: () => appCtx.state.classSchedule,
        /**
         * Replaces what is shown and refreshes Today. Stored in the shape above (other fields are dropped); it takes the
         * place of a typed timetable (kept aside), never another addon's (returns false). Persist it from your main module with
         * api.sharedData.update('schedule', …).
         */
        set(data) {
          const owner = appCtx.state.classScheduleSource;
          const ownedByOther = Boolean(owner) && owner !== 'manual' && owner !== id;
          if (data) {
            if (ownedByOther) return false;
            const CS = pkRoot.PolyKitClassSchedule;
            const next = CS.keepTermSettings(appCtx.state.classSchedule, CS.normalizeClassSchedule(data, { source: id }));
            appCtx.state.classSchedule = next;
            appCtx.state.classScheduleSource = id;
            appCtx.state.scheduleLinked = Boolean(next.courses.length) || appCtx.state.scheduleLinked;
          } else if (!owner || owner === id) {
            appCtx.state.classSchedule = null;
            appCtx.state.classScheduleSource = '';
            appCtx.state.scheduleLinked = false;
          } else {
            return false;
          }
          appApi.refreshCourseDatalist?.();
          api.render();
          return true;
        },
        /** Adds small badge pills to courses on the Today timetable: fn(course) -> { label, tone?, title? } | null. */
        decorateCourse(fn) {
          if (typeof fn !== 'function') throw new Error('schedule.decorateCourse needs a function');
          return remover(pkRoot.PolyKitAddonSlots.addCourseDecorator(id, fn), () => api.render());
        },
      },

      /** Redraws Today and the status chips after you change state. */
      render() {
        try {
          appApi.renderDashboard();
          appApi.pushTopbarSummary?.();
        } catch {
          /* drawing errors are reported by the features themselves */
        }
        refreshStatus();
      },
    };
    // Notes, decks, cards, tasks, review history, attachments and calendar events (core/addonContent.js).
    const content = pkRoot.PolyKitAddonContent?.create(id, { polykit, cleanups });
    if (content) {
      // tasks and calendar also have the members that add to their pages.
      const { tasks: taskContent, calendar: calendarContent, ...rest } = content;
      Object.assign(api, rest);
      Object.assign(api.tasks, taskContent);
      Object.assign(api.calendar, calendarContent);
    }
    addSurfaces(api, id, cleanups);
    return Object.freeze(api);
  }

  /** Menus, viewers, navigation, sessions (core/addonSurfaces.js) and the note editor (core/addonEditor.js). */
  function addSurfaces(api, id, cleanups) {
    const surfaces = pkRoot.PolyKitAddonSurfaces;
    const editor = pkRoot.PolyKitAddonEditor;
    if (!surfaces || !editor) return;
    const undoable = (off) => {
      cleanups.push(off);
      return off;
    };
    api.content = {
      addBlock: (def) => undoable(editor.addBlock(id, def)),
      addAction: (def) => undoable(surfaces.addAction(id, def)),
    };
    api.editor = {
      addSuggestion: (def) => undoable(editor.addSuggestion(id, def)),
      addExtension: (factory) => undoable(editor.addExtension(id, factory)),
    };
    Object.assign(api.documents, {
      canOpen: (file) => surfaces.canReadDocument(file),
      open: (file) => surfaces.openDocument(id, file),
    });
    api.navigate = { open: (target) => surfaces.open(target?.kind === 'view' ? { ...target, id: pkRoot.PolyKitAddonSlots.viewFor(id, target.id) } : target) };
    api.app = { on: (event, fn) => undoable(surfaces.onApp(id, event, fn)) };
    api.views.addViewer = (def) => undoable(surfaces.addViewer(id, def));
    api.study.onSession = (event, fn) => undoable(surfaces.onSession(id, event, fn));
    api.study.extendType = (type, def = {}) => {
      const labels = pkRoot.PolyKitStudyWidgets?.QTYPE_LABELS || {};
      if (!labels[type] || String(type).includes(':')) throw new Error(`study.extendType: "${type}" is not one of PolyKit's question types`);
      return undoable(pkRoot.PolyKitAddonQuestionTypes.extendType(id, type, def));
    };
  }

  // ------------------------------------------------------------------ loading

  function register(id, init) {
    const key = String(id || '');
    if (!ID_RE.test(key) || typeof init !== 'function') {
      console.warn('[addons] register(id, init): bad arguments', id);
      return;
    }
    if (inits.has(key)) {
      console.warn(`[addons] "${key}" registered twice; the first one is kept`);
      return;
    }
    inits.set(key, init);
  }

  function rollbackAddon(id, entry) {
    for (const off of (entry?.cleanups || []).splice(0)) {
      try { off(); } catch { /* best-effort rollback */ }
    }
    const stripArr = (arr, field = 'addon') => {
      for (let i = arr.length - 1; i >= 0; i -= 1) {
        if (arr[i]?.[field] === id) arr.splice(i, 1);
      }
    };
    stripArr(syncHooks);
    stripArr(hydrateHooks);
    stripArr(statusChips);
    stripArr(spotlightProviders);
    doc()?.querySelectorAll?.(`[data-addon="${id}"]`).forEach((node) => node.remove());
    doc()?.querySelectorAll?.(`link[data-addon-style="${id}"]`).forEach((node) => node.remove());
    pkRoot.PolyKitAddonSlots?.removeByAddon?.(id);
    pkRoot.PolyKitHelpDocs?.removeByAddon?.(id);
    appCtx?.features?.help?.refresh?.();
    applyBrand();
    refreshStatus();
  }

  /** Removed addons: their api.storage goes with them, before any addon script runs, and so does the XP they gave Kip. */
  function forgetRemoved(ids) {
    if (!Array.isArray(ids) || !ids.length) return;
    try {
      pkRoot.PolyKitAddonStorage?.forget(ids, pkRoot.localStorage);
      const store = pkRoot.PolyKitCompanionStorage;
      const xp = store?.get?.('addonXp');
      if (xp && ids.some((gone) => gone in xp)) store.set('addonXp', Object.fromEntries(Object.entries(xp).filter(([key]) => !ids.includes(key))));
    } catch (err) {
      console.warn('[addons] could not forget removed addons\' storage:', err);
    }
  }

  /** Loads one addon's styles and scripts and runs the function they registered. */
  async function startAddon(addon) {
    if (!(addon.scripts || []).length && !(addon.styles || []).length) return;
    if (!ID_RE.test(String(addon?.id || ''))) return;
    const entry = { id: addon.id, name: addon.name || addon.id, version: addon.version || '', status: 'loading', error: '', cleanups: [] };
    loaded.set(addon.id, entry);
    try {
      for (const href of addon.styles || []) loadStyle(href, addon.id);
      for (const src of addon.scripts || []) await loadScript(src);
      const init = inits.get(addon.id);
      if (!init) throw new Error('its scripts did not call PolyKitAddons.register');
      await withTimeout(init(createApi(entry)), INIT_TIMEOUT_MS, 'starting');
      entry.status = 'active';
    } catch (err) {
      const page = el(ownPageId(addon.id));
      rollbackAddon(addon.id, entry);
      entry.status = 'failed';
      entry.error = err?.message || String(err);
      // Its page stays in the list, so whoever looks for it reads why it is empty.
      if (page) {
        const left = settingsPage(addon.id, page.dataset.title);
        pkRoot.PolyKitSettingsLayout.addPage(left);
        entry.cleanups = [() => pkRoot.PolyKitSettingsLayout.removePage(left)];
        settingsFailed(addon.id, `${entry.name} could not start, so its settings are not here. Addons can tell you more.`);
      }
      console.error(`[addons] ${addon.id}:`, err);
      appCtx.api.toast?.(`Addon "${entry.name}" could not start: ${entry.error}`);
    }
  }

  /** Values from another computer (main/addonArrivals.js), which hears which of them took their place. */
  function storageArrived(arrived) {
    const placed = pkRoot.PolyKitAddonStorage?.arrive(arrived, pkRoot.localStorage) || {};
    if (Object.keys(placed).length) pkRoot.polykit?.addons?.storagePlaced?.(placed)?.catch?.(() => {});
  }

  /**
   * Starts an addon that was installed or switched on while PolyKit is open. False when this page already ran it once:
   * its old scripts cannot be taken out again, so the page has to load afresh.
   */
  async function loadOne(id) {
    await loadPromise;
    if (loaded.has(id) || inits.has(id)) return false;
    const res = await pkRoot.polykit?.addons?.rendererList?.('', id).catch(() => null);
    const list = res?.success && Array.isArray(res.addons) ? res.addons : [];
    const addon = list.find((a) => a.id === id);
    forgetRemoved(res?.forgetStorage);
    storageArrived(res?.arrivedStorage);
    if (!addon) return false;
    registerShortcuts(list);
    addNotificationTypes([addon]);
    await startAddon(addon);
    applyBrand();
    refreshStatus();
    appCtx.features?.help?.refresh?.();
    appCtx.features?.todayBento?.addonsChanged?.();
    // What it saved before (when it was only switched off), then fresh data, as at a start.
    await runHooks(hydrateHooks.filter((h) => h.addon === id));
    appCtx.api.syncAllPortals?.(false, { reason: 'start' });
    return true;
  }

  async function load(ctx) {
    if (loadPromise) return loadPromise;
    appCtx = ctx;
    loadPromise = (async () => {
      const polykit = pkRoot.polykit;
      const res = await polykit?.addons?.rendererList?.().catch(() => null);
      const list = res?.success && Array.isArray(res.addons) ? res.addons : [];
      forgetRemoved(res?.forgetStorage);
      storageArrived(res?.arrivedStorage);
      polykit?.addons?.onStorageArrived?.(storageArrived);
      registerShortcuts(list);
      addNotificationTypes(list);
      for (const addon of list) await startAddon(addon);
      applyBrand();
      refreshStatus();
      pkRoot.PolyKitThemes?.dropMissing?.();
      pkRoot.PolyKitAddonSurfaces?.start(ctx);
      return [...loaded.values()];
    })();
    return loadPromise;
  }

  // ------------------------------------------------------------------ alert types
  // Addons list their alert types in addon.json (`notifications`); each gets a switch in Settings → Notifications,
  // laid out like PolyKit's own. features/settings.js loads and saves them (config.notifier.addon_categories).
  function addNotificationTypes(list) {
    const grid = doc().querySelector('#settings-notifications-card .notif-cat-grid');
    if (!grid) return;
    const chosen = appCtx?.state?.settings?.notifier?.addon_categories || {};
    for (const addon of list) {
      if (!ID_RE.test(String(addon?.id || ''))) continue;
      for (const type of (Array.isArray(addon.notifications) ? addon.notifications : []).slice(0, 10)) {
        if (!/^[a-z][a-z0-9-]{0,39}$/.test(String(type?.id || ''))) continue;
        const key = `${addon.id}:${type.id}`;
        if (grid.querySelector(`[data-notif-addon-cat="${key}"]`)) continue;
        const tile = doc().createElement('label');
        tile.className = 'notif-cat-tile';
        tile.dataset.addon = addon.id;
        const input = doc().createElement('input');
        input.type = 'checkbox';
        input.className = 'toggle-switch toggle-switch-sm';
        input.dataset.notifAddonCat = key;
        input.dataset.default = type.default === false ? 'false' : 'true';
        input.checked = typeof chosen[key] === 'boolean' ? chosen[key] : type.default !== false;
        const text = doc().createElement('div');
        const head = doc().createElement('div');
        head.className = 'ix-118';
        head.textContent = cleanText(type.label, 60);
        text.appendChild(head);
        if (type.description) {
          const desc = doc().createElement('div');
          desc.className = 'ix-96';
          desc.textContent = cleanText(type.description, 140);
          text.appendChild(desc);
        }
        tile.append(input, text);
        grid.appendChild(tile);
      }
    }
    showAlertTiming();
  }

  /** How often addon alerts are looked for, and how long before a deadline: shown while an addon has alerts. */
  function showAlertTiming() {
    const any = Boolean(doc().querySelector('[data-notif-addon-cat]'));
    for (const row of doc().querySelectorAll('[data-addon-alerts]')) row.classList.toggle('hidden', !any);
  }

  // ------------------------------------------------------------------ shortcuts
  // Addons list their shortcuts in addon.json; they join Settings → Shortcuts and Help like built-in ones.
  const shortcutHandlers = new Map();

  function registerShortcuts(list) {
    const S = pkRoot.PolyKitShortcuts;
    if (!S?.setAddonActions) return;
    const problems = S.setAddonActions(list.filter((a) => ID_RE.test(String(a?.id || ''))).map((a) => ({
      id: a.id,
      name: a.name || a.id,
      shortcuts: a.shortcuts || [],
    })));
    for (const p of problems) addNotice(p.addonId, p.message);
    pkRoot.PolyKitShortcutState?.refreshRegistry?.();
  }

  /** Notes for Settings → Addons: shortcuts left without keys because another action already has them. */
  function shortcutNotices(addonId) {
    const S = pkRoot.PolyKitShortcuts;
    const keys = pkRoot.PolyKitShortcutState;
    if (!S?.blockedDefault || !keys) return [];
    const out = [];
    for (const a of S.ACTIONS.filter((x) => x.addonId === addonId)) {
      const blocked = S.blockedDefault(a.id, keys.state.overrides, keys.platform);
      if (!blocked) continue;
      const who = blocked.by ? ` already used by ${blocked.by.label}` : ' not free';
      out.push(`${a.label} has no keys: ${S.format(blocked.accelerator, keys.platform)} is${who}. Pick keys in Settings → Shortcuts.`);
    }
    return out;
  }

  /** Runs an addon's shortcut. Returns false when the id is not an addon shortcut. */
  function runShortcut(actionId) {
    const S = pkRoot.PolyKitShortcuts;
    const action = S?.getAction?.(actionId);
    if (!action?.addonId) return false;
    const fn = shortcutHandlers.get(actionId);
    if (fn) {
      Promise.resolve()
        .then(() => fn())
        .catch((err) => console.error(`[addons] ${action.addonId} shortcut ${action.name}:`, err));
    } else if (action.view) {
      const view = pkRoot.PolyKitAddonSlots.viewFor(action.addonId, action.view);
      if (appCtx?.views?.has?.(view)) appCtx.api.switchView(view);
    }
    return true;
  }

  /** Runs every hook; one failing never stops the others. Resolves to what failed: [{ addonId, message }]. */
  async function runHooks(hooks, arg) {
    const failed = [];
    await Promise.allSettled(
      hooks.map(async (h) => {
        try {
          await h.fn(arg);
        } catch (err) {
          console.error(`[addons] ${h.addon}:`, err);
          failed.push({ addonId: h.addon, message: String(err?.message || err).slice(0, 200) });
        }
      })
    );
    return failed;
  }

  pkRoot.PolyKitAddons = {
    register,
    load,
    loadOne,
    list: () => [...loaded.values()],
    notices: (addonId) => [...(notices.get(addonId) || []), ...shortcutNotices(addonId)],
    runShortcut,
    addNotice,
    runSync: (opts) => runHooks(syncHooks, opts),
    runHydrate: () => runHooks(hydrateHooks),
    hasSyncHooks: () => syncHooks.length > 0,
    refreshStatus,
  };
})(typeof window !== 'undefined' ? window : globalThis);
