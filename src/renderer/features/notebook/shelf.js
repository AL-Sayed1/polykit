// PolyKit renderer feature: favourite notes and the pages opened last, above the sidebar tree. Kept on this device.
(function attachPolyKitFeatureNotebookShelf(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const PREFS = { favourites: 'polykit_notes_favourites', recent: 'polykit_notes_recent', shut: 'polykit_notes_shelf_shut' };
  const KEPT = 12;
  const SHOWN = 4;

  /** `list` with `id` first, once, at most `max` long. */
  const putFirst = (list, id, max = KEPT) => [id, ...list.filter((other) => other !== id)].slice(0, max);

  const factory = pkRegistry.define('notebookShelf', function createNotebookShelfFeature(appCtx) {
    const { $, esc, prefs } = appCtx;
    const read = (key) => {
      const list = prefs?.getJSON(PREFS[key], []);
      return Array.isArray(list) ? list : [];
    };
    const tree = () => appCtx.features.notebookTree;
    const isFavourite = (id) => read('favourites').includes(id);

    function toggle(id) {
      const list = read('favourites');
      prefs?.setJSON(PREFS.favourites, list.includes(id) ? list.filter((other) => other !== id) : [...list, id]);
      render();
      star();
    }

    function section(key, label, nodes, current) {
      if (!nodes.length) return '';
      const icon = pkRoot.PolyKitIcons.svg;
      const shut = read('shut').includes(key);
      return `<section><button type="button" class="pk-nb-shelf-head" data-shelf="${key}" aria-expanded="${!shut}">${icon(shut ? 'right' : 'down', 12)}${label}</button>
        ${shut ? '' : `<ul>${nodes.map((n) => `<li><button type="button" class="pk-nb-shelf-row${n.id === current ? ' is-selected' : ''}" data-shelf-id="${esc(n.id)}" title="${esc(n.title)}">${icon(key === 'favourites' ? 'star' : n.kind === 'notebook' ? 'book' : 'page', 14)}<span dir="auto">${esc(n.title)}</span></button></li>`).join('')}</ul>`}</section>`;
    }

    function render() {
      const host = $('nb-shelf');
      if (!host) return;
      const live = (ids) => ids.map((id) => tree().node(id)).filter(Boolean);
      const favourites = live(read('favourites'));
      const current = appCtx.features.notebookPage.current()?.id;
      const recent = live(read('recent')).filter((n) => !favourites.includes(n) && n.id !== current).slice(0, SHOWN);
      const searching = Boolean($('nb-tree-search')?.value.trim());
      const focused = host.contains(document.activeElement) ? document.activeElement.dataset : null;
      host.classList.toggle('hidden', searching || !(favourites.length + recent.length));
      host.innerHTML = section('favourites', 'Favourites', favourites, current) + section('recent', 'Recent', recent, current);
      if (focused) host.querySelector(focused.shelf ? `[data-shelf="${focused.shelf}"]` : `[data-shelf-id="${CSS.escape(focused.shelfId)}"]`)?.focus();
    }

    /** The star beside the open page's save state. */
    function star() {
      const button = $('nb-star');
      const doc = appCtx.features.notebookPage.current();
      if (!button) return;
      const on = doc?.kind === 'page' && isFavourite(doc.id);
      button.classList.toggle('hidden', doc?.kind !== 'page');
      button.setAttribute('aria-pressed', String(on));
      button.title = on ? 'Remove from Favourites' : 'Add to Favourites';
    }

    /** A note came on screen. */
    function opened(doc) {
      if (doc?.kind === 'page') prefs?.setJSON(PREFS.recent, putFirst(read('recent'), doc.id));
      render();
      star();
    }

    pkRoot.PolyKitPagePreferences?.onTake('notes.favourites', () => {
      render();
      star();
    });

    const menuItem = (id) => ({ label: isFavourite(id) ? 'Remove from Favourites' : 'Add to Favourites', run: () => toggle(id) });

    $('nb-shelf')?.addEventListener('click', (e) => {
      const head = e.target.closest('[data-shelf]');
      const row = e.target.closest('[data-shelf-id]');
      if (row) tree().open(row.dataset.shelfId);
      else if (head) {
        const shut = read('shut');
        const key = head.dataset.shelf;
        prefs?.setJSON(PREFS.shut, shut.includes(key) ? shut.filter((k) => k !== key) : [...shut, key]);
        render();
      }
    });
    $('nb-star')?.addEventListener('click', () => {
      const doc = appCtx.features.notebookPage.current();
      if (doc?.kind === 'page') toggle(doc.id);
    });

    return { render, opened, toggle, isFavourite, menuItem };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'notebookShelf', factory, putFirst };
})(typeof window !== 'undefined' ? window : globalThis);
