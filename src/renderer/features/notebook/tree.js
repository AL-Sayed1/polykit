// PolyKit renderer feature: the PolyNotebooks sidebar — pinned Today's Journal, notebooks, unfiled pages, trash.
(function attachPolyKitFeatureNotebookTree(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('notebookTree', function createNotebookTreeFeature(appCtx) {
    const { polykit, $, esc, toast, prefs } = appCtx;
    const Model = pkRoot.PolyKitNotebookTree;
    const PREF = 'polykit_notes_expanded';
    const host = () => $('nb-tree');

    let nodes = [];
    let model = Model.build([]);
    const expanded = new Set(prefs?.getJSON(PREF, []) || []);
    let selected = 'journal';
    let trashOpen = false;
    let trashSelectMode = false;
    let trashAnchor = null;
    const markedTrash = new Set();
    let dragId = null;
    let filterQuery = '';
    let tagged = new Set(); // ids carrying the tag being searched for
    let lookup = 0;

    const features = () => appCtx.features;
    const icon = (name, size) => pkRoot.PolyKitIcons.svg(name, size);
    const nodeById = (id) => model.byId.get(id) || null;
    const saveExpanded = () => prefs?.setJSON(PREF, [...expanded]);
    const searching = () => Boolean(filterQuery.trim());

    /** What the sidebar lists now: the tree as it was left, or a search's matches under their notebooks. */
    function shownRows() {
      const matches = Model.matcher(filterQuery, tagged);
      return matches ? Model.searchRows(model, matches) : Model.rows(model, expanded);
    }

    /** Draws a search. A `#` search first asks which notes carry the tag. */
    async function search(text) {
      filterQuery = text;
      const mine = ++lookup;
      if (text.trim().startsWith('#')) {
        const res = await polykit.notebook.tagged({ text: text.trim() }).catch(() => null);
        if (mine !== lookup) return; // the box changed while waiting
        tagged = new Set(res?.success ? res.ids : []);
      }
      render();
    }

    /** Empties the box, so something just made is not hidden by the search. */
    function endSearch() {
      const box = $('nb-tree-search');
      if (box) box.value = '';
      filterQuery = '';
      lookup += 1;
    }

    /** A page was saved: its tags may have changed. */
    function noteChanged() {
      if (filterQuery.trim().startsWith('#')) search(filterQuery);
    }

    async function refresh() {
      const res = await polykit?.notebook?.getTree({ includeTrashed: true }).catch(() => null);
      if (!res?.success) {
        if (res?.message) toast(res.message);
        return;
      }
      nodes = res.nodes;
      model = Model.build(nodes);
      if (filterQuery.trim().startsWith('#')) await search(filterQuery);
      else render();
    }

    /** Runs a notebook request, reports a failure and redraws. */
    async function run(request) {
      const res = await request.catch((err) => ({ success: false, message: err.message }));
      if (!res?.success && res?.message) toast(res.message);
      await refresh();
      return res?.success ? res : null;
    }

    /* ------------------------------------------------------------ rendering */

    function rowHtml(row) {
      const { node } = row;
      const folder = node.kind === 'notebook';
      const marked = features().notebookMarks.has(node.id);
      return `<li class="pk-nb-row${folder ? ' is-notebook' : ''}${row.context ? ' is-context' : ''}${selected === node.id ? ' is-selected' : ''}${marked ? ' is-marked' : ''}"
        role="treeitem" data-id="${esc(node.id)}" data-depth="${row.depth}" aria-level="${row.depth + 1}"
        ${folder ? `aria-expanded="${row.expanded}"` : ''} aria-selected="${features().notebookMarks.size() ? marked : selected === node.id}" tabindex="-1" draggable="true">
        <span class="pk-nb-twist" aria-hidden="true"${folder ? ` data-twist title="${row.expanded ? 'Collapse' : 'Expand'}"` : ''}>${folder ? icon(row.expanded ? 'down' : 'right', 12) : ''}</span>
        <span class="pk-nb-icon" aria-hidden="true">${icon(folder ? 'book' : 'page', 14)}</span>
        <span class="pk-nb-name" dir="auto" title="${esc(node.title)}">${esc(node.title)}</span>
        ${folder ? `<button type="button" class="pk-nb-row-btn" data-add tabindex="-1" aria-label="New page in ${esc(node.title)}">${icon('plus', 13)}</button>` : ''}
        <button type="button" class="pk-nb-row-btn" data-more tabindex="-1" aria-label="Actions for ${esc(node.title)}">${icon('more', 14)}</button>
      </li>`;
    }

    const heading = (label, extra = '') => `<li class="pk-nb-heading" role="presentation" data-root><span>${label}</span>${extra}</li>`;

    function render() {
      const list = host();
      if (!list || list.querySelector('.pk-nb-rename')) return;
      const hadFocus = list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
      features().notebookMarks.sync();
      features().notebookShelf.render();
      const rows = shownRows();
      const notebooks = rows.filter((r) => r.section === 'notebooks');
      const unfiled = rows.filter((r) => r.section === 'unfiled');
      const onlyUnfiled = searching() && !notebooks.length && unfiled.length > 0;
      const liveTrashIds = new Set(model.trash.map((n) => n.id));
      for (const tid of markedTrash) if (!liveTrashIds.has(tid)) markedTrash.delete(tid);
      if (!model.trash.length) {
        trashSelectMode = false;
        trashAnchor = null;
      }
      const trashPicking = trashSelectMode || markedTrash.size > 0;
      const trashHtml = model.trash.length
        ? `<li class="pk-nb-heading pk-nb-trash-head" role="presentation">
            <button type="button" class="pk-nb-trash-toggle" aria-expanded="${trashOpen}">${icon(trashOpen ? 'down' : 'right', 12)} Trash (${model.trash.length})</button>
            <span class="pk-nb-trash-head-acts">
              ${trashOpen ? `<button type="button" class="btn btn-ghost btn-xs" data-trash-select aria-pressed="${trashPicking}">${trashPicking ? 'Done' : 'Select'}</button>` : ''}
              <button type="button" class="btn btn-ghost btn-xs" data-empty-trash>Empty</button>
            </span>
          </li>${
          trashOpen && trashPicking
            ? `<li class="pk-nb-trash-bar" role="toolbar" aria-label="Selected trashed items">
                <span class="mono">${markedTrash.size} selected</span>
                <button type="button" class="btn btn-ghost btn-xs" data-trash-all>${markedTrash.size === model.trash.length ? 'None' : 'All'}</button>
                <button type="button" class="btn btn-xs" data-trash-restore-sel${markedTrash.size ? '' : ' disabled'}>Restore</button>
                <button type="button" class="btn btn-danger btn-xs" data-trash-destroy-sel${markedTrash.size ? '' : ' disabled'}>Delete</button>
              </li>`
            : ''
        }${
          trashOpen
            ? model.trash.map((n) => {
              const checked = markedTrash.has(n.id);
              return `<li class="pk-nb-trashed${checked ? ' is-marked' : ''}" role="presentation" data-trash-row="${esc(n.id)}">${
                trashPicking
                  ? `<input type="checkbox" class="pk-nb-trash-check" data-trash-check="${esc(n.id)}"${checked ? ' checked' : ''} aria-label="Select ${esc(n.title)}" />`
                  : ''
              }<span class="pk-nb-name" dir="auto">${esc(n.title)}</span>${
                trashPicking
                  ? ''
                  : `<button type="button" class="btn btn-ghost btn-xs" data-restore="${esc(n.id)}">Restore</button><button type="button" class="btn btn-ghost btn-xs pk-nb-destroy" data-destroy="${esc(n.id)}" title="Delete permanently" aria-label="Delete ${esc(n.title)} permanently">×</button>`
              }</li>`;
            }).join('')
            : ''
        }`
        : '';
      list.innerHTML = [
        `<li class="pk-nb-row pk-nb-today${selected === 'journal' ? ' is-selected' : ''}" role="treeitem" data-id="journal" aria-level="1" aria-selected="${selected === 'journal'}" tabindex="-1">
          <span class="pk-nb-icon" aria-hidden="true">${icon('journal', 15)}</span><span class="pk-nb-name">Today's Journal</span></li>`,
        onlyUnfiled ? '' : heading('Notebooks'),
        notebooks.length || onlyUnfiled
          ? notebooks.map(rowHtml).join('')
          : `<li class="pk-nb-hint" role="presentation">${searching() ? 'No matching notebooks or pages.' : 'Make a notebook for each course.'}</li>`,
        unfiled.length ? heading('Unfiled') + unfiled.map(rowHtml).join('') : '',
        trashHtml,
      ].join('');
      list.querySelectorAll('[data-depth]').forEach((el) => el.style.setProperty('--nb-depth', el.dataset.depth));
      const focusable = list.querySelector(`[role="treeitem"][data-id="${CSS.escape(hadFocus || selected || 'journal')}"]`)
        || list.querySelector('[role="treeitem"]');
      if (focusable) {
        focusable.tabIndex = 0;
        if (hadFocus) focusable.focus();
      }
    }

    function select(id) {
      selected = id;
      render();
    }

    /** Expands the notebooks above a node and marks it. A search already shows them, and leaves the tree alone. */
    function reveal(id) {
      if (!searching()) {
        for (let node = nodeById(nodeById(id)?.parentId); node; node = nodeById(node.parentId)) expanded.add(node.id);
        saveExpanded();
      }
      select(id);
    }

    function setExpanded(id, open) {
      if (searching()) return; // clearing the box puts the tree back as it was
      if (open) expanded.add(id);
      else expanded.delete(id);
      saveExpanded();
      render();
    }

    function focusRow(id) {
      const row = host()?.querySelector(`[role="treeitem"][data-id="${CSS.escape(id)}"]`);
      if (!row) return;
      host().querySelectorAll('[role="treeitem"]').forEach((el) => { el.tabIndex = -1; });
      row.tabIndex = 0;
      row.focus();
    }

    /* ------------------------------------------------------------ actions */

    async function activate(id) {
      if (id === 'journal') {
        await features().notebook.openDoc({ kind: 'journal', id: null });
        return;
      }
      const node = nodeById(id);
      if (!node) return;
      if (node.kind === 'page') {
        await features().notebook.openDoc({ kind: 'page', id });
        return;
      }
      // The notebook already on screen only folds or unfolds; there is nothing to draw again beside it.
      if (selected === id && !$('nb-folder').classList.contains('hidden')) {
        setExpanded(id, !expanded.has(id));
        return;
      }
      if (!(await features().notebookPage.close())) return;
      if (!searching()) {
        expanded.add(id);
        saveExpanded();
      }
      select(id);
      features().notebookPanels.folder(node, model);
    }

    async function createPage(parentId = null) {
      endSearch();
      const res = await run(polykit.notebook.createNode({ kind: 'page', parentId, title: 'Untitled' }));
      if (!res) return;
      await features().notebook.openDoc({ kind: 'page', id: res.node.id });
      features().notebookPage.focusTitle();
    }

    function ask(title, label, value = '') {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'input';
      input.maxLength = 120;
      input.value = value;
      input.placeholder = label;
      input.setAttribute('aria-label', label);
      const answer = pkRoot.PolyKitSheet.open({
        title,
        body: input,
        buttons: [{ label: 'Cancel', value: null }, { label: 'Create', primary: true, value: () => input.value.trim() || undefined }],
      });
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.isComposing) return;
        // The sheet closes and focus returns to the button that opened it: unhandled, this same
        // key press would then click that button and ask again.
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) input.closest('.pk-sheet')?.querySelector('.btn-primary')?.click();
      });
      return answer;
    }

    let creating = false;
    async function createNotebook(parentId = null) {
      if (creating) return;
      creating = true;
      try {
        await askAndCreate(parentId);
      } finally {
        creating = false;
      }
    }

    async function askAndCreate(parentId) {
      const title = await ask(parentId ? 'New sub-notebook' : 'New notebook', 'Name, e.g. IT6011 Networks');
      if (!title) return;
      endSearch();
      const courseCode = parentId ? null : Model.courseCodeOf(title);
      const res = await run(polykit.notebook.createNode({ kind: 'notebook', parentId, title, courseCode }));
      if (!res) return;
      if (parentId) expanded.add(parentId);
      expanded.add(res.node.id);
      saveExpanded();
      await activate(res.node.id);
    }

    /** A `<select>` of every notebook, indented by depth, with Unfiled last. */
    function notebookSelect(exclude = null) {
      const skip = new Set([].concat(exclude || []));
      const select_ = document.createElement('select');
      select_.className = 'select';
      select_.setAttribute('aria-label', 'Notebook');
      const walk = (parentId, depth) => {
        for (const node of model.childrenOf(parentId)) {
          if (node.kind !== 'notebook' || skip.has(node.id)) continue;
          select_.add(new Option(`${'— '.repeat(depth)}${node.title}`, node.id));
          walk(node.id, depth + 1);
        }
      };
      walk(null, 0);
      select_.add(new Option('Unfiled', ''));
      return select_;
    }

    /** { notebookId } chosen from every notebook, or null when cancelled. `null` id is Unfiled. */
    function pickNotebook({ title, confirmLabel = 'Move', exclude = null } = {}) {
      const select_ = notebookSelect(exclude);
      return pkRoot.PolyKitSheet.open({
        title,
        body: select_,
        buttons: [{ label: 'Cancel', value: null }, { label: confirmLabel, primary: true, value: () => ({ notebookId: select_.value || null }) }],
      });
    }

    async function moveToNotebook(id) {
      const choice = await pickNotebook({ title: `Move “${nodeById(id)?.title || ''}”`, exclude: id });
      if (!choice) return;
      if (choice.notebookId) expanded.add(choice.notebookId);
      saveExpanded();
      await run(polykit.notebook.moveNode({ id, parentId: choice.notebookId }));
      features().notebookPage.refreshHeader();
    }

    /** One after another, stopping at the first refusal. Returns how many moved. */
    async function moveNodes(moves) {
      let done = 0;
      for (const move of moves) {
        const res = await polykit.notebook.moveNode(move).catch((err) => ({ success: false, message: err.message }));
        if (!res.success) {
          toast(res.message);
          break;
        }
        done += 1;
        if (move.parentId) expanded.add(move.parentId);
      }
      saveExpanded();
      await refresh();
      features().notebookPage.refreshHeader();
      return done;
    }

    function isInsideSubtree(targetId, ancestorIds) {
      let cur = nodeById(targetId);
      while (cur) {
        if (ancestorIds.includes(cur.id)) return true;
        cur = cur.parentId ? nodeById(cur.parentId) : null;
      }
      return false;
    }

    async function trash(...ids) {
      const wanted = ids.filter(nodeById);
      if (!wanted.length) return false;
      const openDocId = features().notebookPage.current?.()?.id || null;
      const openFolderId = $('nb-folder') && !$('nb-folder').classList.contains('hidden') ? selected : null;
      const affectsOpen = (openDocId && isInsideSubtree(openDocId, wanted)) || (openFolderId && isInsideSubtree(openFolderId, wanted));
      if (affectsOpen && !(await features().notebookPage.close())) return false;
      const name = wanted.length === 1 ? `“${nodeById(wanted[0]).title}”` : `${wanted.length} items`;
      let done = 0;
      for (const id of wanted) {
        const res = await polykit.notebook.trashNode({ id }).catch((err) => ({ success: false, message: err.message }));
        if (!res.success) {
          toast(res.message);
          break;
        }
        done += 1;
      }
      await refresh();
      if (done === wanted.length) toast(`Moved ${name} to Trash. ${done === 1 ? 'It is' : 'They are'} kept for 30 days.`);
      if (affectsOpen) {
        selected = 'journal';
        await features().notebookPage.ensureOpen();
      }
      return done === wanted.length;
    }

    /** Permanent: the files and the cards made from them go, so it always asks. */
    async function destroy(id = null) {
      const node = id ? model.trash.find((n) => n.id === id) : null;
      if (id && !node) return;
      const sure = await pkRoot.PolyKitSheet.confirm({
        title: node ? `Delete “${node.title}” permanently?` : 'Empty Trash?',
        text: node
          ? 'It and everything inside it, with the cards made from it, are deleted for good.'
          : 'Everything in Trash, with the cards made from it, is deleted for good.',
        confirmLabel: node ? 'Delete permanently' : 'Empty Trash',
        danger: true,
      });
      if (!sure) return;
      const res = await run(node ? polykit.notebook.deleteForever({ id }) : polykit.notebook.emptyTrash());
      if (res) toast(node ? 'Deleted permanently' : 'Trash emptied');
    }

    async function restoreTrashIds(ids) {
      const wanted = ids.filter((id) => model.trash.some((n) => n.id === id));
      if (!wanted.length) return;
      let done = 0;
      for (const id of wanted) {
        const res = await polykit.notebook.restoreNode({ id }).catch((err) => ({ success: false, message: err.message }));
        if (!res?.success) {
          if (res?.message) toast(res.message);
          break;
        }
        markedTrash.delete(id);
        done += 1;
      }
      if (!markedTrash.size) trashSelectMode = false;
      await refresh();
      if (done) toast(`Restored ${done} item${done === 1 ? '' : 's'}`);
    }

    async function destroyTrashIds(ids) {
      const wanted = ids.filter((id) => model.trash.some((n) => n.id === id));
      if (!wanted.length) return;
      const sure = await pkRoot.PolyKitSheet.confirm({
        title: `Delete ${wanted.length} trashed item${wanted.length === 1 ? '' : 's'} permanently?`,
        text: 'They and everything inside them, with the cards made from them, are deleted for good.',
        confirmLabel: 'Delete permanently',
        danger: true,
      });
      if (!sure) return;
      let done = 0;
      for (const id of wanted) {
        const res = await polykit.notebook.deleteForever({ id }).catch((err) => ({ success: false, message: err.message }));
        if (!res?.success) {
          if (res?.message) toast(res.message);
          break;
        }
        markedTrash.delete(id);
        done += 1;
      }
      if (!markedTrash.size) trashSelectMode = false;
      await refresh();
      if (done) toast(`Deleted ${done} item${done === 1 ? '' : 's'} permanently`);
    }

    function toggleTrashMark(id, shiftKey = false) {
      if (shiftKey && trashAnchor) {
        const order = model.trash.map((n) => n.id);
        const a = order.indexOf(trashAnchor);
        const b = order.indexOf(id);
        if (a >= 0 && b >= 0) {
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          for (let i = lo; i <= hi; i += 1) markedTrash.add(order[i]);
          render();
          return;
        }
      }
      if (!markedTrash.delete(id)) markedTrash.add(id);
      trashAnchor = id;
      render();
    }

    function startRename(id) {
      const row = host()?.querySelector(`[role="treeitem"][data-id="${CSS.escape(id)}"]`);
      const node = nodeById(id);
      if (!row || !node) return;
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'input pk-nb-rename';
      input.maxLength = 120;
      input.value = node.title;
      input.setAttribute('aria-label', 'New name');
      row.querySelector('.pk-nb-name').replaceWith(input);
      row.draggable = false;
      input.focus();
      input.select();
      let done = false;
      const finish = async (commit) => {
        if (done) return;
        done = true;
        const title = input.value.trim();
        input.remove();
        if (commit && title && title !== node.title) {
          await run(polykit.notebook.renameNode({ id, title }));
          features().notebookPage.refreshHeader();
        } else {
          render();
        }
        focusRow(id);
      };
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      });
      input.addEventListener('blur', () => finish(true));
      input.addEventListener('click', (e) => e.stopPropagation());
    }

    async function setCourseCode(id) {
      const node = nodeById(id);
      if (!node || node.kind !== 'notebook') return;
      const code = await ask('Course code for notebook', 'e.g. IT6011 (leave blank to clear)', node.courseCode || '');
      if (code === null) return;
      const res = await run(polykit.notebook.renameNode({ id, courseCode: code }));
      if (res) toast(code ? `Linked notebook to ${code.toUpperCase()}` : 'Cleared course code');
    }

    /** 1 for a top-level notebook. */
    function levelOf(node) {
      let level = 1;
      for (let up = nodeById(node.parentId); up && level < Model.MAX_DEPTH; up = nodeById(up.parentId)) level += 1;
      return level;
    }

    function menuItems(node) {
      const { id } = node;
      const folder = node.kind === 'notebook';
      const nestable = folder && levelOf(node) < Model.MAX_DEPTH;
      const copyId = { label: 'Copy ID', run: () => appCtx.api.copyText(id, `${folder ? 'Notebook' : 'Page'} ID copied. Paste it into your AI prompt.`) };
      const rename = { label: 'Rename', run: () => startRename(id) };
      const several = { label: 'Select', run: () => features().notebookMarks.toggle(id) };
      const ribbon = () => features().notebookRibbon;
      const out = {
        label: 'Export',
        items: [
          ...(folder ? [] : [{ label: 'PDF document…', run: () => ribbon().exportPdf(id) }]),
          { label: '.polynote bundle…', run: () => ribbon().exportBundle(id) },
        ],
      };
      const own = folder
        ? [{ label: '+ New Page', run: () => createPage(id) }, ...(nestable ? [{ label: '+ New Sub-notebook', run: () => createNotebook(id) }] : []), { label: 'Set Course…', run: () => setCourseCode(id) }, copyId, rename]
        : [copyId, { label: 'Copy AI Prompt', run: () => features().notebookRibbon.copyPagePrompt(id) }, { label: 'Page History…', run: () => features().notebookHistory.openFor(id) }, rename, { label: 'Move to Notebook…', run: () => moveToNotebook(id) }];
      const added = pkRoot.PolyKitAddonSurfaces?.actionItems(folder ? 'notebook' : 'page', [id]) || [];
      out.items.push(...(pkRoot.PolyKitAddonSurfaces?.exportItems('note', [id]) || []));
      return [...own, features().notebookShelf.menuItem(id), several, out, ...added, { divider: true }, { label: 'Move to Trash', danger: true, run: () => trash(id) }];
    }

    /** The row's ⋯ menu, under the button or at the pointer. */
    function actions(row, point = null) {
      const node = nodeById(row.dataset.id);
      if (!node) return;
      if (features().notebookMarks.menu(row, point)) return;
      pkRoot.PolyKitMenu.open({ anchor: row.querySelector('[data-more]'), point, focusBack: row, label: `Actions for ${node.title}`, items: menuItems(node) });
    }

    /* ------------------------------------------------------------ events */

    function wire() {
      const list = host();
      if (!list) return;
      list.addEventListener('click', (e) => {
        if (e.target.closest('.pk-nb-trash-toggle')) {
          trashOpen = !trashOpen;
          if (!trashOpen) {
            trashSelectMode = false;
            markedTrash.clear();
            trashAnchor = null;
          }
          render();
          return;
        }
        if (e.target.closest('[data-trash-select]')) {
          if (trashSelectMode || markedTrash.size) {
            trashSelectMode = false;
            markedTrash.clear();
            trashAnchor = null;
          } else {
            trashSelectMode = true;
          }
          render();
          return;
        }
        if (e.target.closest('[data-trash-all]')) {
          if (markedTrash.size === model.trash.length) markedTrash.clear();
          else model.trash.forEach((n) => markedTrash.add(n.id));
          render();
          return;
        }
        if (e.target.closest('[data-trash-restore-sel]')) {
          restoreTrashIds([...markedTrash]);
          return;
        }
        if (e.target.closest('[data-trash-destroy-sel]')) {
          destroyTrashIds([...markedTrash]);
          return;
        }
        if (e.target.closest('[data-empty-trash]')) {
          destroy();
          return;
        }
        const gone = e.target.closest('[data-destroy]');
        if (gone) {
          destroy(gone.dataset.destroy);
          return;
        }
        const restore = e.target.closest('[data-restore]');
        if (restore) {
          run(polykit.notebook.restoreNode({ id: restore.dataset.restore }));
          return;
        }
        const trashCheck = e.target.closest('[data-trash-check]');
        if (trashCheck) {
          toggleTrashMark(trashCheck.dataset.trashCheck, e.shiftKey);
          return;
        }
        const trashRow = e.target.closest('[data-trash-row]');
        if (trashRow && (trashSelectMode || markedTrash.size || e.shiftKey || pkRoot.PolyKitPlatform?.isModKey?.(e))) {
          toggleTrashMark(trashRow.dataset.trashRow, e.shiftKey);
          return;
        }
        const row = e.target.closest('[role="treeitem"]');
        if (!row) return;
        // The arrow folds a notebook without opening it: the page on screen stays.
        if (e.target.closest('[data-twist]') && !searching()) setExpanded(row.dataset.id, !expanded.has(row.dataset.id));
        else if (e.target.closest('[data-add]')) createPage(row.dataset.id);
        else if (e.target.closest('[data-more]')) actions(row);
        else if (!features().notebookMarks.click(e, row.dataset.id)) activate(row.dataset.id);
      });
      list.addEventListener('contextmenu', (e) => {
        const row = e.target.closest('[role="treeitem"][data-depth]');
        if (!row || e.target.closest('input')) return;
        e.preventDefault();
        actions(row, { x: e.clientX, y: e.clientY });
      });
      list.addEventListener('keydown', (e) => {
        const row = e.target.closest('[role="treeitem"]');
        if (!row || e.target !== row) return;
        const id = row.dataset.id;
        const handled = () => {
          e.preventDefault();
          e.stopPropagation();
        };
        if (features().notebookMarks.key(e, id)) {
          handled();
        } else if (e.key === 'Enter' || e.key === ' ') {
          handled();
          activate(id);
        } else if (e.key === 'F2' && id !== 'journal') {
          handled();
          startRename(id);
        } else if ((e.key === 'Delete' || (e.key === 'Backspace' && e.metaKey)) && id !== 'journal') {
          handled();
          trash(id);
        } else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
          handled();
          actions(row);
        } else {
          const visible = [{ id: 'journal', node: { kind: 'page' } }, ...shownRows()];
          const move = Model.keyMove(visible, id, e.key);
          if (!move) return;
          handled();
          if (move.expand) setExpanded(move.expand, true);
          if (move.collapse) setExpanded(move.collapse, false);
          focusRow(move.focus || id);
        }
      });

      const clearDrop = () => list.querySelectorAll('.drop-before, .drop-inside, .drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-inside', 'drop-after'));
      const target = (e) => {
        const row = e.target.closest('[role="treeitem"][data-depth]');
        if (row) {
          const box = row.getBoundingClientRect();
          const position = Model.dropPosition((e.clientY - box.top) / box.height, nodeById(row.dataset.id)?.kind);
          return { el: row, position, moves: Model.dropMoves(model, dragged(), row.dataset.id, position) };
        }
        const root = e.target.closest('[data-root]');
        return root ? { el: root, position: 'inside', moves: Model.dropMoves(model, dragged(), null, 'inside') } : null;
      };
      // Dragging a selected row takes the whole selection.
      const dragged = () => (features().notebookMarks.has(dragId) ? features().notebookMarks.ids() : [dragId]);
      list.addEventListener('dragstart', (e) => {
        dragId = e.target.closest('[role="treeitem"]')?.dataset.id || null;
        e.dataTransfer.setData('application/x-polykit-note', dragId || '');
        e.dataTransfer.effectAllowed = 'move';
      });
      list.addEventListener('dragover', (e) => {
        const hit = dragId && target(e);
        clearDrop();
        if (!hit?.moves) return;
        e.preventDefault();
        hit.el.classList.add(`drop-${hit.position}`);
      });
      list.addEventListener('drop', (e) => {
        const hit = dragId && target(e);
        clearDrop();
        dragId = null;
        if (!hit?.moves) return;
        e.preventDefault();
        moveNodes(hit.moves);
      });
      list.addEventListener('dragend', () => {
        dragId = null;
        clearDrop();
      });
    }

    wire();
    $('nb-new-page')?.addEventListener('click', () => {
      const node = nodeById(selected);
      createPage(node ? (node.kind === 'notebook' ? node.id : node.parentId) : null);
    });
    $('nb-new-notebook')?.addEventListener('click', () => createNotebook(null));
    // A held Enter keeps repeating on the refocused button.
    $('nb-new-notebook')?.addEventListener('keydown', (e) => { if (e.repeat) e.preventDefault(); });
    $('nb-tree-search')?.addEventListener('input', (e) => { search(e.target.value || ''); });
    $('nb-select-toggle')?.addEventListener('click', () => {
      features().notebookMarks?.toggleMode?.();
    });

    return {
      refresh,
      select,
      reveal,
      focusRow,
      open: activate,
      activate,
      createPage,
      pickNotebook,
      notebookSelect,
      moveToNotebook,
      moveNodes,
      trash,
      render,
      noteChanged,
      visibleIds: () => shownRows().map((r) => r.id),
      node: nodeById,
      model: () => model,
      pages: () => nodes.filter((n) => n.kind === 'page' && !n.deletedAt),
      notebooks: () => nodes.filter((n) => n.kind === 'notebook' && !n.deletedAt),
      courseCodes: () => nodes.filter((n) => !n.deletedAt && n.courseCode).map((n) => n.courseCode),
    };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookTree', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
