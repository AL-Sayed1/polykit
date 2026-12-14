// PolyKit renderer feature: selecting several notebooks and pages in the sidebar, to move, export or
// trash them together. Ctrl/Cmd-click picks, Shift-click takes a run, as in the Decks list.
(function attachPolyKitFeatureNotebookMarks(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');

  const factory = pkRegistry.define('notebookMarks', function createNotebookMarksFeature(appCtx) {
    const { $, toast } = appCtx;
    const features = () => appCtx.features;
    const tree = () => features().notebookTree;
    const marked = new Set();
    let selectMode = false;
    let anchor = null;
    let bar = null;

    /** The selection in sidebar order, without what a selected notebook already holds. */
    const ids = () => pkRoot.PolyKitNotebookTree.topmost(tree().model(), marked);

    function changed() {
      sync();
      tree().render();
    }

    function toggle(id) {
      if (!marked.delete(id)) marked.add(id);
      anchor = id;
      changed();
    }

    function extend(to) {
      for (const id of pkRoot.PolyKitNotebookTree.range(tree().visibleIds(), anchor, to)) marked.add(id);
      changed();
    }

    function clear() {
      if (!marked.size && !selectMode) return;
      marked.clear();
      selectMode = false;
      anchor = null;
      changed();
    }

    function toggleMode() {
      if (selectMode || marked.size) clear();
      else {
        selectMode = true;
        changed();
      }
    }

    /** True when the click picked rows rather than opening one. */
    function click(event, id) {
      if (id === 'journal') return false;
      const mod = pkRoot.PolyKitPlatform.isModKey(event);
      if (event.shiftKey) extend(id);
      else if (mod || marked.size || selectMode) toggle(id);
      else {
        anchor = id;
        return false;
      }
      return true;
    }

    async function move() {
      const chosen = ids();
      const choice = await tree().pickNotebook({ title: `Move ${chosen.length} item${chosen.length === 1 ? '' : 's'}`, exclude: chosen });
      if (!choice) return;
      const moves = chosen.filter((id) => (tree().node(id)?.parentId || null) !== choice.notebookId)
        .map((id) => ({ id, parentId: choice.notebookId }));
      const done = await tree().moveNodes(moves);
      if (done === moves.length) {
        toast(`Moved ${done} item${done === 1 ? '' : 's'}`);
        clear();
      }
    }

    async function trash() {
      if (await tree().trash(...ids())) clear();
    }

    /** One save dialog for each; cancelling one stops the rest. */
    async function exportAll(kind) {
      const ribbon = features().notebookRibbon;
      for (const id of ids()) {
        if (kind === 'pdf' && tree().node(id)?.kind !== 'page') continue;
        const res = await (kind === 'pdf' ? ribbon.exportPdf(id) : ribbon.exportBundle(id));
        if (!res?.success || res.canceled) break;
      }
    }

    function exportItems() {
      const pages = ids().some((id) => tree().node(id)?.kind === 'page');
      return [
        ...(pages ? [{ label: 'PDF documents…', run: () => exportAll('pdf') }] : []),
        { label: '.polynote bundles…', run: () => exportAll('bundle') },
      ];
    }

    const items = () => [
      { label: 'Move to Notebook…', run: move },
      { label: 'Export', items: exportItems() },
      { label: 'Clear selection', run: clear },
      { divider: true },
      { label: 'Move to Trash', danger: true, run: trash },
    ];

    /** A selected row's menu acts on the whole selection. */
    function menu(row, point) {
      if (!marked.has(row.dataset.id)) return false;
      pkRoot.PolyKitMenu.open({
        anchor: row.querySelector('[data-more]'),
        point,
        focusBack: row,
        label: 'Actions for the selected notes',
        items: items(),
      });
      return true;
    }

    /** True when the key was about the selection. */
    function key(event, id) {
      if (event.key === 'Escape' && (marked.size || selectMode)) {
        clear();
        tree().focusRow?.(id);
        return true;
      }
      if (id === 'journal') return false;
      if (event.key === ' ' && (marked.size || selectMode)) {
        toggle(id);
        return true;
      }
      if (event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        const visible = tree().visibleIds();
        const next = visible[visible.indexOf(id) + (event.key === 'ArrowDown' ? 1 : -1)];
        if (!next) return true;
        if (!marked.size) anchor = id;
        marked.clear();
        extend(next);
        tree().focusRow?.(next);
        return true;
      }
      if (marked.has(id) && (event.key === 'Delete' || (event.key === 'Backspace' && event.metaKey))) {
        trash();
        return true;
      }
      return false;
    }

    function buildBar() {
      const list = $('nb-tree');
      if (!list) return null;
      list.setAttribute('aria-multiselectable', 'true');
      const el = document.createElement('div');
      el.className = 'pk-nb-marks hidden';
      el.setAttribute('role', 'toolbar');
      el.setAttribute('aria-label', 'Selected notes');
      el.innerHTML = `<span class="mono" data-count></span>
        <button type="button" class="btn btn-ghost btn-xs" data-act="clear">Done</button>
        <button type="button" class="btn btn-xs" data-act="move">Move…</button>
        <button type="button" class="btn btn-xs" data-act="export" aria-haspopup="menu">Export ▾</button>
        <button type="button" class="btn btn-danger btn-xs" data-act="trash">Trash</button>`;
      el.addEventListener('click', (e) => {
        const button = e.target.closest('[data-act]');
        if (!button) return;
        const { act } = button.dataset;
        if (act === 'clear') clear();
        else if (act === 'move') move();
        else if (act === 'trash') trash();
        else pkRoot.PolyKitMenu.open({ anchor: button, label: 'Export the selected notes as', items: exportItems() });
      });
      list.before(el);
      return el;
    }

    /** Forgets what left the tree and shows the bar while anything is selected. */
    function sync() {
      bar = bar || buildBar();
      for (const id of marked) if (!tree().node(id)) marked.delete(id);
      const toggleBtn = $('nb-select-toggle');
      if (toggleBtn) {
        const on = selectMode || marked.size > 0;
        toggleBtn.setAttribute('aria-pressed', String(on));
        toggleBtn.textContent = on ? 'Done' : 'Select';
      }
      if (!bar) return;
      bar.classList.toggle('hidden', !marked.size);
      bar.querySelector('[data-count]').textContent = `${marked.size} selected`;
    }

    return { has: (id) => marked.has(id), size: () => marked.size, ids, toggle, toggleMode, clear, click, key, menu, sync };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookMarks', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
