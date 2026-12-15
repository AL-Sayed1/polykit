// The pages in the sidebar (UMD). People move, remove and re-add them while customizing Today; Today is pinned
// first, and Settings and Help stay in the sidebar's footer. Addon pages are pages like any other. The order is
// kept in this computer's settings, with the ids of pages that are not there right now (an addon that is
// switched off), so a page comes back to its place. Mod+1 to Mod+9 open the first nine pages shown.
(function attachPolyKitSidebarPages(global) {
  'use strict';

  const STORAGE_KEY = 'polykit_sidebar_pages_v1';
  const PINNED = Object.freeze(['dashboard']);
  const PAGE_SELECTOR = '.nav-btn[data-nav]';
  const MAX_SAVED = 200;

  const isId = (id) => typeof id === 'string' && /^[a-z][a-z0-9-]{0,80}$/i.test(id);

  /** A saved arrangement read back safely: { order: [ids], hidden: [ids] }. */
  function cleanSaved(raw) {
    const ids = (list) => (Array.isArray(list) ? [...new Set(list.filter(isId))].slice(0, MAX_SAVED) : []);
    return { order: ids(raw?.order), hidden: ids(raw?.hidden).filter((id) => !PINNED.includes(id)) };
  }

  /**
   * Where each page goes. `ids` are the pages there now, in their default order. Pinned pages come first, then the
   * saved order; a page the saved order does not know (a new addon page) goes after the one before it by default.
   * Returns { order, hidden } with only the ids given.
   */
  function arrange(ids, saved) {
    const present = ids.filter(isId);
    const { order, hidden } = cleanSaved(saved);
    const result = PINNED.filter((id) => present.includes(id));
    for (const id of order) if (present.includes(id) && !result.includes(id)) result.push(id);
    present.forEach((id, i) => {
      if (result.includes(id)) return;
      const before = present.slice(0, i).reverse().find((p) => result.includes(p));
      result.splice(before ? result.indexOf(before) + 1 : result.length, 0, id);
    });
    return { order: result, hidden: result.filter((id) => hidden.includes(id)) };
  }

  /**
   * The arrangement to save after a change: `order` and `hidden` for the pages there now, with the saved ids of
   * pages that are not there right now kept after the page they followed.
   */
  function remember(saved, order, hidden) {
    const prev = cleanSaved(saved);
    const next = [...order];
    prev.order.forEach((id, i) => {
      if (next.includes(id)) return;
      const before = prev.order.slice(0, i).reverse().find((p) => next.includes(p));
      next.splice(before ? next.indexOf(before) + 1 : 0, 0, id);
    });
    const away = prev.hidden.filter((id) => !order.includes(id));
    return cleanSaved({ order: next, hidden: [...away, ...hidden] });
  }

  /** Moves `id` by `delta` places in `order`, never in front of a pinned page. */
  function move(order, id, delta) {
    const from = order.indexOf(id);
    if (from < 0 || PINNED.includes(id)) return order;
    const first = order.filter((p) => PINNED.includes(p)).length;
    const to = Math.max(first, Math.min(order.length - 1, from + delta));
    if (to === from) return order;
    const next = order.filter((p) => p !== id);
    next.splice(to, 0, id);
    return next;
  }

  /**
   * Runs the sidebar's pages. `doc` holds #sidebar-pages; `prefs` is core/prefs.js; `keys` is core/shortcutState.js.
   * `onChange()` runs after any change, so Today's dock can list the removed pages.
   */
  function create({ doc, prefs, keys, shortcuts } = {}) {
    const container = doc?.getElementById('sidebar-pages');
    if (!container) return null;
    const win = doc.defaultView || global;
    const listeners = new Set();
    let saved = cleanSaved(prefs?.getJSON?.(STORAGE_KEY, null));
    let arranging = false;
    let dragging = null;

    const live = doc.createElement('div');
    live.className = 'sr-only';
    live.setAttribute('aria-live', 'polite');
    container.parentNode?.insertBefore(live, container.nextSibling);
    const say = (text) => {
      live.textContent = '';
      win.setTimeout(() => { live.textContent = text; }, 30);
    };

    const buttons = () => [...container.querySelectorAll(`:scope > ${PAGE_SELECTOR}`)];
    const byId = (id) => buttons().find((b) => b.dataset.nav === id) || null;
    const titleOf = (btn) => btn?.dataset.navTitle || btn?.querySelector('.nav-label')?.textContent.trim() || btn?.dataset.nav || '';
    const ids = () => buttons().map((b) => b.dataset.nav);
    const current = () => arrange(ids(), saved);
    const visible = () => { const { order, hidden } = current(); return order.filter((id) => !hidden.includes(id)); };

    /** The shortcut that opens a page now: its number in the sidebar, else keys of its own. */
    function shortcutFor(id) {
      const pos = visible().indexOf(id);
      const count = shortcuts?.PAGE_KEY_COUNT || 9;
      const candidates = [];
      if (pos >= 0 && pos < count) candidates.push(shortcuts?.pageActionId?.(pos + 1) || `nav.page${pos + 1}`);
      candidates.push(`view.${id}`);
      for (const a of shortcuts?.ACTIONS || []) if (a.view === id) candidates.push(a.id);
      return candidates.find((a) => keys?.binding?.(a)) || '';
    }

    function refreshTitles() {
      const { hidden } = current();
      for (const btn of buttons()) {
        const name = titleOf(btn);
        const action = hidden.includes(btn.dataset.nav) ? '' : shortcutFor(btn.dataset.nav);
        const tip = action ? `${name} (${keys.label(action)})` : name;
        btn.title = arranging
          ? (btn.dataset.pinned === 'true' ? `${name} stays first in the sidebar` : `${name}: drag to move, Alt+Up or Alt+Down to move, Delete to remove`)
          : tip;
      }
    }

    function render() {
      const { order, hidden } = current();
      const all = buttons();
      const want = order.map((id) => all.find((b) => b.dataset.nav === id));
      if (want.some((b, i) => b !== all[i])) {
        // Only moves what is out of place, so the observer below sees nothing to do on the next pass.
        want.forEach((btn, i) => {
          const at = container.querySelectorAll(`:scope > ${PAGE_SELECTOR}`)[i];
          if (at !== btn) container.insertBefore(btn, at || null);
        });
      }
      for (const btn of all) {
        const off = hidden.includes(btn.dataset.nav);
        btn.classList.toggle('is-removed', off);
        btn.hidden = off;
        if (!PINNED.includes(btn.dataset.nav)) {
          let remove = btn.querySelector(':scope > .nav-remove');
          if (!remove) {
            remove = doc.createElement('span');
            remove.className = 'nav-remove';
            remove.setAttribute('aria-hidden', 'true');
            remove.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><line x1="6" y1="12" x2="18" y2="12"/></svg>';
            btn.appendChild(remove);
          }
        } else btn.dataset.pinned = 'true';
      }
      refreshTitles();
    }

    function commit(order, hidden, message) {
      saved = remember(saved, order, hidden);
      prefs?.setJSON?.(STORAGE_KEY, saved);
      render();
      if (message) say(message);
      listeners.forEach((fn) => fn());
    }

    function removePage(id) {
      const { order, hidden } = current();
      if (PINNED.includes(id) || !order.includes(id) || hidden.includes(id)) return false;
      const btn = byId(id);
      const next = visible()[visible().indexOf(id) + 1] || visible()[visible().indexOf(id) - 1];
      commit(order, [...hidden, id], `${titleOf(btn)} removed from the sidebar. Add it back from the Sidebar section of the dock.`);
      byId(next)?.focus();
      return true;
    }

    function restorePage(id) {
      const { order, hidden } = current();
      if (!hidden.includes(id)) return false;
      commit(order, hidden.filter((h) => h !== id), `${titleOf(byId(id))} is back in the sidebar.`);
      return true;
    }

    function movePage(id, delta) {
      const { order, hidden } = current();
      // Steps over removed pages, so one press always moves past one page you can see.
      const shown = order.filter((p) => !hidden.includes(p));
      const target = shown[shown.indexOf(id) + delta];
      if (!target || PINNED.includes(target)) return false;
      const next = move(order, id, order.indexOf(target) - order.indexOf(id));
      if (next === order) return false;
      const pos = next.filter((p) => !hidden.includes(p)).indexOf(id) + 1;
      commit(next, hidden, `${titleOf(byId(id))} moved to place ${pos} of ${shown.length}.`);
      byId(id)?.focus();
      return true;
    }

    function reset() {
      saved = { order: [], hidden: [] };
      prefs?.remove?.(STORAGE_KEY);
      render();
      listeners.forEach((fn) => fn());
    }

    function setArranging(on) {
      arranging = Boolean(on);
      container.classList.toggle('is-arranging', arranging);
      container.closest('.sidebar')?.classList.toggle('is-arranging-pages', arranging);
      if (!arranging) dragging?.cancel();
      refreshTitles();
    }

    // While arranging, a page button moves instead of opening its page.
    container.addEventListener('click', (e) => {
      if (!arranging) return;
      const btn = e.target.closest(PAGE_SELECTOR);
      if (!btn || btn.parentNode !== container) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.target.closest('.nav-remove')) removePage(btn.dataset.nav);
    }, true);

    container.addEventListener('keydown', (e) => {
      if (!arranging) return;
      const btn = e.target.closest(PAGE_SELECTOR);
      if (!btn || btn.parentNode !== container) return;
      const id = btn.dataset.nav;
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        if (PINNED.includes(id)) say(`${titleOf(btn)} stays first in the sidebar.`);
        else movePage(id, e.key === 'ArrowUp' ? -1 : 1);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (PINNED.includes(id)) say(`${titleOf(btn)} always stays in the sidebar.`);
        else removePage(id);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault(); // opening a page would end customizing
      }
    });

    // Drag a page up or down. The button follows the pointer; the others make room as it passes them.
    container.addEventListener('pointerdown', (e) => {
      if (!arranging || e.button !== 0) return;
      const btn = e.target.closest(PAGE_SELECTOR);
      if (!btn || btn.parentNode !== container || PINNED.includes(btn.dataset.nav) || e.target.closest('.nav-remove')) return;
      const startY = e.clientY;
      let started = false;
      const finish = (keep) => {
        win.removeEventListener('pointermove', onMove);
        win.removeEventListener('pointerup', onUp);
        win.removeEventListener('pointercancel', onCancel);
        btn.classList.remove('is-dragging');
        btn.style.transform = '';
        const wasDragging = started;
        dragging = null;
        if (!wasDragging) return;
        if (keep) {
          const order = buttons().map((b) => b.dataset.nav);
          const { hidden } = current();
          const pos = order.filter((p) => !hidden.includes(p)).indexOf(btn.dataset.nav) + 1;
          commit(order, hidden, `${titleOf(btn)} moved to place ${pos}.`);
        } else render();
      };
      const onMove = (ev) => {
        if (!started) {
          if (Math.abs(ev.clientY - startY) < 4) return;
          started = true;
          btn.classList.add('is-dragging');
        }
        const shown = buttons().filter((b) => !b.hidden && b !== btn);
        let before = null;
        for (const other of shown) {
          const r = other.getBoundingClientRect();
          if (ev.clientY < r.top + r.height / 2) { before = other; break; }
        }
        // Nothing goes in front of a pinned page.
        const firstFree = shown.find((b) => !PINNED.includes(b.dataset.nav));
        if (before && PINNED.includes(before.dataset.nav)) before = firstFree || null;
        if (btn.nextSibling !== before) container.insertBefore(btn, before);
      };
      const onUp = () => finish(true);
      const onCancel = () => finish(false);
      win.addEventListener('pointermove', onMove);
      win.addEventListener('pointerup', onUp);
      win.addEventListener('pointercancel', onCancel);
      dragging = { cancel: () => finish(false) };
    });

    // Pages that arrive later (addons load after the window) take their saved places.
    if (typeof win.MutationObserver === 'function') {
      new win.MutationObserver(() => {
        if (dragging) return;
        render();
        listeners.forEach((fn) => fn());
      }).observe(container, { childList: true });
    }
    keys?.onChange?.(refreshTitles);
    render();

    return {
      visible,
      order: () => current().order,
      removed: () => current().hidden.map((id) => {
        const btn = byId(id);
        return { id, title: titleOf(btn), icon: btn?.querySelector('.nav-icon svg')?.cloneNode(true) || null };
      }),
      shortcutFor,
      removePage,
      restorePage,
      movePage,
      reset,
      setArranging,
      isArranging: () => arranging,
      refreshTitles,
      onChange(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    };
  }

  let instance = null;
  const api = {
    STORAGE_KEY,
    PINNED,
    arrange,
    remember,
    move,
    cleanSaved,
    create,
    /** The window's sidebar, made on first use. */
    get(doc = global.document) {
      if (!instance && doc) instance = create({ doc, prefs: global.PolyKitPrefs, keys: global.PolyKitShortcutState, shortcuts: global.PolyKitShortcuts });
      return instance;
    },
  };
  global.PolyKitSidebarPages = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
