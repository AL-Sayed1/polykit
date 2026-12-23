// PolyKit renderer feature: Settings → Addons → the updates row. Check for Updates asks the official list what is
// newer than the installed addons (only when pressed), and Update All downloads and stages every one of them for a
// single restart. An update from the list an addon came from is not reviewed again, unless its addon.json now adds or
// reaches something the installed version did not: then PolyKit asks first (addonReview.js).
(function attachPolyKitAddonUpdates(pkRoot) {
  'use strict';

  const doc = () => pkRoot.document;
  const $ = (id) => doc()?.getElementById(id);
  const api = () => pkRoot.polykit?.addons;
  const Official = () => pkRoot.PolyKitOfficialAddons || require('../../../shared/officialAddons');
  const nameOf = (a) => a.name || a.id;
  const count = (n) => `${n} ${n === 1 ? 'update' : 'updates'}`;

  let wired = false;
  let installed = [];
  // The list as the last fetch gave it (from here or from the catalog popup), or null before the first one.
  let listed = null;
  // What is happening right now, or ''. No button works meanwhile.
  let busy = '';
  let problem = '';

  /** [{ entry, addon }]: each installed addon with the newer version its list offers. */
  function updatesFor(list, offer) {
    if (!offer) return [];
    return list
      .map((entry) => ({ entry, addon: offer.addons.find((a) => a.id === entry.id) }))
      .filter(({ entry, addon }) => addon && Official().hasUpdate(entry, addon, offer.source));
  }

  /** What `next` adds or reaches that the installed version did not. */
  function newFacts(entry, next) {
    const had = new Set((entry.facts || []).map((f) => f.id));
    return (next.facts || []).filter((f) => f.id !== 'none' && !had.has(f.id));
  }

  /** The row's words and buttons. `offer` is null until the first check. */
  function describe(list, offer, { working = '', failed = '' } = {}) {
    const updates = updatesFor(list, offer);
    const waiting = list.filter((a) => a.pendingUpdate).length;
    const state = { main: 'Addon updates', sub: '', bad: false, update: updates.length > 1 ? 'Update All' : updates.length ? 'Update' : '' };
    if (updates.length) state.main = `${count(updates.length)} available`;
    else if (waiting) state.main = `${count(waiting)} ready`;
    else if (offer) state.main = 'No addon updates';
    if (working) return { ...state, sub: working };
    if (failed) return { ...state, sub: failed, bad: true };
    const lines = [];
    if (updates.length) lines.push(updates.map(({ entry, addon }) => `${nameOf(entry)} ${addon.version}`).join(', '));
    if (waiting) lines.push(updates.length ? `${waiting} more ready. Restart PolyKit to finish.` : 'Restart PolyKit to finish.');
    if (offer) {
      // An addon the list does not have was not checked, so the row must not call it up to date.
      const unknown = list.filter((a) => !a.dev && !a.pendingInstall && !offer.addons.some((x) => x.id === a.id)).map(nameOf);
      if (offer.missing?.length) lines.push('Part of the list could not be reached. Try again later.');
      if (unknown.length) lines.push(`Not on the official list, so not checked: ${unknown.join(', ')}.`);
      if (!lines.length) lines.push('You have the newest versions.');
    } else if (!waiting) lines.push('See if the official addons you use have newer versions.');
    return { ...state, sub: lines.join(updates.length ? ' · ' : ' ') };
  }

  function draw() {
    const row = $('set-addons-updates');
    if (!row) return;
    row.classList.toggle('hidden', !installed.length);
    const state = describe(installed, listed, { working: busy, failed: problem });
    $('set-addons-updates-main').textContent = state.main;
    const sub = $('set-addons-updates-sub');
    if (sub.textContent !== state.sub) sub.textContent = state.sub;
    sub.classList.toggle('is-bad', state.bad);
    $('btn-set-addons-check').disabled = Boolean(busy);
    const all = $('btn-set-addons-update');
    all.classList.toggle('hidden', !state.update);
    all.disabled = Boolean(busy);
    if (state.update) all.textContent = state.update;
  }

  const say = (text) => {
    busy = text;
    draw();
  };

  async function check() {
    if (busy) return;
    problem = '';
    say('Checking for updates…');
    const res = await pkRoot.PolyKitOfficialAddonCard.fetchList();
    if (!res.success) problem = res.message;
    say('');
  }

  async function updateAll() {
    const updates = updatesFor(installed, listed);
    if (busy || !updates.length) return;
    const source = listed.source.id;
    const failed = (err) => ({ success: false, message: err?.message });
    const problems = [];
    const ready = [];
    problem = '';
    try {
      for (const [i, { entry, addon }] of updates.entries()) {
        say(`Downloading ${nameOf(entry)} ${addon.version}${updates.length > 1 ? ` (${i + 1} of ${updates.length})` : ''}…`);
        const res = await api().fetchListed(source, entry.id).catch(failed);
        if (res?.success) ready.push({ id: entry.id, addon: res.addon, added: newFacts(entry, res.addon) });
        else problems.push(`${nameOf(entry)}: ${res?.message || 'Could not download it.'}`);
      }
      const asking = ready.filter((r) => r.added.length);
      let agreed = true;
      if (asking.length) {
        say('Waiting for your answer…');
        agreed = await pkRoot.PolyKitAddonReview.openUpdates(asking);
      }
      for (const r of ready) {
        if (r.added.length && !agreed) continue;
        const res = await api().installListed(source, r.id).catch(failed);
        if (!res?.success) problems.push(`${r.addon.name}: ${res?.message || 'Could not install it.'}`);
      }
    } finally {
      problem = problems.join(' ');
      busy = '';
      // Settings and the catalog read the installed addons again, and render() below draws this row.
      doc().dispatchEvent(new pkRoot.CustomEvent('polykit:addons-changed'));
    }
  }

  function wire() {
    if (wired || !$('set-addons-updates')) return;
    wired = true;
    $('btn-set-addons-check').addEventListener('click', check);
    $('btn-set-addons-update').addEventListener('click', updateAll);
  }

  pkRoot.PolyKitAddonUpdates = {
    /** Draws the row for the addons Settings just listed. */
    render(list) {
      wire();
      installed = list;
      draw();
    },
    /** The official list was fetched, here or by the catalog popup. */
    setList(res) {
      listed = res;
      problem = '';
      draw();
    },
    _describe: describe,
    _newFacts: newFacts,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitAddonUpdates;
})(typeof window !== 'undefined' ? window : globalThis);
