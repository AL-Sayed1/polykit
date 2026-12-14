// PolyKit renderer feature: the "Manage…" popups in Settings. A list that can grow without limit (classes,
// addons, calendar feeds, offline subjects) lives in a popup like Keyboard Shortcuts, so the Settings page
// keeps a one-line summary and a button. Each popup takes the list's existing container out of the page and
// holds it, so whatever already draws that list keeps drawing it by id.
(function attachPolyKitManageSheet(pkRoot) {
  'use strict';

  const doc = () => pkRoot.document;
  const sheets = new Map();

  /** The popup on top: the last one opened that is still showing, or a confirm drawn above it. */
  function topmost() {
    const open = [...doc().querySelectorAll('.sheet-backdrop:not(.hidden), .pk-sheet-backdrop')];
    return open[open.length - 1] || null;
  }

  /**
   * create({ id, title, sub, body: [nodes], actions: [nodes], filter: { placeholder, rows } })
   *   body     nodes moved into the popup (usually the list's existing container)
   *   actions  nodes for the footer's left side (Add, Import…); Done is always on the right
   *   filter   shows a search box when the list holds more than `min` rows (default 6); `rows` is a CSS
   *            selector for one row, matched against its text
   */
  function create({ id, title, sub = '', body = [], actions = [], filter = null, onOpen = null, onClose = null }) {
    if (sheets.has(id)) return sheets.get(id);
    const backdrop = doc().createElement('div');
    backdrop.className = 'sheet-backdrop pk-manage hidden';
    backdrop.id = id;
    backdrop.innerHTML = `
      <div class="sheet pk-manage-sheet" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="${id}-title">
        <div class="pk-manage-head">
          <div class="pk-manage-intro">
            <h2 class="pk-manage-title" id="${id}-title"></h2>
            <div class="pk-manage-sub"></div>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-manage-close aria-label="Close">×</button>
        </div>
        <input type="search" class="input pk-manage-filter hidden" autocomplete="off" />
        <div class="pk-manage-body"></div>
        <div class="pk-manage-none hidden">Nothing matches that search.</div>
        <div class="pk-manage-foot">
          <div class="pk-manage-actions"></div>
          <button type="button" class="btn btn-primary btn-sm" data-manage-close>Done</button>
        </div>
      </div>`;
    doc().body.append(backdrop);
    const q = (s) => backdrop.querySelector(s);
    q('.pk-manage-title').textContent = title;
    q('.pk-manage-sub').textContent = sub;
    q('.pk-manage-sub').classList.toggle('hidden', !sub);
    q('.pk-manage-body').append(...body.filter(Boolean));
    q('.pk-manage-actions').append(...actions.filter(Boolean));
    const search = q('.pk-manage-filter');
    if (filter) {
      search.placeholder = filter.placeholder || 'Search…';
      search.setAttribute('aria-label', filter.placeholder || 'Search');
    }
    let opener = null;

    const isOpen = () => !backdrop.classList.contains('hidden');

    /** Shows the search box once the list is long, and hides the rows that do not match it. */
    function refresh() {
      if (!filter) return;
      const rows = [...q('.pk-manage-body').querySelectorAll(filter.rows)];
      const long = rows.length > (filter.min ?? 6);
      search.classList.toggle('hidden', !long);
      if (!long && search.value) search.value = '';
      const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      let shown = 0;
      for (const row of rows) {
        const text = row.textContent.toLowerCase();
        const match = words.every((w) => text.includes(w));
        row.classList.toggle('hidden', !match);
        if (match) shown += 1;
      }
      q('.pk-manage-none').classList.toggle('hidden', !(words.length && rows.length && !shown));
    }

    function onKey(e) {
      if (topmost() !== backdrop) return; // a confirm or a class dialog is on top and handles its own keys
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (search.value) {
        search.value = '';
        refresh();
      } else close();
    }

    function open() {
      if (isOpen()) return refresh();
      opener = doc().activeElement;
      search.value = '';
      backdrop.classList.remove('hidden');
      doc().addEventListener('keydown', onKey, true);
      onOpen?.();
      refresh();
      // The search box takes focus when it shows; otherwise the popup itself does, so no row button opens
      // already outlined and Tab still starts inside the popup.
      (!search.classList.contains('hidden') ? search : q('.pk-manage-sheet'))?.focus();
    }

    function close() {
      if (!isOpen()) return;
      doc().removeEventListener('keydown', onKey, true);
      backdrop.classList.add('hidden');
      onClose?.();
      opener?.focus?.();
    }

    search.addEventListener('input', refresh);
    backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === backdrop) close();
    });
    backdrop.addEventListener('click', (e) => {
      if (e.target.closest('[data-manage-close]')) close();
    });
    // The list redraws itself; keep the search applied to whatever it draws.
    if (filter) new pkRoot.MutationObserver(() => isOpen() && refresh()).observe(q('.pk-manage-body'), { childList: true, subtree: true });

    const sheet = { open, close, refresh, isOpen, el: backdrop };
    sheets.set(id, sheet);
    return sheet;
  }

  pkRoot.PolyKitManageSheet = { create, get: (id) => sheets.get(id) || null };
})(typeof window !== 'undefined' ? window : globalThis);
