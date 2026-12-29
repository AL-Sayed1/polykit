// PolyKit renderer feature: "Send to Page…" — pick a page by title or notebook (or make one), and
// choose between moving and copying.
(function attachPolyKitFeatureNotebookPagePicker(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const MAX_ROWS = 50;

  /** [{ id, title, path }] for every page, in sidebar order. `path` names its notebooks. */
  function listPages(model, parentId = null, path = []) {
    return model.childrenOf(parentId).flatMap((node) => (node.kind === 'page'
      ? [{ id: node.id, title: node.title, path: path.join(' / ') }]
      : listPages(model, node.id, [...path, node.title])));
  }

  /** Pages whose title or notebook path holds every typed word; title matches come first. */
  function matchPages(pages, query) {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    const holds = (text) => words.every((w) => text.toLowerCase().includes(w));
    const hits = pages.filter((p) => holds(`${p.path} ${p.title}`));
    return [...hits.filter((p) => holds(p.title)), ...hits.filter((p) => !holds(p.title))];
  }

  const factory = pkRegistry.define('notebookPagePicker', function createNotebookPagePickerFeature(appCtx) {
    const { polykit, esc, toast } = appCtx;
    const features = () => appCtx.features;

    /** { pageId, mode: 'move'|'copy', breadcrumb }, or null when cancelled. */
    async function open({ exclude = null } = {}) {
      const tree = features().notebookTree;
      const pages = listPages(tree.model()).filter((p) => p.id !== exclude);
      const body = document.createElement('div');
      body.className = 'pk-pick';
      body.innerHTML = `
        <input type="search" class="input" id="nb-pick-search" aria-label="Find a page" placeholder="Page or notebook name" autocomplete="off" dir="auto">
        <ul class="pk-pick-list" role="listbox" aria-label="Pages"></ul>
        <label class="pk-pick-new hidden">New page in <span class="pk-pick-where"></span></label>
        <div class="pk-pick-options">
          <label><input type="radio" name="nb-pick-mode" value="move" checked> Move</label>
          <label><input type="radio" name="nb-pick-mode" value="copy"> Copy</label>
          <label class="pk-pick-crumb"><input type="checkbox" id="nb-pick-crumb" checked> Leave a link behind</label>
        </div>`;
      const search = body.querySelector('#nb-pick-search');
      const list = body.querySelector('.pk-pick-list');
      const newRow = body.querySelector('.pk-pick-new');
      const notebooks = tree.notebookSelect();
      body.querySelector('.pk-pick-where').append(notebooks);
      let rows = [];
      let active = 0;

      function paint() {
        const query = search.value.trim();
        rows = matchPages(pages, query).slice(0, MAX_ROWS);
        const exact = pages.some((p) => p.title.toLowerCase() === query.toLowerCase());
        if (query && !exact) rows.push({ id: null, title: query });
        active = Math.min(active, Math.max(0, rows.length - 1));
        list.innerHTML = rows.length
          ? rows.map((p, i) => `<li role="option" aria-selected="${i === active}" data-row="${i}" dir="auto">${p.id
            ? `<strong>${esc(p.title)}</strong><span>${esc(p.path || 'Unfiled')}</span>`
            : `<strong>Create “${esc(p.title)}”</strong><span>New page</span>`}</li>`).join('')
          : '<li class="pk-pick-empty">No pages yet. Type a name to create one.</li>';
        newRow.classList.toggle('hidden', !rows[active] || rows[active].id !== null);
      }

      const select = (i) => {
        active = i;
        paint();
        list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
      };
      search.addEventListener('input', () => select(0));
      search.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (rows.length) select((active + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length);
        } else if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          body.closest('.pk-sheet')?.querySelector('.btn-primary')?.click();
        }
      });
      list.addEventListener('click', (e) => {
        const row = e.target.closest('[data-row]');
        if (row) select(Number(row.dataset.row));
      });
      body.addEventListener('change', () => {
        const copy = body.querySelector('[value="copy"]').checked;
        body.querySelector('.pk-pick-crumb').classList.toggle('hidden', copy);
      });
      paint();

      const choice = await pkRoot.PolyKitSheet.open({
        title: 'Send to Page',
        body,
        buttons: [
          { label: 'Cancel', value: null },
          {
            label: 'Send',
            primary: true,
            value: () => (rows[active] ? {
              page: rows[active],
              notebookId: notebooks.value || null,
              mode: body.querySelector('[name="nb-pick-mode"]:checked').value,
              breadcrumb: body.querySelector('#nb-pick-crumb').checked,
            } : undefined),
          },
        ],
      });
      if (!choice) return null;
      let pageId = choice.page.id;
      if (!pageId) {
        const res = await polykit.notebook.createNode({ kind: 'page', parentId: choice.notebookId, title: choice.page.title });
        if (!res.success) {
          toast(res.message);
          return null;
        }
        pageId = res.node.id;
        await tree.refresh();
      }
      return { pageId, mode: choice.mode, breadcrumb: choice.breadcrumb };
    }

    return { open };
  });
  pkRoot.PolyKitNotePages = { listPages, matchPages }; // also for the links of a task
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookPagePicker', factory, listPages, matchPages };
  }
})(typeof window !== 'undefined' ? window : globalThis);
