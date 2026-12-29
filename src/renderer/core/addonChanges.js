// Brings the page in line after an addon was installed, updated, switched or removed (polykit.addonStore.* answers
// { live, page }): a new addon's scripts are loaded into it, and when an addon that already ran here changed, the page
// loads again and comes back to where the person was. Used by the store, Settings and files opened from the computer.
(function attachPolyKitAddonChanges(pkRoot) {
  'use strict';

  const KEY = 'polykit_return_to';
  let appCtx = null;
  /** What a view wants back after the page loaded again: view id -> { save() -> plain data, restore(data) }. */
  const places = new Map();
  /** Something half done that is there on every page, such as a new task being written: the same two functions. */
  const drafts = new Map();

  const session = () => pkRoot.sessionStorage;

  /** Something that a fresh page would end. The change waits until it is over. */
  const busyWith = () => (appCtx?.state?.examTimerId ? 'You have an exam running. Finish it first.' : '');

  function reload(note = '') {
    const view = appCtx?.state?.view || '';
    const scroller = pkRoot.document.getElementById('workspace-scroll');
    session().setItem(KEY, JSON.stringify({ view, note, top: scroller?.scrollTop || 0, data: places.get(view)?.save?.() || null, drafts: [...drafts].map(([name, draft]) => [name, draft.save()]).filter(([, data]) => data) }));
    pkRoot.location.reload();
  }

  /**
   * After changes to addons: [{ id, page }], as polykit.addonStore answered. `note` is said once it is done, also when
   * the page loads again first.
   */
  async function apply(changes, note = '') {
    let again = changes.some((c) => c.page === 'reload');
    for (const c of again ? [] : changes) if (c.page === 'load' && !(await pkRoot.PolyKitAddons.loadOne(c.id))) again = true;
    if (again) {
      reload(note);
      return new Promise(() => {}); // the page is going away
    }
    pkRoot.document.dispatchEvent(new pkRoot.CustomEvent('polykit:addons-changed'));
    if (note) appCtx?.toast?.(note);
    return undefined;
  }

  /** At a start: goes back to where the person was when the page loaded again. False at an ordinary start. */
  function restore() {
    let was = null;
    try {
      was = JSON.parse(session().getItem(KEY) || 'null');
      session().removeItem(KEY);
    } catch {
      return false;
    }
    if (!was) return false;
    if (was.view && appCtx.views.has(was.view)) {
      places.get(was.view)?.restore?.(was.data);
      appCtx.api.switchView(was.view);
      const scroller = pkRoot.document.getElementById('workspace-scroll');
      pkRoot.requestAnimationFrame(() => { if (scroller) scroller.scrollTop = was.top || 0; });
    }
    for (const [name, data] of was.drafts || []) drafts.get(name)?.restore(data);
    if (was.note) appCtx.toast?.(was.note);
    return true;
  }

  pkRoot.PolyKitAddonChanges = {
    attach(ctx) {
      appCtx = ctx;
      // Data from elsewhere waits for a fresh page (main/addonArrivals.js).
      ctx.polykit?.addons?.onLoadData?.((how) => {
        if (busyWith()) return ctx.toast?.(busyWith());
        if (how === 'page') return reload();
        return ctx.toast?.('The new data goes in place when PolyKit restarts.', { actionLabel: 'Restart Now', onAction: () => ctx.polykit.addons.restart(), duration: 10000 });
      });
    },
    apply,
    restore,
    busyWith,
    keepPlace: (view, place) => places.set(view, place),
    keepDraft: (name, draft) => drafts.set(name, draft),
  };
})(typeof window !== 'undefined' ? window : globalThis);
