// The official addons. Settings → Addons ([data-official-addons-slot]) and the top of Help → Addons (the 'official'
// help block) show one row that opens the catalog: search, categories and one Install button each. Installing
// downloads the addon's latest release and stages it; it starts with PolyKit's next start.
(function attachPolyKitOfficialAddonCard(pkRoot) {
  'use strict';

  const svg = (paths) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICONS = {
    'chemistry-lab': '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M7.5 15h9"/>',
    'graph-sketch': '<path d="M4 4v16h16M7 15c3 0 3-7 6-7s3 4 6 2"/>',
    coderunner: '<path d="m8 8-4 4 4 4m8-8 4 4-4 4M13.5 6l-3 12"/>',
    'circuit-bench': '<path d="M7 6h4a6 6 0 0 1 0 12H7zM3 9h4M3 15h4M17 12h4"/>',
    atlas: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    'study-essentials': '<rect x="3" y="4" width="7" height="6" rx="1.5"/><rect x="14" y="14" width="7" height="6" rx="1.5"/><path d="M10 7h7v7"/>',
    'kip-arcade': '<rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4"/><circle cx="15.5" cy="11" r="1" fill="currentColor"/><circle cx="17.5" cy="13" r="1" fill="currentColor"/>',
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const Official = () => pkRoot.PolyKitOfficialAddons || require('../../../shared/officialAddons');
  const api = () => pkRoot.polykit?.addons;
  let catalog = null;
  let category = '';

  /** The one row Settings and Help show; the addons themselves are in the popup it opens. */
  function html() {
    // The count of installed ones is filled in once the row is on the page.
    if (pkRoot.document) pkRoot.setTimeout(refresh, 0);
    return `<div class="pk-summary-row">
  <div class="pk-summary-text">
    <span class="pk-summary-main">Official addons</span>
    <span class="pk-summary-sub" data-official-count>${Official().LIST.length} to choose from</span>
  </div>
  <button type="button" class="btn btn-primary btn-sm" data-official-browse aria-haspopup="dialog">Browse Addons…</button>
</div>`;
  }

  function cardHtml(a) {
    const O = Official();
    return `<div class="pk-official" data-official-addon="${esc(a.id)}">
  <span class="pk-official-icon">${svg(ICONS[a.id] || ICONS['study-essentials'])}</span>
  <div class="pk-official-text">
    <div class="pk-official-title"><strong>${esc(a.name)}</strong><span class="pill pill-neutral">${esc(a.category)}</span></div>
    <p>${esc(a.summary)}</p>
    <a href="${esc(O.pageUrl(a))}" data-official-page>Source and release notes</a>
  </div>
  <button type="button" class="btn btn-primary btn-sm" data-official-action="install">Install</button>
  <p class="pk-official-status" role="status" aria-live="polite"></p>
</div>`;
  }

  function catalogHtml() {
    const O = Official();
    // Only categories with an addon are offered, so no choice leads to an empty list.
    const options = ['', ...O.CATEGORIES].map((c) => ({ c, count: O.LIST.filter((a) => O.matches(a, c)).length }))
      .filter((o) => o.count)
      .map(({ c, count }) => `<button type="button" class="spotlight-filter-opt${c ? '' : ' active'}" role="menuitemradio" aria-checked="${!c}" data-official-category="${esc(c)}"><span class="spotlight-filter-title">${esc(c || 'All addons')}</span><span class="pk-official-count">${count}</span></button>`);
    return `<div class="pk-official-tools">
  <input type="search" class="input pk-official-search" placeholder="Search addons…" aria-label="Search addons" autocomplete="off" />
  <div class="spotlight-filter-anchor">
    <button type="button" class="btn btn-xs spotlight-filter-btn" data-official-filter aria-haspopup="menu" aria-expanded="false">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
      <span data-official-filter-label>Filter</span>
    </button>
    <div class="spotlight-filter-menu pk-official-menu hidden" role="menu">${options.join('')}</div>
  </div>
</div>
<div class="pk-official-list">${O.LIST.map(cardHtml).join('')}</div>
<div class="pk-manage-none hidden">Nothing matches that search.</div>`;
  }

  const menu = () => catalog.body.querySelector('.pk-official-menu');
  function setMenu(open) {
    menu().classList.toggle('hidden', !open);
    catalog.body.querySelector('[data-official-filter]').setAttribute('aria-expanded', String(open));
  }

  function choose(option) {
    category = option.dataset.officialCategory;
    for (const b of menu().children) {
      b.classList.toggle('active', b === option);
      b.setAttribute('aria-checked', String(b === option));
    }
    catalog.body.querySelector('[data-official-filter-label]').textContent = category || 'Filter';
    catalog.body.querySelector('[data-official-filter]').classList.toggle('is-active', Boolean(category));
    setMenu(false);
    filter();
  }

  function filter() {
    const O = Official();
    const query = catalog.body.querySelector('.pk-official-search').value;
    let shown = 0;
    for (const card of catalog.body.querySelectorAll('[data-official-addon]')) {
      const match = O.matches(O.find(card.dataset.officialAddon), category, query);
      card.classList.toggle('hidden', !match);
      if (match) shown += 1;
    }
    catalog.body.querySelector('.pk-manage-none').classList.toggle('hidden', shown > 0);
  }

  function browse() {
    if (!catalog) {
      const body = pkRoot.document.createElement('div');
      body.className = 'pk-official-catalog';
      body.innerHTML = catalogHtml();
      const sheet = pkRoot.PolyKitManageSheet?.create({
        id: 'official-addons-sheet',
        title: 'Official addons',
        sub: 'Made for PolyKit. An addon starts after PolyKit restarts.',
        body: [body],
      });
      if (!sheet) return;
      catalog = { body, sheet };
      body.addEventListener('input', filter);
      sheet.el.addEventListener('click', (e) => {
        const option = e.target.closest('[data-official-category]');
        if (option) return choose(option);
        const toggle = e.target.closest('[data-official-filter]');
        setMenu(Boolean(toggle) && menu().classList.contains('hidden'));
      });
      // Escape closes the menu before the popup: the window hears it ahead of the popup's own handler.
      pkRoot.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !sheet.isOpen() || menu().classList.contains('hidden')) return;
        e.preventDefault();
        e.stopPropagation();
        setMenu(false);
      }, true);
    }
    setMenu(false);
    catalog.sheet.open();
    refresh();
  }

  /** The button and line for one addon, from what addons:list says about it. */
  function stateOf(entry) {
    if (!entry) return { action: 'install', label: 'Install' };
    if (entry.pendingInstall || entry.pendingUpdate) return { action: 'restart', label: 'Restart PolyKit', status: 'Ready. It starts the next time PolyKit does.' };
    if (entry.status === 'error' || entry.status === 'incompatible') return { action: 'install', label: 'Install Latest Version', status: entry.error || 'The installed copy could not start.' };
    return { action: '', label: 'Installed', status: entry.enabled === false ? 'Installed and switched off.' : '' };
  }

  function draw(card, state, tone = '') {
    const btn = card.querySelector('[data-official-action]');
    btn.dataset.officialAction = state.action;
    btn.textContent = state.label;
    btn.disabled = !state.action;
    const line = card.querySelector('.pk-official-status');
    line.textContent = state.status || '';
    line.dataset.tone = tone;
  }

  const cards = () => [...(pkRoot.document?.querySelectorAll('[data-official-addon]') || [])];

  async function refresh() {
    const counts = [...(pkRoot.document?.querySelectorAll('[data-official-count]') || [])];
    if (!api() || !(cards().length || counts.length)) return;
    const res = await api().list().catch(() => null);
    if (!res?.addons) return;
    const { LIST } = Official();
    const installed = LIST.filter((o) => res.addons.some((a) => a.id === o.id)).length;
    for (const line of counts) line.textContent = installed ? `${installed} of ${LIST.length} installed` : `${LIST.length} to choose from`;
    for (const card of cards()) draw(card, stateOf(res.addons.find((a) => a.id === card.dataset.officialAddon)));
  }

  async function run(btn) {
    const card = btn.closest('[data-official-addon]');
    if (!api()) return draw(card, { action: 'install', label: 'Install', status: 'Open PolyKit to install it.' }, 'bad');
    if (btn.dataset.officialAction === 'restart') return api().restart();
    draw(card, { action: '', label: 'Installing…' });
    const res = await api().installOfficial(card.dataset.officialAddon).catch((err) => ({ success: false, message: err?.message }));
    if (!res?.success) return draw(card, { action: 'install', label: 'Try Again', status: res?.message || 'Could not install it.' }, 'bad');
    await refresh();
    pkRoot.document.dispatchEvent(new pkRoot.CustomEvent('polykit:addons-changed'));
  }

  function mount(root) {
    for (const slot of (root || pkRoot.document)?.querySelectorAll?.('[data-official-addons-slot]') || []) {
      if (!slot.firstElementChild) slot.innerHTML = html();
    }
  }

  const card = { html, mount, refresh, stateOf, browse };
  pkRoot.PolyKitOfficialAddonCard = card;
  if (pkRoot.document) {
    pkRoot.document.addEventListener('click', (e) => {
      if (e.target?.closest?.('[data-official-browse]')) browse();
      const btn = e.target?.closest?.('[data-official-action]');
      if (btn && !btn.disabled) run(btn);
      const link = e.target?.closest?.('[data-official-page]');
      if (link) {
        e.preventDefault();
        pkRoot.polykit?.window?.openExternal?.(link.getAttribute('href'));
      }
    });
    mount();
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = card;
})(typeof window !== 'undefined' ? window : globalThis);
