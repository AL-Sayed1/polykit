// The official addons. Settings → Addons ([data-official-addons-slot]) and the top of Help → Addons (the 'official'
// help block) show one row that opens the catalog: search, categories and one Install or Update button each. The list is
// fetched each time the catalog is opened or updates are checked (addonUpdates.js), never before, and holds only what
// this PolyKit can run, so an update that needs a newer PolyKit is not offered. Installing downloads the addon's latest release and stages it; it starts with
// PolyKit's next start.
(function attachPolyKitOfficialAddonCard(pkRoot) {
  'use strict';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const Official = () => pkRoot.PolyKitOfficialAddons || require('../../../shared/officialAddons');
  const api = () => pkRoot.polykit?.addons;
  let catalog = null;
  let category = '';
  // The Installed choice in the same menu, and the ids it shows (from addons:list, so it follows installs).
  let onlyInstalled = false;
  let installedIds = new Set();
  let pendingCategory = '';
  // What the last fetch gave: null until the catalog has been opened or updates were checked.
  let listed = null;

  /** The one row Settings and Help show; the addons themselves are in the popup it opens. */
  function html() {
    // The count of installed ones is filled in once the row is on the page.
    if (pkRoot.document) pkRoot.setTimeout(refresh, 0);
    return `<div class="pk-summary-row">
  <div class="pk-summary-text">
    <span class="pk-summary-main">Official addons</span>
    <span class="pk-summary-sub" data-official-count>See what you can add</span>
  </div>
  <button type="button" class="btn btn-primary btn-sm" data-official-browse aria-haspopup="dialog">Browse Addons…</button>
</div>`;
  }

  function cardHtml(a) {
    return `<div class="pk-official" data-official-addon="${esc(a.id)}">
  ${a.logo ? `<img class="pk-official-icon" src="${esc(a.logo)}" alt="" width="44" height="44" />` : '<span class="pk-official-icon"></span>'}
  <div class="pk-official-text">
    <div class="pk-official-title"><strong>${esc(a.name)}</strong><span class="pill pill-neutral">${esc(a.category)}</span></div>
    <p>${esc(a.summary)}</p>
    <details class="pk-official-facts"><summary>What it adds</summary><ul>${a.facts.map((f) => `<li>${esc(f.title)}${f.detail ? `: ${esc(f.detail)}` : ''}</li>`).join('')}</ul></details>
    ${a.homepage ? `<a href="${esc(a.homepage)}" data-official-page>Source and release notes</a>` : ''}
  </div>
  <button type="button" class="btn btn-primary btn-sm" data-official-action="install">Install</button>
  <p class="pk-official-status" role="status" aria-live="polite"></p>
</div>`;
  }

  function catalogHtml({ categories, addons }) {
    const O = Official();
    // Only choices with an addon are offered, so none leads to an empty list; refresh() counts and shows Installed.
    const options = ['', ...categories].map((c) => ({ c, count: addons.filter((a) => O.matches(a, c)).length }))
      .filter((o) => o.count)
      .map(({ c, count }) => `<button type="button" class="spotlight-filter-opt${c ? '' : ' active'}" role="menuitemradio" aria-checked="${!c}" data-official-category="${esc(c)}"><span class="spotlight-filter-title">${esc(c || 'All addons')}</span><span class="pk-official-count">${count}</span></button>`);
    options.splice(1, 0, '<button type="button" class="spotlight-filter-opt hidden" role="menuitemradio" aria-checked="false" data-official-installed><span class="spotlight-filter-title">Installed</span><span class="pk-official-count"></span></button>');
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
<div class="pk-official-list">${addons.map(cardHtml).join('')}</div>
<div class="pk-manage-none hidden">${addons.length ? 'Nothing matches that search.' : 'No official addons for this version of PolyKit yet.'}</div>`;
  }

  /** Asks for the list now. The rows on the page and the updates row then show what it says. */
  async function fetchList() {
    const res = api()
      ? await api().catalog().catch((err) => ({ success: false, message: err?.message }))
      : { success: false, message: 'Open PolyKit to see them.' };
    if (!res?.success) return { success: false, message: res?.message || 'Could not load the addon list.' };
    listed = res;
    pkRoot.PolyKitAddonUpdates?.setList(res);
    await refresh();
    return res;
  }

  /** Fetches the list and draws it in the popup; a failure offers another try. */
  async function load() {
    const { body } = catalog;
    body.innerHTML = '<p class="pk-official-status" role="status">Loading addons…</p>';
    const res = await fetchList();
    if (!res.success) {
      body.innerHTML = `<p class="pk-official-status" role="status" data-tone="bad">${esc(res.message)}</p>
<button type="button" class="btn btn-sm" data-official-retry>Try Again</button>`;
      return;
    }
    category = '';
    onlyInstalled = false;
    body.innerHTML = catalogHtml(res);
    if (pendingCategory) {
      const want = pendingCategory.toLowerCase();
      pendingCategory = '';
      const opts = [...(menu()?.querySelectorAll('[data-official-category]') || [])];
      const matched = opts.find((o) => String(o.dataset.officialCategory || '').toLowerCase() === want);
      if (matched) {
        choose(matched);
        await refresh();
        return;
      }
    }
    filter();
    await refresh();
  }

  const menu = () => catalog.body.querySelector('.pk-official-menu');
  function setMenu(open) {
    if (!menu()) return;
    menu().classList.toggle('hidden', !open);
    catalog.body.querySelector('[data-official-filter]').setAttribute('aria-expanded', String(open));
  }

  function choose(option) {
    category = option.dataset.officialCategory || '';
    onlyInstalled = 'officialInstalled' in option.dataset;
    for (const b of menu().children) {
      b.classList.toggle('active', b === option);
      b.setAttribute('aria-checked', String(b === option));
    }
    catalog.body.querySelector('[data-official-filter-label]').textContent = onlyInstalled ? 'Installed' : category || 'Filter';
    catalog.body.querySelector('[data-official-filter]').classList.toggle('is-active', Boolean(category) || onlyInstalled);
    setMenu(false);
    filter();
  }

  function filter() {
    const O = Official();
    const search = catalog.body.querySelector('.pk-official-search');
    if (!search) return;
    const query = search.value;
    let shown = 0;
    for (const card of catalog.body.querySelectorAll('[data-official-addon]')) {
      const id = card.dataset.officialAddon;
      const match = O.matches(listed.addons.find((a) => a.id === id), category, query) && (!onlyInstalled || installedIds.has(id));
      card.classList.toggle('hidden', !match);
      if (match) shown += 1;
    }
    catalog.body.querySelector('.pk-manage-none').classList.toggle('hidden', shown > 0);
  }

  function browse(opts = {}) {
    pendingCategory = String(opts?.category || '').trim();
    if (!catalog) {
      const body = pkRoot.document.createElement('div');
      body.className = 'pk-official-catalog';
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
        if (e.target.closest('[data-official-retry]')) return load();
        const option = e.target.closest('[data-official-category], [data-official-installed]');
        if (option) return choose(option);
        const toggle = e.target.closest('[data-official-filter]');
        setMenu(Boolean(toggle) && menu().classList.contains('hidden'));
      });
      // Escape closes the menu before the popup: the window hears it ahead of the popup's own handler.
      pkRoot.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !sheet.isOpen() || !menu() || menu().classList.contains('hidden')) return;
        e.preventDefault();
        e.stopPropagation();
        setMenu(false);
      }, true);
    }
    catalog.sheet.open();
    load();
  }

  /** The button and line for one addon, from what addons:list says about it and what the catalog offers. */
  function stateOf(entry, addon, source) {
    if (!entry) return { action: 'install', label: 'Install' };
    if (entry.pendingInstall || entry.pendingUpdate) return { action: 'restart', label: 'Restart PolyKit', status: 'Ready. It starts the next time PolyKit does.' };
    if (entry.status === 'error' || entry.status === 'incompatible') return { action: 'install', label: 'Install Latest Version', status: entry.error || 'The installed copy could not start.' };
    if (Official().hasUpdate(entry, addon, source)) return { action: 'install', label: 'Update', status: `Version ${addon.version} is out. You have ${entry.version}.` };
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
    if (!api() || !listed || !(cards().length || counts.length)) return;
    const res = await api().list().catch(() => null);
    if (!res?.addons) return;
    const total = listed.addons.length;
    const own = (id) => res.addons.find((a) => a.id === id);
    installedIds = new Set(listed.addons.filter((o) => own(o.id)).map((o) => o.id));
    const installed = installedIds.size;
    const choice = catalog?.body.querySelector('[data-official-installed]');
    if (choice) {
      choice.classList.toggle('hidden', !installed);
      choice.querySelector('.pk-official-count').textContent = installed;
      if (onlyInstalled) filter();
    }
    const updates = listed.addons.filter((o) => Official().hasUpdate(own(o.id), o, listed.source)).length;
    const summary = installed ? `${installed} of ${total} installed` : `${total} to choose from`;
    const extra = updates ? `, ${updates} ${updates === 1 ? 'update' : 'updates'} available` : '';
    for (const line of counts) line.textContent = summary + extra;
    for (const card of cards()) {
      const id = card.dataset.officialAddon;
      draw(card, stateOf(own(id), listed.addons.find((a) => a.id === id), listed.source));
    }
  }

  async function run(btn) {
    const card = btn.closest('[data-official-addon]');
    if (!api()) return draw(card, { action: 'install', label: 'Install', status: 'Open PolyKit to install it.' }, 'bad');
    if (btn.dataset.officialAction === 'restart') return api().restart();
    draw(card, { action: '', label: 'Downloading…' });
    const id = card.dataset.officialAddon;
    const failed = (err) => ({ success: false, message: err?.message });
    const about = await api().fetchListed(listed.source.id, id).catch(failed);
    if (!about?.success) return draw(card, { action: 'install', label: 'Try Again', status: about?.message || 'Could not download it.' }, 'bad');
    if (!(await pkRoot.PolyKitAddonReview?.open(about.addon))) return refresh().then(() => btn.disabled && draw(card, { action: 'install', label: 'Install' }));
    draw(card, { action: '', label: 'Installing…' });
    const res = await api().installListed(listed.source.id, id).catch(failed);
    if (!res?.success) return draw(card, { action: 'install', label: 'Try Again', status: res?.message || 'Could not install it.' }, 'bad');
    await refresh();
    pkRoot.document.dispatchEvent(new pkRoot.CustomEvent('polykit:addons-changed'));
  }

  function mount(root) {
    for (const slot of (root || pkRoot.document)?.querySelectorAll?.('[data-official-addons-slot]') || []) {
      if (!slot.firstElementChild) slot.innerHTML = html();
    }
  }

  const card = { html, mount, refresh, stateOf, browse, fetchList };
  pkRoot.PolyKitOfficialAddonCard = card;
  if (pkRoot.document) {
    pkRoot.document.addEventListener('click', (e) => {
      const catBtn = e.target?.closest?.('[data-official-browse-category]');
      if (catBtn) return browse({ category: catBtn.dataset.officialBrowseCategory || '' });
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
