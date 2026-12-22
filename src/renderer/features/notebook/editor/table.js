// PolyKit renderer feature: changing a table from the table itself. Resting on a border offers a new column or row
// there; the handles above and beside the cell under the pointer hold the rest.
(function attachPolyKitFeatureNotebookTable(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
  const NEAR = 5; // pixels around a border that count as on it
  const KEEP = 13; // the button is this forgiving once it shows
  const MARGIN = 24; // how far outside the table its handles reach

  /** The index of the border nearest to `value` and how far it is. `borders` is sorted. */
  function nearest(borders, value) {
    let index = 0;
    for (let i = 1; i < borders.length; i += 1) if (Math.abs(borders[i] - value) < Math.abs(borders[index] - value)) index = i;
    return { index, distance: Math.abs(borders[index] - value) };
  }

  /** The cell between two borders that holds `value`, the outer ones reaching outside. */
  function between(borders, value) {
    let index = 0;
    while (index < borders.length - 2 && value > borders[index + 1]) index += 1;
    return index;
  }

  /**
   * What the pointer is over: { axis: 'column' | 'row', index } to insert before that index, or
   * { cell: { column, row } }, or null when it is away from the table. `xs` and `ys` are its borders.
   */
  function target({ xs, ys }, x, y, { near = NEAR, margin = MARGIN } = {}) {
    if (x < xs[0] - margin || x > xs[xs.length - 1] + near || y < ys[0] - margin || y > ys[ys.length - 1] + near) return null;
    const column = nearest(xs, x);
    const row = nearest(ys, y);
    const above = y < ys[0] - near;
    const beside = x < xs[0] - near;
    if (above && beside) return null;
    if (!beside && column.distance <= near && (above || column.distance <= row.distance)) return { axis: 'column', index: column.index };
    if (!above && row.distance <= near) return { axis: 'row', index: row.index };
    return { cell: { column: between(xs, x), row: between(ys, y) } };
  }

  const factory = pkRegistry.define('notebookTable', function createNotebookTableFeature() {
    const icon = (name, size = 13) => pkRoot.PolyKitIcons.svg(name, size);

    /** Markdown's first row is the heading, so that is what it is here too, whatever was added or removed. */
    function headingFirst({ tr, state }) {
      const { tableHeader, tableCell } = state.schema.nodes;
      tr.doc.descendants((node, pos) => {
        if (node.type.name !== 'table') return !node.isTextblock;
        node.forEach((row, rowAt, r) => row.forEach((cell, cellAt) => {
          const type = r === 0 ? tableHeader : tableCell;
          if (cell.type !== type) tr.setNodeMarkup(pos + 1 + rowAt + 1 + cellAt, type);
        }));
        return false;
      });
      return true;
    }

    function tools(editor, view) {
      const host = view.dom.parentElement;
      const el = document.createElement('div');
      el.className = 'pk-tbl hidden';
      el.innerHTML = `<span class="pk-tbl-line"></span>
        <button type="button" class="pk-tbl-add" tabindex="-1">${icon('plus', 12)}</button>
        <button type="button" class="pk-tbl-grip" data-axis="column" tabindex="-1" aria-haspopup="menu" title="Column" aria-label="Column options">${icon('more')}</button>
        <button type="button" class="pk-tbl-grip" data-axis="row" tabindex="-1" aria-haspopup="menu" title="Row" aria-label="Row options">${icon('more')}</button>`;
      host.append(el);
      const line = el.querySelector('.pk-tbl-line');
      const add = el.querySelector('.pk-tbl-add');
      const grips = [...el.querySelectorAll('.pk-tbl-grip')];
      let shown = null; // { table, axis, index } or { table, cell }
      let frame = 0;

      const menuOpen = () => grips.some((g) => g.getAttribute('aria-expanded') === 'true');
      const hide = () => {
        shown = null;
        el.classList.add('hidden');
      };

      function borders(table) {
        const box = table.getBoundingClientRect();
        const cells = [...(table.rows[0]?.cells || [])].map((c) => c.getBoundingClientRect());
        const rows = [...table.rows].map((r) => r.getBoundingClientRect());
        return { box, xs: [cells[0].left, ...cells.map((c) => c.right)], ys: [rows[0].top, ...rows.map((r) => r.bottom)] };
      }

      const put = (node, x, y) => {
        const at = el.getBoundingClientRect();
        node.style.left = `${x - at.left}px`;
        node.style.top = `${y - at.top}px`;
      };

      function show(table, hit, grid, x, y) {
        const insert = Boolean(hit.axis);
        const same = shown?.table === table && shown.axis === hit.axis && shown.index === hit.index && insert;
        shown = { table, ...hit };
        el.classList.remove('hidden');
        el.classList.toggle('is-insert', insert);
        if (insert) {
          // The button stays where it came up, so the pointer can reach it.
          if (same) return;
          const column = hit.axis === 'column';
          el.dataset.axis = hit.axis;
          const at = column ? grid.xs[hit.index] : grid.ys[hit.index];
          put(line, column ? at : grid.box.left, column ? grid.box.top : at);
          line.style.width = column ? '' : `${grid.box.width}px`;
          line.style.height = column ? `${grid.box.height}px` : '';
          put(add, column ? at : Math.max(grid.box.left, x), column ? Math.max(grid.box.top, y) : at);
          const label = column ? 'Add a column here' : 'Add a row here';
          add.title = label;
          add.setAttribute('aria-label', label);
          return;
        }
        const { column, row } = hit.cell;
        put(grips[0], (grid.xs[column] + grid.xs[column + 1]) / 2, grid.box.top);
        put(grips[1], grid.box.left, (grid.ys[row] + grid.ys[row + 1]) / 2);
      }

      function follow(e) {
        if (!view.editable || e.buttons || menuOpen() || el.contains(e.target)) return;
        const { clientX: x, clientY: y } = e;
        // Something over the note, like a menu or the document beside it, is not the table.
        const inside = host.contains(e.target) || e.target.contains?.(host);
        for (const table of inside ? view.dom.querySelectorAll('table') : []) {
          if (!table.rows.length || !table.offsetParent) continue;
          const grid = borders(table);
          const held = shown?.table === table && shown.axis
            && Math.abs((shown.axis === 'column' ? grid.xs[shown.index] - x : grid.ys[shown.index] - y)) <= KEEP;
          const hit = held && target(grid, x, y, { near: KEEP }) ? { axis: shown.axis, index: shown.index } : target(grid, x, y);
          if (hit) {
            show(table, hit, grid, x, y);
            return;
          }
        }
        hide();
      }
      const onMove = (e) => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => follow(e));
      };

      /** Runs table commands with the caret in one cell, then leaves it in `then` (a cell that may be new). */
      function change({ table, column, row }, command, then) {
        const index = [...view.dom.querySelectorAll('table')].indexOf(table);
        const caret = (c, r) => {
          const cell = view.dom.querySelectorAll('table')[index]?.rows[r]?.cells[c];
          // Inside the cell's paragraph, where a caret can be.
          return cell && view.posAtDOM(cell, 0) + 1;
        };
        hide();
        const at = caret(column, row);
        if (typeof at !== 'number') return;
        editor.chain().focus(undefined, { scrollIntoView: false }).setTextSelection(at)[command]().command(headingFirst).run();
        const next = then && caret(then.column, then.row);
        if (typeof next === 'number') editor.commands.setTextSelection(next);
      }

      function insert(table, axis, index) {
        const count = axis === 'column' ? table.rows[0].cells.length : table.rows.length;
        const last = index >= count;
        const from = last ? count - 1 : index;
        const other = 0;
        const cell = axis === 'column' ? { column: from, row: other } : { column: other, row: from };
        const command = `add${axis === 'column' ? 'Column' : 'Row'}${last ? 'After' : 'Before'}`;
        change({ table, ...cell }, command, axis === 'column' ? { column: index, row: 0 } : { column: 0, row: index });
      }

      function menu(grip) {
        const { table, cell } = shown;
        const axis = grip.dataset.axis;
        const column = axis === 'column';
        const index = cell[axis];
        const count = column ? table.rows[0].cells.length : table.rows.length;
        pkRoot.PolyKitMenu.open({
          anchor: grip,
          focusBack: null,
          label: column ? 'Column' : 'Row',
          items: [
            { label: column ? 'Add column before' : 'Add row above', run: () => insert(table, axis, index) },
            { label: column ? 'Add column after' : 'Add row below', run: () => insert(table, axis, index + 1) },
            { divider: true },
            { label: column ? 'Delete column' : 'Delete row', danger: true, run: () => change({ table, ...cell }, count > 1 ? `delete${column ? 'Column' : 'Row'}` : 'deleteTable') },
            { label: 'Delete table', danger: true, run: () => change({ table, ...cell }, 'deleteTable') },
          ],
        });
      }

      el.addEventListener('mousedown', (e) => e.preventDefault());
      el.addEventListener('click', (e) => {
        if (!shown) return;
        const grip = e.target.closest('.pk-tbl-grip');
        if (grip) menu(grip);
        else if (e.target.closest('.pk-tbl-add')) insert(shown.table, shown.axis, shown.index);
      });
      document.addEventListener('mousemove', onMove, { passive: true });
      return {
        update(_view, before) {
          if (before.doc !== view.state.doc) hide();
        },
        destroy() {
          cancelAnimationFrame(frame);
          document.removeEventListener('mousemove', onMove);
          el.remove();
        },
      };
    }

    function extension() {
      const Kit = pkRoot.PolyKitEditorKit;
      return Kit.Extension.create({
        name: 'pkTable',
        addProseMirrorPlugins() {
          const { editor } = this;
          return [new Kit.Plugin({ view: (view) => tools(editor, view) })];
        },
      });
    }

    return { extension, headingFirst };
  });

  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'notebookTable', factory, target, nearest, between };
})(typeof window !== 'undefined' ? window : globalThis);
