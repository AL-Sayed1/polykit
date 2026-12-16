// The official addons, each with one Install button. Drawn in Settings → Addons ([data-official-addons-slot]) and at
// the top of Help → Addons (the 'official' help block). Installing downloads the addon's latest release and stages
// it; it starts with PolyKit's next start.
(function attachPolyKitOfficialAddonCard(pkRoot) {
  'use strict';

  const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4"/><circle cx="15.5" cy="11" r="1" fill="currentColor"/><circle cx="17.5" cy="13" r="1" fill="currentColor"/></svg>';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const Official = () => pkRoot.PolyKitOfficialAddons || require('../../../shared/officialAddons');
  const api = () => pkRoot.polykit?.addons;

  function html() {
    const O = Official();
    // The state (installed, waiting for a restart) is filled in once the card is on the page.
    if (pkRoot.document) pkRoot.setTimeout(refresh, 0);
    return O.LIST.map((a) => `<div class="pk-official" data-official-addon="${esc(a.id)}">
  <span class="pk-official-icon">${ICON}</span>
  <div class="pk-official-text">
    <div class="pk-official-title"><strong>${esc(a.name)}</strong><span class="pill pill-submitted">Official addon</span></div>
    <p>${esc(a.summary)}</p>
    <a href="${esc(O.pageUrl(a))}" data-official-page>Source and release notes</a>
  </div>
  <button type="button" class="btn btn-primary" data-official-action="install">Install</button>
  <p class="pk-official-status" role="status" aria-live="polite"></p>
</div>`).join('');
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
    if (!api() || !cards().length) return;
    const res = await api().list().catch(() => null);
    if (!res?.addons) return;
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

  const card = { html, mount, refresh, stateOf };
  pkRoot.PolyKitOfficialAddonCard = card;
  if (pkRoot.document) {
    pkRoot.document.addEventListener('click', (e) => {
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
