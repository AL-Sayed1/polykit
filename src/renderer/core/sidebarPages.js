// The pages in the sidebar (UMD). People move, remove and re-add them while customizing Today; Today is pinned
// first, and Settings, Addons and Help stay in the sidebar's footer. Addon pages are pages like any other. The order is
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
    // Keep the initial DOM/insertion order so reset() puts pages back even after render() has moved DOM nodes.
    const defaultOrder = [];
    const recordDefaults = () => {
      for (const btn of buttons()) {
        const id = btn.dataset.nav;
        if (!id || defaultOrder.includes(id)) continue;
        const prevId = btn.previousElementSibling?.dataset?.nav;
        const prevIdx = prevId ? defaultOrder.indexOf(prevId) : -1;
        if (prevIdx >= 0) defaultOrder.splice(prevIdx + 1, 0, id);
        else defaultOrder.push(id);
      }
    };
    const defaultIds = () => {
      recordDefaults();
      const present = new Set(ids());
      return defaultOrder.filter((id) => present.has(id));
    };
    recordDefaults();
    const current = () => arrange(defaultIds(), saved);
    const visible = () => { const { order, hidden } = current(); return order.filter((id) => !hidden.includes(id)); };

    /** The shortcut that opens a page now: its number in the sidebar, else keys of its own. */
    function shortcutFor(id) {
      const pos = visible().indexOf(id);
      const count = shortcuts?.PAGE_KEY_COUNT || 9;
      const candidates = [];
      if (pos >= 0 && pos < count) candidates.push(shortcuts?.pageActionId?.(pos + 1) || `nav.page${pos + 1}`);
      candidates.push(`view.${id}`);
      for (const a of shortcuts?.ACTIONS || []) if (a.view && (a.addonId ? global.PolyKitAddonSlots?.viewFor(a.addonId, a.view) ?? a.view : a.view) === id) candidates.push(a.id);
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
      const before = snapshot();
      commit(next, hidden, `${titleOf(byId(id))} moved to place ${pos} of ${shown.length}.`);
      glideAll(before);
      byId(id)?.focus();
      return true;
    }

    function reset() {
      const before = snapshot();
      saved = { order: [], hidden: [] };
      prefs?.remove?.(STORAGE_KEY);
      render();
      glideAll(before);
      listeners.forEach((fn) => fn());
    }

    function setArranging(on) {
      arranging = Boolean(on);
      container.classList.toggle('is-arranging', arranging);
      container.closest('.sidebar')?.classList.toggle('is-arranging-pages', arranging);
      if (!arranging) {
        dragging?.cancel();
        dragOut();
      }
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

    // ---- dragging: the same feel as moving a card on Today -------------------------------------------------------
    // The page follows the pointer, the others glide aside, a landing slot shows where it will go, and on release it
    // glides into that slot. Escape puts everything back. Dropped on Today's dock it is removed; a removed page can be
    // dragged from the dock back to any place (dragIn / dropIn below).
    const GLIDE_MS = 200;
    const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
    const START_PX = 4;
    const EDGE = 36;
    const reducedMotion = () => Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    let removeZone = null; // (x, y) -> true over the place a dropped page is removed (Today's dock)
    let onRemoveHover = null; // (over) -> the dock shows it will take the page
    const scroller = () => container.closest('.sidebar-nav') || container.parentElement;

    /** Moves `btn` from where it is drawn now (`from`, a rect) to its place, smoothly. */
    function glideIn(btn, from) {
      if (!btn || !from || reducedMotion()) return;
      const to = btn.getBoundingClientRect();
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      btn.animate?.([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: GLIDE_MS, easing: EASE });
    }

    /** Every shown page glides from where it was drawn (`before`: Map id -> rect) to its new place. */
    function glideAll(before) {
      for (const b of buttons()) if (!b.hidden) glideIn(b, before.get(b.dataset.nav));
    }
    const snapshot = () => new Map(buttons().filter((b) => !b.hidden).map((b) => [b.dataset.nav, b.getBoundingClientRect()]));

    /**
     * One drag over the sidebar. `btn` is the page being moved (null for a removed page coming back from the dock,
     * `height` then says how tall it will be). Returns { update(y), target(), finish(), clear() }.
     */
    function layoutSession(btn, height) {
      const others = buttons().filter((b) => !b.hidden && b !== btn);
      const box = scroller();
      const scroll0 = box?.scrollTop || 0;
      const rects = others.map((b) => b.getBoundingClientRect());
      const gap = parseFloat(win.getComputedStyle(container).rowGap) || 0;
      const shown = buttons().filter((b) => !b.hidden);
      const from = btn ? shown.indexOf(btn) : Infinity; // its place among the shown pages
      const h = btn ? btn.getBoundingClientRect().height : height || rects[0]?.height || 32;
      const step = h + gap;
      const pinnedCount = others.filter((b) => PINNED.includes(b.dataset.nav)).length;
      const top0 = container.getBoundingClientRect().top;
      const slot = doc.createElement('div');
      slot.className = 'sidebar-page-landing';
      slot.setAttribute('aria-hidden', 'true');
      slot.style.height = `${h}px`;
      container.appendChild(slot);
      if (!btn) container.style.paddingBottom = `${step}px`; // room for one more page
      for (const b of others) b.style.transition = reducedMotion() ? 'none' : `transform ${GLIDE_MS}ms ${EASE}`;
      let target = Number.isFinite(from) ? from : others.length;
      let away = false; // over the dock: the page will be removed

      // Top of others[i] with the moving page out of the list, in the coordinates the session started with.
      const baseTop = (i) => rects[i].top - (i >= from ? step : 0);

      function place() {
        others.forEach((b, i) => {
          const shift = away ? 0 : (i >= target ? step : 0) - (i >= from ? step : 0);
          b.style.transform = shift ? `translateY(${shift}px)` : '';
        });
        slot.hidden = away;
        if (away) return;
        const n = others.length;
        const top = target < n ? baseTop(target) : n ? baseTop(n - 1) + rects[n - 1].height + gap : top0;
        slot.style.transform = `translateY(${top - top0}px)`;
      }

      function update(y, isAway = false) {
        away = Boolean(isAway);
        const scrolled = (box?.scrollTop || 0) - scroll0;
        const at = y + scrolled;
        let t = 0;
        others.forEach((b, i) => {
          if (at > baseTop(i) + rects[i].height / 2) t = i + 1;
        });
        target = Math.max(pinnedCount, t);
        place();
      }

      function clear() {
        slot.remove();
        container.style.paddingBottom = '';
        for (const b of others) {
          b.style.transition = '';
          b.style.transform = '';
        }
      }

      // Puts the moving page's id at the landing slot: the new order of every page, removed ones included.
      function order(id) {
        const shownIds = others.map((b) => b.dataset.nav);
        shownIds.splice(target, 0, id);
        const all = current().order.filter((p) => p !== id);
        const hidden = current().hidden.filter((p) => p !== id);
        // Removed pages keep their places between the shown ones.
        const out = [];
        let k = 0;
        for (const p of all) {
          if (hidden.includes(p)) out.push(p);
          else out.push(shownIds[k++]);
        }
        while (k < shownIds.length) out.push(shownIds[k++]);
        return out.filter(Boolean);
      }

      place();
      return { update, clear, order, target: () => target, isAway: () => away, slotRect: () => slot.getBoundingClientRect() };
    }

    /** Scrolls the sidebar while the pointer rests near its top or bottom edge. */
    function edgeScroll(getY, onScroll) {
      let frame = 0;
      const box = scroller();
      const tick = () => {
        if (box && box.scrollHeight > box.clientHeight) {
          const r = box.getBoundingClientRect();
          const y = getY();
          const delta = y < r.top + EDGE ? -8 : y > r.bottom - EDGE && y < r.bottom ? 8 : 0;
          const was = box.scrollTop;
          if (delta) box.scrollTop += delta;
          if (box.scrollTop !== was) onScroll?.();
        }
        frame = win.requestAnimationFrame(tick);
      };
      frame = win.requestAnimationFrame(tick);
      return () => win.cancelAnimationFrame(frame);
    }

    /** A small card with the page's name that follows the pointer outside the sidebar (as cards from the dock do). */
    function ghostOf(btn) {
      const ghost = doc.createElement('div');
      ghost.className = 'sidebar-page-ghost';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.textContent = titleOf(btn);
      ghost.hidden = true;
      doc.body.appendChild(ghost);
      return ghost;
    }

    container.addEventListener('pointerdown', (e) => {
      if (!arranging || e.button !== 0 || dragging) return;
      const btn = e.target.closest(PAGE_SELECTOR);
      if (!btn || btn.parentNode !== container || PINNED.includes(btn.dataset.nav) || e.target.closest('.nav-remove')) return;
      const id = btn.dataset.nav;
      const pointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      const box = scroller();
      const scroll0 = box?.scrollTop || 0;
      let x = startX;
      let y = startY;
      let session = null;
      let ghost = null;
      let stopScroll = null;
      let outside = false;

      const end = () => {
        btn.removeEventListener('pointermove', onMove);
        btn.removeEventListener('pointerup', onUp);
        btn.removeEventListener('pointercancel', onCancel);
        doc.removeEventListener('keydown', onKey, true);
        stopScroll?.();
        onRemoveHover?.(false);
        ghost?.remove();
        dragging = null;
      };
      function follow() {
        const scrolled = (box?.scrollTop || 0) - scroll0;
        const side = (box || container).getBoundingClientRect();
        outside = x < side.left - 16 || x > side.right + 16;
        const away = outside && Boolean(removeZone?.(x, y));
        // Inside the sidebar the page moves up and down with the pointer; outside it waits in its place and a small
        // card follows the pointer, to drop on the dock (removed) or anywhere else (nothing changes).
        btn.style.transform = outside ? '' : `translateY(${y - startY + scrolled}px)`;
        btn.classList.toggle('is-leaving', outside);
        ghost.hidden = !outside;
        ghost.classList.toggle('is-removing', away);
        ghost.style.transform = `translate(${x + 12}px, ${y + 12}px)`;
        onRemoveHover?.(away);
        session.update(y, outside);
      }
      function onMove(ev) {
        if (ev.pointerId !== pointerId) return;
        x = ev.clientX;
        y = ev.clientY;
        if (!session) {
          if (Math.hypot(x - startX, y - startY) < START_PX) return;
          session = layoutSession(btn);
          ghost = ghostOf(btn);
          btn.classList.add('is-dragging');
          container.classList.add('is-dragging-page');
          stopScroll = edgeScroll(() => y, follow);
        }
        follow();
      }
      // Everything glides from where it is drawn now to where it belongs after `change`.
      function settle(change) {
        const before = snapshot();
        btn.classList.remove('is-dragging', 'is-leaving');
        container.classList.remove('is-dragging-page');
        btn.style.transform = '';
        const keep = session;
        session = null;
        keep.clear();
        change();
        glideAll(before);
      }
      function onUp(ev) {
        if (ev.pointerId !== pointerId) return;
        const wasOutside = outside;
        const away = wasOutside && Boolean(removeZone?.(ev.clientX, ev.clientY));
        end();
        if (!session) return; // a click
        if (away) {
          settle(() => removePage(id));
          return;
        }
        if (wasOutside) {
          settle(() => render());
          return;
        }
        const next = session.order(id);
        settle(() => {
          const { hidden } = current();
          const pos = next.filter((p) => !hidden.includes(p)).indexOf(id) + 1;
          commit(next, hidden, `${titleOf(btn)} moved to place ${pos}.`);
        });
      }
      function onCancel() {
        end();
        if (!session) return;
        settle(() => render()); // glides back to where it started
      }
      function onKey(ev) {
        if (ev.key !== 'Escape') return;
        ev.preventDefault();
        ev.stopPropagation();
        onCancel();
      }
      try {
        btn.setPointerCapture?.(pointerId);
      } catch {
        // The pointer is already gone; the events on the button still end the drag.
      }
      btn.addEventListener('pointermove', onMove);
      btn.addEventListener('pointerup', onUp);
      btn.addEventListener('pointercancel', onCancel);
      doc.addEventListener('keydown', onKey, true);
      dragging = { cancel: onCancel };
    });

    // A removed page dragged back from Today's dock: dragIn while it moves, dropIn on release, dragOut to stop.
    let incoming = null; // { id, session }
    function isOver(x, y) {
      const r = (scroller() || container).getBoundingClientRect();
      return x >= r.left - 12 && x <= r.right + 24 && y >= r.top - 12 && y <= r.bottom + 12;
    }
    /** Shows where removed page `id` would go with the pointer at (x, y). Returns true over the sidebar. */
    function dragIn(id, x, y) {
      if (!arranging || !current().hidden.includes(id)) return false;
      if (!isOver(x, y)) {
        dragOut();
        return false;
      }
      if (!incoming || incoming.id !== id) {
        dragOut();
        incoming = { id, session: layoutSession(null) };
        container.classList.add('is-dragging-page');
      }
      incoming.session.update(y);
      return true;
    }
    /** Puts removed page `id` back at the landing slot. `from` is where its ghost was (a rect), to glide from there. */
    function dropIn(id, from) {
      if (!incoming || incoming.id !== id) return false;
      const next = incoming.session.order(id);
      const before = snapshot();
      dragOut();
      const { hidden } = current();
      commit(next, hidden.filter((h) => h !== id), `${titleOf(byId(id))} is back in the sidebar.`);
      glideAll(before);
      glideIn(byId(id), from);
      return true;
    }
    function dragOut() {
      if (!incoming) return;
      incoming.session.clear();
      incoming = null;
      container.classList.remove('is-dragging-page');
    }

    // Pages that arrive later (addons load after the window) take their saved places.
    if (typeof win.MutationObserver === 'function') {
      new win.MutationObserver(() => {
        if (dragging || incoming) return;
        render();
        listeners.forEach((fn) => fn());
      }).observe(container, { childList: true });
    }
    keys?.onChange?.(refreshTitles);
    render();
    global.PolyKitPagePreferences?.onTake('sidebar.pages', () => {
      saved = cleanSaved(prefs?.getJSON?.(STORAGE_KEY, null));
      render();
      listeners.forEach((fn) => fn());
    });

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
      dragIn,
      dropIn,
      dragOut,
      /** Where a page dragged out of the sidebar is removed: zone(x, y) -> true, hover(over) shows it. */
      setRemoveZone(zone, hover) {
        removeZone = typeof zone === 'function' ? zone : null;
        onRemoveHover = typeof hover === 'function' ? hover : null;
      },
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
