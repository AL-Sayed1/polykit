// PolyKit renderer feature: PolyKit Docs (the Help view).
// One page per feature, grouped in a rail with search, an on-page outline with scroll-spy, live demos drawn from the
// app's own parts, and buttons that open each feature. Pages: features/help/pages/*.js. Format and search:
// src/shared/helpDocs.js. Demos: features/help/showcase/*.js. Also here: "Show me" buttons that spotlight a control in
// the real feature, Kip's one-line tips in a page's header, and the one-time invite to the docs after a first launch
// (styles: 74-help-guide.css).
(function attachPolyKitFeatureHelp(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../core/features.js');

  // "Show me" targets for ['showme', id, label] blocks: the view to open (null: stay on the current one), the Study Hub
  // section, a sheet to open first, and the control to point at (the first visible match of the selector). A control
  // that is not there (no course picked, a widget removed) only opens the view.
  const SHOW_ME = Object.freeze({
    'today-customize': { view: 'dashboard', selector: '#btn-bento-edit', label: 'Customize' },
    'kip-customize': { view: 'dashboard', selector: '#btn-kip-customize', label: "Kip's Customize button" },
    'spotlight-search': { view: null, selector: '#btn-spotlight', label: 'Quick search' },
    'pomodoro-start': { view: null, sheet: 'pomodoro', selector: '#btn-pomo-footer-start:not(.hidden), #btn-pomo-pause:not(.hidden)', label: 'Start Focus' },
    'tasks-add': { view: 'tasks', selector: '#btn-tasks-open-add', label: 'New task' },
    'calendar-layers': { view: 'calendar', selector: '#cal-filter-bar .row-flex', label: 'Layers' },
    'deck-new': { view: 'study', section: 'practice', selector: '#btn-study-new-deck', label: 'New Deck' },
    'deck-pull-quiz': { view: 'study', section: 'practice', selector: '#btn-study-new-deck', label: 'New Deck' },
    'notebook-new-page': { view: 'study', section: 'notes', selector: '#nb-new-page', label: 'New page' },
    'course-keep-offline': { view: 'settings', selector: '#set-sec-data', label: 'Offline Storage' },
    'settings-shortcuts': { view: 'settings', selector: '#settings-shortcuts-card', label: 'Shortcuts' },
    'settings-theme': { view: 'settings', selector: '#settings-theme-cards', label: 'Theme' },
    'mcp-switch': { view: 'ide', selector: '#mcp-enabled', label: 'Local Bridge switch' },
  });
  // Targets that addons add (core/addons.js: api.help.addShowMe). Ids are `<addonId>:<name>`, so they never clash.
  const ADDON_SHOW_ME = new Map();
  const showMeTarget = (id) => SHOW_ME[id] || ADDON_SHOW_ME.get(id) || null;
  pkRoot.PolyKitHelpShowMe = Object.freeze({
    add(id, target) {
      if (SHOW_ME[id] || ADDON_SHOW_ME.has(id)) throw new Error(`"Show me" target "${id}" is already there`);
      if (!target || typeof target.selector !== 'string' || !target.selector) throw new Error(`"Show me" target "${id}" needs a selector`);
      ADDON_SHOW_ME.set(id, Object.freeze({ view: target.view || null, section: target.section || null, sheet: null, selector: target.selector, label: String(target.label || 'it') }));
    },
    has: (id) => Boolean(showMeTarget(id)),
    ids: () => [...Object.keys(SHOW_ME), ...ADDON_SHOW_ME.keys()],
  });
  const factory = pkRegistry.define('help', function createHelpFeature(appCtx) {
  const appApi = appCtx.api;
  // app.js constants (initialised before this factory runs)
  const polykit = appApi.polykit;
  const $ = appApi.$;
  // app.js functions (late-bound, hoisted)
  function applyPlatformShortcutLabels() { return appApi.applyPlatformShortcutLabels.apply(this, arguments); }
  function esc() { return appApi.esc.apply(this, arguments); }
  function switchView() { return appApi.switchView.apply(this, arguments); }
  function triggerManualSync() { return appApi.triggerManualSync.apply(this, arguments); }
  function openTaskCreateSheet() { return appApi.openTaskCreateSheet.apply(this, arguments); }
  function openPomodoroSheet() { return appApi.openPomodoroSheet.apply(this, arguments); }
  function openSpotlight() { return appApi.openSpotlight.apply(this, arguments); }
  function toggleQuickTheme() { return appApi.toggleQuickTheme.apply(this, arguments); }
  function toast() { return appApi.toast.apply(this, arguments); }

  const Docs = pkRoot.PolyKitHelpDocs;
  const Icons = pkRoot.PolyKitHelpIcons;
  const Show = pkRoot.PolyKitHelpShowcase;
  const Sandbox = pkRoot.PolyKitHelpSandbox;
  const Keys = pkRoot.PolyKitShortcutState;
  const Platform = pkRoot.PolyKitPlatform;
  const prefs = appCtx.prefs;
  const PREF_PAGE = 'help.page';
  const PREF_GUIDE_OFF = 'help.guide.hidden';
  const PREF_INVITE = 'help.invite';
  const HOME = 'welcome';
  if (!Docs || !$('view-help')) return {};
  // What this profile held before this launch wrote anything (the first-run invite reads it).
  const keysAtLaunch = (() => {
    try { return Object.keys(pkRoot.localStorage || {}); } catch { return []; }
  })();
  const reducedMotion = () => Boolean(pkRoot.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const platform = polykit?.platform || Platform?.currentPlatform?.() || 'win32';
  const icon = (name, size) => (Icons ? Icons.svg(name, size) : '');
  const fmt = {
    platform,
    version: '',
    keys: (accel) => (Keys ? Keys.labelForToken(accel) : Platform?.formatShortcut(accel, platform) || accel),
    action: (id) => (Keys ? Keys.label(id) : id),
  };
  const inline = (text) => Docs.inline(text, fmt);
  polykit?.settings?.about?.().then((res) => {
    if (res?.success && res.version && !fmt.version) {
      fmt.version = String(res.version);
      if (['addons', 'addon-guide', 'addon-manifest'].includes(current)) open(current, { keepScroll: true });
    }
  }).catch(() => {});
  const groupTitle = (id) => Docs.GROUPS.find((g) => g.id === id)?.title || '';

  let current = prefs?.get(PREF_PAGE, HOME) || HOME;
  // A saved page an addon adds later (addons load after this runs): refresh() opens it once it is there.
  let waitingFor = Docs.get(current) ? '' : current;
  if (!Docs.get(current)) current = HOME;
  let mounted = [];
  let spy = null;

  // Keys on a page that can be tried with a click.
  const RUN = {
    'nav.spotlight': () => openSpotlight(),
    'general.newTask': () => {
      switchView('tasks');
      setTimeout(() => openTaskCreateSheet(), 40);
    },
    'study.pomodoro': () => openPomodoroSheet(),
    'notebook.quickCapture': () => appCtx.features.notebookCapture?.open(),
    'general.sync': () => triggerManualSync(),
    'general.theme': () => toggleQuickTheme(),
    'key:Mod+,': () => switchView('settings'),
  };

  /** Opens a view, and the Study Hub section inside it when one is named. */
  function openFeature(view, section) {
    switchView(view);
    if (view === 'study' && section) appCtx.features.notebook?.show(section);
  }

  // ---------------------------------------------------------------- blocks
  function keyRow([id, label, domId]) {
    const run = RUN[id];
    const tag = run ? 'button' : 'div';
    const attrs = `${domId ? ` id="${esc(domId)}"` : ''}${run ? ` type="button" data-run="${esc(id)}" title="Try it"` : ''}`;
    // A fixed key ('key:Mod+,') is not a rebindable action, so it is labelled like {key:...} text.
    const fixed = id.startsWith('key:') ? id.slice(4) : null;
    const kbd = fixed
      ? `<kbd data-kbd="${esc(fixed)}">${esc(fmt.keys(fixed))}</kbd>`
      : `<kbd data-shortcut="${esc(id)}">${esc(fmt.action(id))}</kbd>`;
    return `<${tag} class="pk-doc-key${run ? ' is-runnable' : ''}"${attrs}><span>${inline(label)}</span>${kbd}</${tag}>`;
  }

  const anyAppText = (id) => (Keys?.globalBinding(id) ? 'Any app: on' : 'Any app: off');
  /** Marks shortcuts that may work from other apps as on or off, as they are set now. */
  function refreshAnyAppTags(root) {
    root?.querySelectorAll('[data-sc-any]').forEach((tag) => {
      tag.textContent = anyAppText(tag.dataset.scAny);
      tag.classList.toggle('is-on', Boolean(Keys?.globalBinding(tag.dataset.scAny)));
    });
  }

  /** One category of the shortcut registry: each action with its current keys, then that category's fixed keys. */
  function shortcutsBlock(category) {
    const S = pkRoot.PolyKitShortcuts;
    if (!S) return '';
    // 'addons': every running addon's shortcuts, one group per addon.
    if (category === 'addons') {
      const groups = S.CATEGORIES.filter((c) => String(c.id).startsWith('addon.'));
      if (!groups.length) return '<p class="pk-doc-muted">Addons you install can add their own shortcuts. One that opens an addon page is listed under Navigation with the other pages, and the rest show up here and in Settings.</p>';
      return groups.map((c) => `<div class="pk-doc-sc-group">${esc(c.label)}</div>${shortcutsBlock(c.id)}`).join('');
    }
    const anyApp = (a) => {
      if (a.scope === 'global') return '<span class="pk-doc-sc-tag">Any app</span>';
      return a.globalCapable ? `<span class="pk-doc-sc-tag" data-sc-any="${esc(a.id)}">${anyAppText(a.id)}</span>` : '';
    };
    const actions = S.ACTIONS.filter((a) => a.category === category).map((a) => `
      <div class="pk-doc-sc-row">
        <span class="pk-doc-sc-name">${esc(a.label)}${a.description ? `<small>${esc(a.description)}</small>` : ''}</span>
        ${anyApp(a)}
        <kbd data-shortcut="${esc(a.id)}">${esc(fmt.action(a.id))}</kbd>
      </div>`).join('');
    const fixed = S.CONTEXT_KEYS.filter((c) => c.category === category).map((c) => `
      <div class="pk-doc-sc-row is-fixed">
        <span class="pk-doc-sc-name">${esc(c.label)}</span>
        <span class="pk-doc-sc-keys">${c.keys.map((k) => `<kbd data-kbd="${esc(k)}">${esc(fmt.keys(k))}</kbd>`).join('')}</span>
      </div>`).join('');
    return `<div class="pk-doc-sc">${actions}${fixed ? `<div class="pk-doc-sc-group">On one page only</div>${fixed}` : ''}</div>`;
  }

  function mapBlock() {
    return `<div class="pk-doc-map">${Docs.nav().filter((g) => g.id !== 'start').map((g) => `
      <div class="pk-doc-map-group">
        <h3>${esc(g.title)}</h3>
        <div class="pk-doc-map-grid">${g.pages.map((p) => `
          <a href="#" class="pk-doc-map-card" data-doc="${esc(p.id)}">
            <span class="pk-doc-map-icon">${icon(p.icon, 18)}</span>
            <span class="pk-doc-map-text"><strong>${esc(p.title)}</strong><span>${esc(Docs.plain(p.summary, fmt))}</span></span>
          </a>`).join('')}
        </div>
      </div>`).join('')}</div>`;
  }

  function block(b) {
    const [kind, a, c, d] = b;
    switch (kind) {
      case 'p': return `<p>${inline(a)}</p>`;
      case 'steps': return `<ol class="pk-doc-steps">${a.map((s) => `<li>${inline(s)}</li>`).join('')}</ol>`;
      case 'list': return `<ul class="pk-doc-list">${a.map((s) => `<li>${inline(s)}</li>`).join('')}</ul>`;
      case 'tip':
      case 'note':
      case 'warn': {
        const label = c || { tip: 'Tip', note: 'Good to know', warn: 'Careful' }[kind];
        return `<aside class="pk-doc-callout is-${kind}"><span class="pk-doc-callout-icon">${icon(kind, 16)}</span><div><strong>${inline(label)}</strong><p>${inline(a)}</p></div></aside>`;
      }
      case 'keys': return `<div class="pk-doc-keys">${a.map(keyRow).join('')}</div>`;
      case 'table': return `<div class="pk-doc-table-wrap"><table class="pk-doc-table"><thead><tr>${a.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${c.map((r) => `<tr>${r.map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      case 'code': {
        const src = Docs.resolveTokens ? Docs.resolveTokens(c, fmt) : c;
        return `<figure class="pk-doc-code"><div class="pk-doc-code-head"><span>${esc(a || 'code')}</span><button type="button" class="btn btn-ghost btn-xs" data-doc-copy>Copy</button></div><pre><code>${esc(src)}</code></pre></figure>`;
      }
      case 'facts': return `<dl class="pk-doc-facts">${a.map(([k, v]) => `<div><dt>${inline(k)}</dt><dd>${inline(v)}</dd></div>`).join('')}</dl>`;
      case 'cards': return `<div class="pk-doc-cards">${a.map(([ic, title, text]) => `<div class="pk-doc-card"><span class="pk-doc-card-icon">${icon(ic, 18)}</span><strong>${inline(title)}</strong><p>${inline(text)}</p></div>`).join('')}</div>`;
      case 'try': return Sandbox?.has(a) ? `<figure class="pk-doc-figure pk-doc-tryfig"><div class="pk-doc-sandbox" data-sandbox="${esc(a)}"></div>${c ? `<figcaption>${inline(c)}</figcaption>` : ''}</figure>` : '';
      case 'showcase': return `<figure class="pk-doc-figure"><div class="pk-doc-demo" data-showcase="${esc(a)}"></div>${c ? `<figcaption>${inline(c)}</figcaption>` : ''}</figure>`;
      case 'figure': return `<figure class="pk-doc-figure"><img src="${esc(a)}" alt="${esc(c || '')}" loading="lazy" />${d ? `<figcaption>${inline(d)}</figcaption>` : ''}</figure>`;
      case 'showme': return showMeTarget(a) ? `<button type="button" class="pk-doc-showme" data-showme="${esc(a)}" title="Opens the feature and points at ${esc(showMeTarget(a).label)}"><span class="pk-doc-showme-dot" aria-hidden="true"></span>${inline(c)}</button>` : '';
      case 'open': return `<button type="button" class="btn btn-sm pk-doc-open-inline" data-doc-open="${esc(a)}"${d ? ` data-doc-section="${esc(d)}"` : ''}>${inline(c)} ${icon('arrowRight', 14)}</button>`;
      case 'launch': return `<div class="pk-doc-launch">${a.map(([q, label]) => `<button type="button" class="pk-doc-launch-btn" data-launch-sp="${esc(q)}" title="Try it in Spotlight"><code>${esc(q.trim())}</code><span>${inline(label)}</span>${icon('arrowRight', 14)}</button>`).join('')}</div>`;
      case 'shortcuts': return shortcutsBlock(a);
      case 'map': return mapBlock();
      case 'official': return pkRoot.PolyKitOfficialAddonCard ? `<div class="pk-doc-official">${pkRoot.PolyKitOfficialAddonCard.html()}</div>` : '';
      case 'aiskill': return pkRoot.PolyKitAiSkillCard ? `<div class="pk-doc-aiskill">${pkRoot.PolyKitAiSkillCard.html()}</div>` : '';
      default: return '';
    }
  }

  // ---------------------------------------------------------------- page
  function openButton(page) {
    if (!page.open) return '';
    const label = page.open.label || 'Open in PolyKit';
    return `<button type="button" class="btn btn-primary btn-sm pk-doc-open" data-doc-open="${esc(page.open.view)}"${page.open.section ? ` data-doc-section="${esc(page.open.section)}"` : ''}>${esc(label)} ${icon('arrowRight', 14)}</button>`;
  }

  // ---------------------------------------------------------------- Kip, the guide
  const guideClosed = new Set(); // pages whose tip was closed in this session
  const kipArt = new Map();
  const guideOff = () => prefs?.get(PREF_GUIDE_OFF) === '1';

  /** Kip's CRT body, built from the Today card's own scene the way desktop Kip draws him (kipPet/page.js). */
  function kipSvg(prefix, mood) {
    const Scene = pkRoot.PolyKitKipScene;
    if (!Scene) return '';
    if (!kipArt.has(prefix)) {
      const tpl = document.createElement('template');
      tpl.innerHTML = Scene.buildCompanionSceneSvg({ mood, vibe: 'study', lampOn: true, level: 1, idPrefix: prefix, speakerOn: false });
      const src = tpl.content.querySelector('svg');
      const defs = src?.querySelector('defs');
      const chassis = src?.querySelector('.crt-chassis-group');
      if (!chassis) return '';
      chassis.querySelectorAll('title').forEach((n) => n.remove());
      chassis.querySelectorAll('[tabindex],[role],[data-comp-hit]').forEach((n) => ['tabindex', 'role', 'data-comp-hit', 'aria-label'].forEach((a) => n.removeAttribute(a)));
      kipArt.set(prefix, `<svg class="pk-kip-art" viewBox="82 43 178 146" aria-hidden="true" focusable="false">${defs ? defs.outerHTML : ''}${chassis.outerHTML}</svg>`);
    }
    return kipArt.get(prefix);
  }

  function guideMarkup(page) {
    if (!page.guide || guideOff() || guideClosed.has(page.id)) return '';
    const art = kipSvg('docs_guide_', 'playful');
    if (!art) return '';
    return `
      <div class="pk-doc-guide" data-guide>
        <div class="pk-doc-guide-bubble" role="note" aria-label="A tip from Kip"><p>${inline(page.guide)}</p><button type="button" class="pk-doc-guide-x" data-guide-close aria-label="Close Kip's tip" title="Close">${icon('close', 12)}</button></div>
        <div class="pk-doc-guide-peek">${art}</div>
      </div>`;
  }

  /** Kip peeks in again each time the page is shown (CSS keeps him still under reduced motion). */
  function playGuide() {
    const el = $('help-doc-article')?.querySelector('[data-guide]');
    if (!el || $('view-help')?.classList.contains('hidden')) return;
    el.classList.remove('is-play');
    void el.offsetWidth;
    el.classList.add('is-play');
  }

  function closeGuide(el) {
    const page = current;
    guideClosed.add(page);
    // Closed from the keyboard: focus moves on to the page's Open button (or its title), not to the window.
    if (el.contains(document.activeElement)) {
      const head = el.closest('.pk-doc-head');
      const next = head?.querySelector('.pk-doc-open') || head?.querySelector('.pk-doc-title');
      if (next && !next.matches('button')) next.setAttribute('tabindex', '-1');
      next?.focus({ preventScroll: true });
    }
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), reducedMotion() ? 0 : 260);
    appApi.toast?.("Kip's tip is closed on this page.", {
      actionLabel: 'Hide on every page',
      onAction: () => {
        prefs?.set(PREF_GUIDE_OFF, '1');
        appApi.toast?.("Kip's page tips are off.", {
          actionLabel: 'Undo',
          onAction: () => {
            prefs?.remove(PREF_GUIDE_OFF);
            guideClosed.delete(page);
            if (current === page) open(page, { keepScroll: true });
          },
        });
      },
    });
  }

  function article(page) {
    const { prev, next } = Docs.neighbours(page.id);
    const guide = guideMarkup(page);
    const hero = page.hero?.showcase && Show?.has(page.hero.showcase)
      ? `<figure class="pk-doc-hero"><div class="pk-doc-demo" data-showcase="${esc(page.hero.showcase)}"></div>${page.hero.caption ? `<figcaption>${inline(page.hero.caption)}</figcaption>` : ''}</figure>`
      : '';
    const sections = page.sections.map((s) => `
      <section class="pk-doc-sec" id="help-sec-${esc(s.id)}" data-sec="${esc(s.id)}">
        <h2>${inline(s.title)}</h2>
        ${s.blocks.map(block).join('')}
      </section>`).join('');
    const draft = page.draft
      ? `<aside class="pk-doc-callout is-note pk-doc-draft"><span class="pk-doc-callout-icon">${icon('pen', 16)}</span><div><strong>This page is being written</strong><p>The full guide for ${esc(page.title)} is on its way.</p></div></aside>`
      : '';
    const related = page.related.map((id) => Docs.get(id)).filter(Boolean);
    return `
      <header class="pk-doc-head${page.id === HOME ? ' is-home' : ''}">
        <div class="pk-doc-kicker">${esc(groupTitle(page.group))}${page.kicker && page.id !== HOME ? ` · ${esc(page.kicker)}` : ''}</div>
        <h1 class="pk-doc-title">${esc(page.title)}</h1>
        <p class="pk-doc-lead">${inline(page.summary)}</p>
        ${guide ? `<div class="pk-doc-head-foot">${openButton(page)}${guide}</div>` : openButton(page)}
      </header>
      ${hero}
      ${sections}
      ${draft}
      ${related.length ? `
        <section class="pk-doc-related" aria-label="Related pages">
          <h2>Keep exploring</h2>
          <div class="pk-doc-related-grid">${related.map((p) => `
            <a href="#" class="pk-doc-related-card" data-doc="${esc(p.id)}"><span class="pk-doc-map-icon">${icon(p.icon, 16)}</span><span><strong>${esc(p.title)}</strong><span>${esc(p.kicker || '')}</span></span></a>`).join('')}
          </div>
        </section>` : ''}
      <nav class="pk-doc-pager" aria-label="Previous and next page">
        ${prev ? `<a href="#" class="pk-doc-pager-link is-prev" data-doc="${esc(prev.id)}"><span>${icon('arrowLeft', 14)} Previous</span><strong>${esc(prev.title)}</strong></a>` : '<span></span>'}
        ${next ? `<a href="#" class="pk-doc-pager-link is-next" data-doc="${esc(next.id)}"><span>Next ${icon('arrowRight', 14)}</span><strong>${esc(next.title)}</strong></a>` : '<span></span>'}
      </nav>`;
  }

  function renderToc(page) {
    const toc = $('help-doc-toc');
    if (!toc) return;
    const secs = page.sections;
    toc.innerHTML = secs.length > 1
      ? `<div class="pk-docs-toc-title">On this page</div>${secs.map((s) => `<a href="#" class="pk-docs-toc-link" data-toc="${esc(s.id)}">${esc(Docs.plain(s.title, fmt))}</a>`).join('')}`
      : '';
  }

  // Narrow windows show the page list as a menu with one section open at a time.
  let openGroup = null;

  function showGroup(title) {
    openGroup = title;
    $('help-doc-nav')?.querySelectorAll('.pk-docs-navgroup').forEach((g) => {
      const on = g.dataset.group === title;
      g.classList.toggle('is-open', on);
      g.querySelector('.pk-docs-navgroup-toggle')?.setAttribute('aria-expanded', String(on));
    });
  }

  function renderNav() {
    const nav = $('help-doc-nav');
    if (!nav) return;
    const groups = Docs.nav();
    nav.innerHTML = groups.map((g) => `
      <div class="pk-docs-navgroup" data-group="${esc(g.title)}">
        <div class="pk-docs-navgroup-title">${esc(g.title)}</div>
        <button type="button" class="pk-docs-navgroup-toggle" data-group-toggle="${esc(g.title)}">${esc(g.title)}</button>
        <div class="pk-docs-navgroup-pages">${g.pages.map((p) => `<a href="#" class="pk-docs-navlink${p.id === current ? ' is-active' : ''}${p.draft ? ' is-draft' : ''}" data-doc="${esc(p.id)}"${p.id === current ? ' aria-current="page"' : ''}>${icon(p.icon, 15)}<span>${esc(p.title)}</span></a>`).join('')}</div>
      </div>`).join('');
    const group = groups.find((g) => g.pages.some((p) => p.id === current));
    showGroup(group?.title || null);
    const label = $('help-menu-label');
    if (label) label.textContent = [group?.title, Docs.get(current)?.title].filter(Boolean).join(' › ');
  }

  const rail = () => $('view-help')?.querySelector('.pk-docs-rail');

  function setMenu(on) {
    rail()?.classList.toggle('is-open', on);
    $('btn-help-menu')?.setAttribute('aria-expanded', String(on));
  }

  function setSearch(on) {
    rail()?.classList.toggle('is-searching', on);
    $('btn-help-search')?.setAttribute('aria-expanded', String(on));
  }

  function closeMenus() {
    setMenu(false);
    setSearch(false);
  }

  function unmountDemos() {
    mounted.forEach((m) => m.destroy());
    mounted = [];
  }

  // A demo pauses by itself while it is off screen or the Help view is hidden.
  function mountDemos(scope) {
    const ctx = { platform, esc, features: appCtx.features };
    if (Show) scope.querySelectorAll('[data-showcase]').forEach((el) => {
      const ctl = Show.mount(el.dataset.showcase, el, ctx);
      if (ctl) mounted.push(ctl);
    });
    if (Sandbox) scope.querySelectorAll('[data-sandbox]').forEach((el) => {
      const ctl = Sandbox.mount(el.dataset.sandbox, el, ctx);
      if (ctl) mounted.push(ctl);
    });
  }

  function watchSections() {
    spy?.disconnect();
    spy = null;
    const toc = $('help-doc-toc');
    const secs = $('help-doc-article')?.querySelectorAll('.pk-doc-sec');
    if (!toc || !secs?.length || typeof IntersectionObserver !== 'function') return;
    const seen = new Map();
    spy = new IntersectionObserver((entries) => {
      entries.forEach((e) => seen.set(e.target.dataset.sec, e.isIntersecting));
      const firstVisible = [...secs].find((s) => seen.get(s.dataset.sec));
      if (!firstVisible) return;
      toc.querySelectorAll('[data-toc]').forEach((a) => a.classList.toggle('is-active', a.dataset.toc === firstVisible.dataset.sec));
    }, { root: $('workspace-scroll'), rootMargin: '-15% 0px -55% 0px' });
    secs.forEach((s) => spy.observe(s));
  }

  function scrollToSection(id, smooth = true) {
    $(`help-sec-${id}`)?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  }

  /** Shows a page, and scrolls to one of its sections when one is named. */
  function open(id, { section = null, keepScroll = false } = {}) {
    const page = Docs.get(id) || Docs.get(HOME);
    current = page.id;
    prefs?.set(PREF_PAGE, current);
    const host = $('help-doc-article');
    if (!host) return;
    unmountDemos();
    host.innerHTML = article(page);
    host.dataset.page = page.id;
    renderNav();
    renderToc(page);
    applyPlatformShortcutLabels();
    refreshAnyAppTags(host);
    mountDemos(host);
    watchSections();
    playGuide();
    if (section) requestAnimationFrame(() => scrollToSection(section, false));
    else if (!keepScroll && !$('view-help')?.classList.contains('hidden')) $('workspace-scroll')?.scrollTo({ top: 0 });
  }

  // ---------------------------------------------------------------- show me
  let spot = null;

  const shown = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden';
  };

  /** A soft ring around the control and a gentle dim of the rest. It never takes a click, and fades by itself. */
  function spotlight(el) {
    spot?.end(true);
    const doc = el.ownerDocument;
    const ring = doc.createElement('div');
    ring.className = 'pk-spot';
    ring.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(ring);
    const pad = 6;
    const radius = (parseFloat(getComputedStyle(el).borderTopLeftRadius) || 8) + pad;
    let raf = 0;
    let timer = 0;
    let done = false;
    const place = () => {
      if (!el.isConnected || !shown(el)) return end();
      const r = el.getBoundingClientRect();
      Object.assign(ring.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`, borderRadius: `${radius}px` });
      raf = requestAnimationFrame(place);
    };
    const onAny = () => end();
    function end(now = false) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      ['pointerdown', 'keydown'].forEach((t) => doc.removeEventListener(t, onAny, true));
      ring.classList.remove('is-on');
      const gone = () => {
        cancelAnimationFrame(raf);
        ring.remove();
      };
      if (now || reducedMotion()) gone();
      else setTimeout(gone, 420);
      if (spot?.ring === ring) spot = null;
    }
    place();
    if (done) return;
    requestAnimationFrame(() => ring.classList.add('is-on'));
    timer = setTimeout(() => end(), 2600);
    ['pointerdown', 'keydown'].forEach((t) => doc.addEventListener(t, onAny, true));
    spot = { ring, end };
  }

  const SHEETS = { pomodoro: () => openPomodoroSheet() };

  /** Opens the feature, waits for the control to be drawn, brings it into view and spotlights it. */
  function showMe(id) {
    const t = showMeTarget(id);
    if (!t) return;
    if (t.view) openFeature(t.view, t.section || null);
    if (t.sheet) SHEETS[t.sheet]?.();
    // Settings shows one section at a time, so the control's section has to be up before it can be found.
    if (t.view === 'settings') pkRoot.PolyKitSettingsLayout?.reveal(document.querySelector(t.selector));
    const since = Date.now();
    const look = () => {
      const el = [...document.querySelectorAll(t.selector)].find(shown);
      if (!el) {
        if (Date.now() - since < 1500) setTimeout(look, 80);
        return;
      }
      const r = el.getBoundingClientRect();
      const inView = r.top >= 56 && r.bottom <= innerHeight - 16;
      if (!inView) el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      // Keyboard users land on the control, unless the feature already put focus somewhere (a sheet's first field).
      const active = document.activeElement;
      const fromDocs = !active || active === document.body || $('view-help')?.contains(active);
      if (fromDocs && el.matches('button, input, select, textarea, a[href]')) el.focus({ preventScroll: true });
      setTimeout(() => spotlight(el), inView || reducedMotion() ? 0 : 420);
    };
    setTimeout(look, 60);
  }

  // ---------------------------------------------------------------- first-run invite
  let invite = null;

  /** After the first sync has said who is signed in and loaded tasks, invite someone new to the docs once. */
  function inviteWhenReady() {
    if (prefs?.get(PREF_INVITE)) return;
    const st = appApi.state || {};
    let waited = 0;
    const wait = () => {
      waited += 400;
      if ((st.settings === null || st.settings === undefined) && waited < 20000) return void setTimeout(wait, 400);
      setTimeout(decide, 1200);
    };
    const decide = () => {
      const verdict = Docs.inviteDecision(prefs?.get(PREF_INVITE), {
        storedKeys: keysAtLaunch,
        signedIn: st.scheduleLinked || (window.PolyKitAddonSlots?.accountProviders?.().length > 0),
        tasks: st.todos?.length,
        decks: st.studyDecks?.length,
        pinned: st.pinnedIds?.length,
      });
      if (verdict === 'existing') prefs?.set(PREF_INVITE, 'existing');
      if (verdict === 'show') whenCalm(0);
    };
    // Never over a sign-in or another sheet: wait until none is open.
    const whenCalm = (tries) => {
      if (st.view === 'help') return void prefs?.set(PREF_INVITE, 'opened');
      if (document.querySelector('.sheet-backdrop:not(.hidden)')) {
        if (tries < 600) setTimeout(() => whenCalm(tries + 1), 1000);
        return;
      }
      showInvite();
    };
    setTimeout(wait, 400);
  }

  function showInvite() {
    prefs?.set(PREF_INVITE, 'shown');
    const card = document.createElement('div');
    card.className = 'pk-docs-invite';
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', 'Welcome to PolyKit');
    card.innerHTML = `
      <div class="pk-docs-invite-kip">${kipSvg('docs_invite_', 'playful')}</div>
      <div class="pk-docs-invite-body">
        <p aria-live="polite"></p>
        <div class="pk-docs-invite-actions">
          <button type="button" class="btn btn-primary btn-sm" data-invite="tour">Take the tour</button>
          <button type="button" class="btn btn-ghost btn-sm" data-invite="later">Not now</button>
        </div>
      </div>`;
    document.body.appendChild(card);
    // The words go in after the card is on the page, so a screen reader announces them (the region is polite).
    requestAnimationFrame(() => requestAnimationFrame(() => {
      card.classList.add('is-in');
      card.querySelector('[aria-live]').innerHTML = '<strong>New here?</strong> Take a two-minute tour of what PolyKit can do.';
    }));
    let returnTo = null; // where focus was before someone tabbed into the card
    card.addEventListener('focusin', (e) => {
      if (!returnTo && e.relatedTarget && !card.contains(e.relatedTarget)) returnTo = e.relatedTarget;
    });
    const close = (choice) => {
      if (invite?.card !== card) return;
      invite = null;
      prefs?.set(PREF_INVITE, choice);
      if (card.contains(document.activeElement) && choice !== 'opened') {
        if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
        else document.activeElement.blur();
      }
      card.classList.remove('is-in');
      setTimeout(() => card.remove(), reducedMotion() ? 0 : 320);
    };
    card.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close('dismissed');
    });
    card.addEventListener('click', (e) => {
      const b = e.target.closest('[data-invite]');
      if (!b) return;
      const hadFocus = card.contains(document.activeElement);
      close(b.dataset.invite === 'tour' ? 'opened' : 'dismissed');
      if (b.dataset.invite === 'tour') {
        open(HOME);
        switchView('help');
        // A keyboard user lands on the welcome page's title rather than nowhere.
        const title = hadFocus ? $('help-doc-article')?.querySelector('.pk-doc-title') : null;
        if (title) {
          title.setAttribute('tabindex', '-1');
          title.focus({ preventScroll: true });
        }
      }
    });
    invite = { card, close };
  }

  // ---------------------------------------------------------------- search
  const query = () => String($('help-search-input')?.value || '').trim();

  function renderSearch() {
    const q = query();
    const list = $('help-search-results');
    const nav = $('help-doc-nav');
    $('btn-help-search-clear')?.classList.toggle('hidden', !q);
    rail()?.classList.toggle('has-query', !!q);
    if (!list || !nav) return;
    if (!q) {
      list.classList.add('hidden');
      nav.classList.remove('hidden');
      list.innerHTML = '';
      return;
    }
    const results = Docs.search(q, fmt).slice(0, 12);
    nav.classList.add('hidden');
    list.classList.remove('hidden');
    list.innerHTML = results.length
      ? `<div class="pk-docs-navgroup-title">${results.length === 1 ? '1 page' : `${results.length} pages`}</div>${results.map((r) => `
        <a href="#" class="pk-docs-result" data-doc="${esc(r.page.id)}"${r.section ? ` data-doc-section="${esc(r.section.id)}"` : ''}>
          <strong>${esc(r.page.title)}${r.section ? ` <span>· ${esc(Docs.plain(r.section.title, fmt))}</span>` : ''}</strong>
          <span>${esc(r.snippet)}</span>
        </a>`).join('')}`
      : `<p class="pk-docs-noresult">Nothing matches "${esc(q)}". Try a feature's name, like Kip, decks or timetable.</p>`;
  }

  function clearSearch() {
    const input = $('help-search-input');
    if (input) input.value = '';
    renderSearch();
  }

  // ---------------------------------------------------------------- wiring
  $('view-help').addEventListener('click', (e) => {
    const link = e.target.closest('[data-doc], [data-doc-link]');
    if (link) {
      e.preventDefault();
      const fromSearch = link.classList.contains('pk-docs-result');
      open(link.dataset.doc || link.dataset.docLink, { section: link.dataset.docSection || null });
      if (fromSearch) clearSearch();
      closeMenus();
      return;
    }
    const groupBtn = e.target.closest('[data-group-toggle]');
    if (groupBtn) {
      const title = groupBtn.dataset.groupToggle;
      showGroup(openGroup === title ? null : title);
      return;
    }
    const toc = e.target.closest('[data-toc]');
    if (toc) {
      e.preventDefault();
      scrollToSection(toc.dataset.toc);
      return;
    }
    const copyBtn = e.target.closest('[data-doc-copy]');
    if (copyBtn) {
      const text = copyBtn.closest('.pk-doc-code')?.querySelector('pre')?.textContent || '';
      navigator.clipboard?.writeText(text).then(
        () => toast('Copied'),
        () => toast('Could not copy'),
      );
      return;
    }
    const opener = e.target.closest('[data-doc-open]');
    if (opener) {
      openFeature(opener.dataset.docOpen, opener.dataset.docSection || null);
      return;
    }
    const launcher = e.target.closest('[data-launch-sp]');
    if (launcher) {
      openSpotlight(launcher.dataset.launchSp);
      return;
    }
    const showme = e.target.closest('[data-showme]');
    if (showme) {
      showMe(showme.dataset.showme);
      return;
    }
    const guideX = e.target.closest('[data-guide-close]');
    if (guideX) {
      closeGuide(guideX.closest('[data-guide]'));
      return;
    }
    const runner = e.target.closest('[data-run]');
    if (runner) RUN[runner.dataset.run]?.();
  });
  $('help-search-input')?.addEventListener('input', renderSearch);
  $('help-search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && query()) {
      e.preventDefault();
      clearSearch();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      $('help-search-results')?.querySelector('.pk-docs-result')?.click();
    }
  });
  $('btn-help-search-clear')?.addEventListener('click', () => {
    clearSearch();
    $('help-search-input')?.focus();
  });

  $('btn-help-menu')?.addEventListener('click', () => {
    const on = !rail()?.classList.contains('is-open');
    closeMenus();
    clearSearch();
    if (on) renderNav();
    setMenu(on);
  });
  $('btn-help-search')?.addEventListener('click', () => {
    const on = !rail()?.classList.contains('is-searching');
    closeMenus();
    setSearch(on);
    if (on) $('help-search-input')?.focus();
    else clearSearch();
  });
  document.addEventListener('click', (e) => {
    // A redrawn button is no longer in the page, so it cannot count as a click outside.
    if (e.target.isConnected && !e.target.closest?.('.pk-docs-rail')) closeMenus();
  });
  $('view-help').addEventListener('keydown', (e) => {
    const bar = rail();
    if (e.key !== 'Escape' || e.defaultPrevented || !bar?.matches('.is-open, .is-searching')) return;
    e.preventDefault();
    const back = bar.classList.contains('is-open') ? $('btn-help-menu') : $('btn-help-search');
    closeMenus();
    back?.focus();
  });

  // The pages quote the current keys: [data-shortcut] labels refresh in applyPlatformShortcutLabels, search reruns.
  Keys?.onChange(() => {
    applyPlatformShortcutLabels();
    refreshAnyAppTags($('help-doc-article'));
    renderSearch();
  });

  appCtx.views.registerView({
    id: 'help',
    onShow: () => {
      // Someone who finds the docs on their own needs no invite to them.
      if (invite) invite.close('opened');
      else if (!prefs?.get(PREF_INVITE)) prefs?.set(PREF_INVITE, 'opened');
      if ($('help-doc-article')?.dataset.page !== current) open(current);
      else {
        applyPlatformShortcutLabels();
        playGuide();
      }
    },
  });
  // Buttons elsewhere in the app can open a docs page: <button data-jump="help" data-help-page="addon-guide">,
  // and a section of it with data-help-section="official". Runs in the capture phase, before the shell
  // switches to Help, so the view opens on that page.
  document.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('[data-help-page]');
    const id = btn?.dataset.helpPage;
    if (!id || !Docs.get(id)) return;
    current = id;
    prefs?.set(PREF_PAGE, current);
    const section = btn.dataset.helpSection || null;
    if (btn.dataset.jump !== 'help') {
      open(id);
      switchView('help');
    }
    // Scroll once Help is on screen (the shell shows it after this handler).
    if (section) setTimeout(() => open(id, { section }), 0);
  }, true);
  open(current);
  inviteWhenReady();

  return {
    /** Opens the docs on a page (and section), e.g. features.help.open('keyboard-shortcuts'). */
    open: (id, opts = {}) => {
      open(id, { ...opts, section: null });
      switchView('help');
      if (opts.section) requestAnimationFrame(() => scrollToSection(opts.section, false));
    },
    current: () => current,
    /** Redraws the rail and the open page after an addon adds pages or sections. */
    refresh: () => {
      if (waitingFor && current === HOME && Docs.get(waitingFor)) current = waitingFor;
      if (waitingFor && Docs.get(waitingFor)) waitingFor = '';
      open(current, { keepScroll: true });
    },
  };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'help', factory, SHOW_ME };
  }
})(typeof window !== 'undefined' ? window : globalThis);
