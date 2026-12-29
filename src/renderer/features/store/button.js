// The Addons button in the sidebar's bottom row, and that row itself. The button opens the store at Discover. When addon
// updates wait or an addon needs the person, it has a mark (a dot, or "!") with the reason in its hint, and opens the
// page that is about it. The words of the row show while all of them fit; otherwise the whole row is icons.
(function attachPolyKitStoreButton(pkRoot) {
  'use strict';

  const TITLE = 'Addon Store';

  /** What waits: { mark: '' | 'update' | 'attention', hint, page }. `failed` are ids of addons that could not start. */
  function news({ installed = [], updates = [], repositories = [], safeMode = false } = {}, failed = []) {
    const nameOf = (id) => installed.find((a) => a.id === id)?.name || id;
    const bad = safeMode ? [] : installed.filter((a) => a.error || (a.enabled !== false && failed.includes(a.id)));
    const said = [];
    if (updates.length) said.push(updates.length === 1 ? `${nameOf(updates[0].id)} has an update` : `${updates.length} addon updates`);
    if (bad.length) said.push(bad.length === 1 ? `${bad[0].name || bad[0].id} needs attention` : `${bad.length} addons need attention`);
    const moved = repositories.find((r) => r.movedTo);
    if (moved) said.push(`${moved.name} has a new owner`);
    const mark = bad.length || moved ? 'attention' : updates.length ? 'update' : '';
    return { mark, hint: said.join(', '), page: updates.length ? 'updates' : bad.length ? 'installed' : moved ? 'repositories' : 'discover' };
  }

  /** Words or icons for a row of buttons: icons as soon as one word would not be whole. */
  function fit(row) {
    row.classList.remove('is-icons');
    row.classList.toggle('is-icons', row.scrollWidth > row.clientWidth);
  }

  const factory = (pkRoot.PolyKitFeatures || require('../../core/features.js')).define('storeButton', function createStoreButtonFeature() {
    const doc = pkRoot.document;
    const button = doc?.querySelector('.footer-icon-btn[data-nav="addons"]');
    const row = button?.closest('.sidebar-footer-actions');
    if (!row) return { draw: async () => {} };

    const mark = button.querySelector('.nav-mark');
    /** Also called once the addons have started: only then is it known which of them could not. */
    async function draw() {
      const state = await pkRoot.polykit?.addonStore?.state().catch(() => null);
      if (!state?.success) return;
      const failed = (pkRoot.PolyKitAddons?.list?.() || []).filter((a) => a.status === 'failed').map((a) => a.id);
      const now = news(state, failed);
      button.dataset.storeOpen = now.page;
      button.title = now.hint || TITLE;
      button.setAttribute('aria-label', now.hint ? `Addons, ${now.hint}` : 'Addons');
      mark.className = `nav-mark${now.mark ? ` is-${now.mark}` : ''}`;
      mark.textContent = now.mark === 'attention' ? '!' : '';
    }
    draw();
    pkRoot.polykit?.addonStore?.onChange?.(draw);
    doc.addEventListener('polykit:addons-changed', draw);

    // The width changes with the sidebar, the words with the theme's letters, which may still be loading.
    const again = () => fit(row);
    again();
    if (typeof pkRoot.ResizeObserver === 'function') new pkRoot.ResizeObserver(() => pkRoot.requestAnimationFrame(again)).observe(row);
    new pkRoot.MutationObserver(again).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-pk-theme', 'data-theme'] });
    doc.fonts?.ready?.then(again);
    doc.fonts?.addEventListener?.('loadingdone', again);
    return { draw };
  });

  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'storeButton', factory, _news: news };
})(typeof window !== 'undefined' ? window : globalThis);
