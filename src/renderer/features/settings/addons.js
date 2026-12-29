// PolyKit renderer feature: Settings → Addons. One row that opens the addon store (features/store) and says what matters
// before going there: updates that wait, an addon in trouble, or what is installed. Addons put their own settings below.
(function attachPolyKitSettingsAddons(pkRoot) {
  'use strict';

  const $ = (id) => pkRoot.document?.getElementById(id);
  const names = (list, max = 4) => list.slice(0, max).join(', ') + (list.length > max ? ` and ${list.length - max} more` : '');
  let wired = false;

  /** The row's words: { main, sub, warn, open, label, badge }. `trouble` gives an addon's first problem, or ''. */
  function describe({ installed = [], updates = [], safeMode = false } = {}, trouble = () => '') {
    const on = installed.filter((a) => a.status === 'active').length;
    const row = { main: 'Add what PolyKit does not have yet', sub: 'Course sites, study tools, themes and more.', warn: false, open: 'discover', label: 'Open Addon Store', badge: installed.length ? `${on} on` : '' };
    if (!installed.length) return row;
    const nameOf = (id) => installed.find((a) => a.id === id)?.name || id;
    row.main = installed.length === 1 ? `${nameOf(installed[0].id)} is ${on ? 'on' : 'off'}` : `${installed.length} addons, ${on} on`;
    row.sub = installed.length === 1 ? '' : names(installed.map((a) => a.name || a.id));
    if (safeMode) return { ...row, main: 'Addons are off for now', sub: 'They come back when PolyKit restarts normally.', warn: true };
    const bad = installed.map((a) => ({ a, says: trouble(a) })).filter((x) => x.says);
    if (bad.length) Object.assign(row, { sub: `${bad[0].a.name || bad[0].a.id}: ${bad[0].says}${bad.length > 1 ? ` (and ${bad.length - 1} more to check)` : ''}`, warn: true });
    if (updates.length) {
      Object.assign(row, { main: updates.length === 1 ? `${nameOf(updates[0].id)} has an update` : `${updates.length} addon updates`, open: 'updates', label: updates.length === 1 ? 'See Update' : 'See Updates' });
      if (!bad.length) row.sub = updates.length === 1 ? `${updates[0].from} to ${updates[0].version}` : names(updates.map((u) => nameOf(u.id)));
    }
    return row;
  }

  function trouble(a) {
    const page = pkRoot.PolyKitAddons?.list?.().find((x) => x.id === a.id);
    return a.error || (page?.status === 'failed' ? `Could not start: ${page.error}` : '') || a.notices?.[0] || pkRoot.PolyKitAddons?.notices?.(a.id)[0] || '';
  }

  function wire() {
    if (wired) return;
    wired = true;
    pkRoot.document.addEventListener('polykit:addons-changed', () => render());
    pkRoot.polykit?.addonStore?.onChange?.(() => render());
  }

  async function render() {
    if (!$('set-addons-card')) return;
    wire();
    const state = await pkRoot.polykit?.addonStore?.state().catch(() => null);
    if (!state?.success) return;
    const row = describe(state, trouble);
    $('set-addons-main').textContent = row.main;
    $('set-addons-sub').textContent = row.sub;
    $('set-addons-sub').classList.toggle('is-warning', row.warn);
    const open = $('btn-set-addons-store');
    open.textContent = row.label;
    open.dataset.storeOpen = row.open;
    $('btn-set-addons-installed').classList.toggle('hidden', !state.installed.length);
    const badge = $('set-addons-badge');
    badge.textContent = row.badge || 'None installed';
    badge.className = `pill ${state.installed.some((a) => a.status === 'active') ? 'pill-submitted' : 'pill-neutral'}`;
  }

  const api = { render, _describe: describe };
  pkRoot.PolyKitSettingsAddons = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
