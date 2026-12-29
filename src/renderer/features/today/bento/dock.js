// The floating widget dock shown while arranging Today: a preview card for everything that can be
// added. Drag a card onto the page, or press Add.
(function attachPolyKitBentoDock(global) {
  'use strict';

  // Miniature drawings of each card, as [x, y, width, height, accent] on a 96 x 52 canvas.
  const bars = (rows) => rows.map(([y, w, accent]) => [8, y, w, 5, accent]);
  const rowsWithDots = [10, 23, 36].flatMap((y) => [[8, y, 6, 6, 1], [20, y + 1, 66, 4, 0]]);
  const cells = (cols, rows, w, h, accent) => Array.from({ length: cols * rows }, (_, i) => [
    8 + (i % cols) * (w + 3), 8 + Math.floor(i / cols) * (h + 3), w, h, accent(i),
  ]);
  const SHAPES = {
    'spotlight-hero': [[8, 8, 18, 6, 1], [8, 19, 56, 8, 0], [8, 33, 24, 11, 0], [36, 33, 20, 8, 1]],
    'pinned-strip': [[8, 20, 24, 12, 1], [36, 20, 24, 12, 0], [64, 20, 24, 12, 0]],
    'stat-cards': [8, 29, 50, 71].flatMap((x) => [[x, 12, 17, 28, 0], [x + 4, 20, 9, 8, 1]]),
    timetable: [[8, 8, 14, 24, 1], [25, 18, 14, 18, 0], [42, 8, 14, 24, 1], [59, 24, 14, 20, 0], [76, 12, 12, 20, 1]],
    'coursework-updates': rowsWithDots,
    'kip-companion': [[26, 8, 44, 32, 1], [32, 13, 32, 19, 0], [40, 19, 5, 5, 1], [52, 19, 5, 5, 1], [18, 43, 60, 3, 0]],
    'quick-tasks': [10, 23, 36].flatMap((y) => [[8, y, 7, 7, 0], [21, y + 1, 58, 5, 0]]).concat([[9, 11, 5, 5, 1]]),
    deadlines: rowsWithDots,
    announcements: bars([[9, 34, 1], [18, 78, 0], [31, 28, 1], [40, 70, 0]]),
    'calendar-full': cells(7, 4, 8, 7, (i) => (i === 10 ? 1 : 0)),
    'sticky-note': [[20, 6, 56, 40, 0], [28, 14, 36, 3, 1], [28, 23, 40, 3, 1], [28, 32, 28, 3, 1]],
    starred: rowsWithDots,
    'course-links': cells(2, 2, 38, 16, () => 0).concat([[14, 13, 20, 5, 1]]),
    'web-page': [[8, 8, 80, 7, 0], [11, 10, 3, 3, 1], [8, 19, 80, 25, 0], [20, 27, 56, 8, 1]],
    'pomodoro-timer': [[30, 6, 36, 14, 1], [16, 26, 64, 4, 0], [16, 26, 30, 4, 1], [22, 36, 24, 9, 1], [50, 36, 24, 9, 0]],
    'study-hub': [[8, 8, 22, 14, 1], [37, 8, 22, 14, 0], [66, 8, 22, 14, 0], [8, 28, 80, 7, 0], [8, 39, 60, 7, 0]],
    'my-day': [[8, 9, 14, 3, 0], [27, 8, 4, 13, 1], [36, 9, 46, 5, 0], [8, 26, 14, 3, 0], [27, 25, 4, 9, 0], [36, 26, 34, 5, 0], [8, 39, 14, 3, 0], [27, 38, 4, 9, 0], [36, 39, 40, 5, 0]],
    'week-ahead': [0, 1, 2, 3, 4].flatMap((d) => [[8 + d * 17, 8, 6, 6, d === 0 ? 1 : 0], [8 + d * 17, 20, 13, 6, d === 2 ? 1 : 0]]).concat([[8, 29, 13, 6, 0], [42, 29, 13, 6, 0], [76, 29, 13, 6, 0]]),
    'next-exam': [[8, 10, 22, 22, 1], [38, 13, 48, 6, 0], [38, 24, 32, 4, 0], [8, 40, 80, 4, 0], [8, 40, 46, 4, 1]],
    'quick-review': [[20, 6, 56, 27, 0], [30, 17, 36, 4, 1], [8, 39, 17, 8, 0], [29, 39, 17, 8, 0], [50, 39, 17, 8, 1], [71, 39, 17, 8, 0]],
    'recent-notes': [[8, 8, 80, 8, 1], [8, 23, 9, 9, 0], [23, 24, 50, 3, 0], [23, 29, 32, 2, 0], [8, 37, 9, 9, 0], [23, 38, 44, 3, 0], [23, 43, 28, 2, 0]],
    custom: [[8, 8, 80, 36, 0], [18, 27, 10, 10, 1], [34, 19, 10, 18, 1], [50, 23, 10, 14, 1], [66, 13, 10, 24, 1]],
  };

  // Sections of the dock, in order. Widgets built through MCP have their own.
  const CATEGORIES = [
    { id: 'overview', title: 'Overview', widgets: ['spotlight-hero', 'my-day', 'week-ahead', 'kip-companion', 'stat-cards'] },
    { id: 'schedule', title: 'Schedule', widgets: ['timetable', 'calendar-full'] },
    { id: 'coursework', title: 'Coursework', widgets: ['deadlines', 'pinned-strip', 'coursework-updates', 'announcements', 'course-links', 'starred'] },
    { id: 'focus', title: 'Study & focus', widgets: ['quick-review', 'next-exam', 'study-hub', 'pomodoro-timer'] },
    { id: 'tools', title: 'Tools', widgets: ['quick-tasks', 'recent-notes', 'sticky-note', 'web-page'] },
    { id: 'ai', title: 'Made by AI', widgets: [], empty: 'Widgets your AI assistant builds appear here.' },
    { id: 'sidebar', title: 'Sidebar', widgets: [], empty: 'Drag pages in the sidebar to move them. Pages you remove wait here.' },
  ];
  const OWN_SECTIONS = ['ai', 'sidebar'];
  // A widget that is not listed above (an addon's) picks its section with `category`, or goes under Tools.
  const categoryOf = (entry) => {
    if (entry.page) return 'sidebar';
    if (entry.custom) return 'ai';
    const listed = CATEGORIES.find((c) => c.widgets.includes(entry.key))?.id;
    if (listed) return listed;
    return CATEGORIES.some((c) => c.id === entry.category && !OWN_SECTIONS.includes(c.id)) ? entry.category : 'tools';
  };

  /** An addon widget's own preview: up to 12 [x, y, width, height, accent] boxes on the 96 x 52 canvas. */
  function ownShapes(raw) {
    if (!Array.isArray(raw)) return null;
    const ok = raw.slice(0, 12).filter((r) => Array.isArray(r) && r.length >= 4 && r.slice(0, 4).every((n) => Number.isFinite(n)))
      .map(([x, y, w, h, a]) => [Math.max(0, Math.min(96, x)), Math.max(0, Math.min(52, y)), Math.max(1, Math.min(96, w)), Math.max(1, Math.min(52, h)), a ? 1 : 0]);
    return ok.length ? ok : null;
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function preview(doc, key, shapes = null) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 96 52');
    svg.setAttribute('class', 'pk-dock-preview');
    svg.setAttribute('aria-hidden', 'true');
    for (const [x, y, width, height, accent] of shapes || SHAPES[key] || SHAPES.custom) {
      const rect = doc.createElementNS(SVG_NS, 'rect');
      for (const [name, value] of Object.entries({ x, y, width, height, rx: 2 })) rect.setAttribute(name, String(value));
      rect.setAttribute('class', accent ? 'pk-dock-accent' : 'pk-dock-shape');
      svg.appendChild(rect);
    }
    return svg;
  }

  const el = (doc, tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const ICONS = {
    edit: ['M12 20h9', 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z'],
    done: ['M20 6 9 17l-5-5'],
    reset: ['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5'],
    open: ['M12 3v12', 'm7 10 5 5 5-5', 'M5 21h14'],
  };

  /** An icon button with the toolbar's hover card; `up` opens the card above it. */
  function iconButton(doc, { id, icon, title, text, up, label, primary }) {
    const wrap = el(doc, 'div', up ? 'pk-hint-wrap is-up' : 'pk-hint-wrap');
    const cls = [label ? 'btn btn-sm pk-labeled-btn' : 'btn-toolbar-icon', primary ? 'btn-primary' : ''].filter(Boolean).join(' ');
    const button = el(doc, 'button', cls);
    button.type = 'button';
    button.id = id;
    button.setAttribute('aria-label', title);
    button.setAttribute('aria-describedby', `${id}-hint`);
    const svg = doc.createElementNS(SVG_NS, 'svg');
    const attrs = { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
    for (const [name, value] of Object.entries(attrs)) svg.setAttribute(name, String(value));
    for (const d of ICONS[icon]) {
      const path = doc.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    button.appendChild(svg);
    if (label) button.appendChild(el(doc, 'span', 'pk-labeled-btn-text', label));
    const card = el(doc, 'div', 'toolbar-hover-card');
    card.id = `${id}-hint`;
    card.setAttribute('role', 'tooltip');
    card.append(el(doc, 'span', 'toolbar-hover-title', title), el(doc, 'div', 'toolbar-hover-desc', text));
    wrap.append(button, card);
    return wrap;
  }

  /**
   * `host` receives the dock. `drag` is the bento drag layer; `landingFor(key, cell)` says where a
   * card dragged there would land; `onAdd(key, { at, keyboard })` adds it.
   * entries: [{ key, title, description, category?, preview?, custom?, onDelete?, page?, icon? }]. A `page` entry is
   * a sidebar page that was removed: it shows its own `icon` (an svg element) and goes back with Add, or by dragging
   * it to a place in the sidebar through `pageDrag`: { over(key, x, y) -> true over the sidebar, drop(key, rect),
   * cancel() }.
   */
  function createDock({ host, drag, landingFor, onAdd, onDone, onReset, onImport, pageDrag }) {
    const doc = host.ownerDocument;
    const dock = el(doc, 'section', 'pk-dock hidden');
    dock.id = 'pk-dock';
    dock.setAttribute('aria-label', 'Add widgets');
    const head = el(doc, 'div', 'pk-dock-head');
    const toggle = el(doc, 'button', 'btn btn-ghost btn-xs pk-dock-toggle', 'Hide');
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', 'true');
    head.append(el(doc, 'span', 'pk-dock-title', 'Widgets'), el(doc, 'span', 'pk-dock-hint', 'Drag onto the page, or press Add. Drag sidebar pages to move them, or here to take them out.'), toggle);
    const reset = iconButton(doc, { id: 'btn-bento-reset', icon: 'reset', title: 'Reset layout', text: 'Put Today back to its default cards and places.', up: true });
    const done = iconButton(doc, { id: 'btn-bento-done', icon: 'done', title: 'Done', text: 'Keep this layout and stop editing.', up: true, label: 'Done', primary: true });
    const open = iconButton(doc, { id: 'btn-bento-import', icon: 'open', title: 'Add a shared widget', text: 'Open a .pkwidget file a classmate sent you. You can also drop it on Today.', up: true });
    reset.querySelector('button').addEventListener('click', () => onReset?.());
    done.querySelector('button').addEventListener('click', () => onDone?.());
    open.querySelector('button').addEventListener('click', () => onImport?.());
    head.append(open, reset, done);
    const tabs = el(doc, 'div', 'pk-dock-tabs');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Widget categories');
    const list = el(doc, 'div', 'pk-dock-list');
    dock.append(head, tabs, list);
    host.appendChild(dock);
    let selected = 'all';

    // A plain mouse wheel scrolls the row of cards sideways.
    list.addEventListener('wheel', (e) => {
      if (list.scrollWidth <= list.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      list.scrollLeft += e.deltaY;
      e.preventDefault();
    }, { passive: false });

    function select(id) {
      selected = id;
      for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.category === id));
      for (const section of list.children) section.classList.toggle('hidden', id !== 'all' && section.dataset.category !== id);
      list.scrollLeft = 0;
    }
    tabs.addEventListener('click', (e) => {
      const tab = e.target.closest('button[data-category]');
      if (tab) select(tab.dataset.category);
    });

    function tab(id, title) {
      const button = el(doc, 'button', 'btn btn-ghost btn-xs', title);
      button.type = 'button';
      button.dataset.category = id;
      return button;
    }

    function section(category, entries) {
      const box = el(doc, 'div', 'pk-dock-section');
      box.dataset.category = category.id;
      const row = el(doc, 'div', 'pk-dock-row');
      row.setAttribute('role', 'list');
      row.setAttribute('aria-label', category.title);
      row.append(...entries.map(card));
      if (!entries.length) row.appendChild(el(doc, 'div', 'pk-dock-empty', category.empty));
      box.append(el(doc, 'div', 'pk-dock-section-title', category.title), row);
      return box;
    }

    toggle.addEventListener('click', () => {
      const collapsed = dock.classList.toggle('is-collapsed');
      toggle.textContent = collapsed ? 'Show' : 'Hide';
      toggle.setAttribute('aria-expanded', String(!collapsed));
    });

    // A removed sidebar page dragged back into the sidebar: the sidebar shows where it would go.
    function startPageDrag(down, card, entry) {
      let ghost = null;
      let over = false;
      const clear = () => {
        ghost?.remove();
        card.classList.remove('is-dragging');
      };
      drag.track(card, down, {
        start() {
          card.classList.add('is-dragging');
          ghost = el(doc, 'div', 'pk-dock-ghost', entry.title);
          doc.body.appendChild(ghost);
        },
        move(x, y) {
          ghost.style.transform = `translate(${x + 12}px, ${y + 12}px)`;
          over = Boolean(pageDrag.over(entry.key, x, y));
          ghost.classList.toggle('is-over-sidebar', over);
        },
        drop() {
          const rect = ghost?.getBoundingClientRect();
          clear();
          if (over) pageDrag.drop(entry.key, rect);
          else pageDrag.cancel();
        },
        cancel() {
          clear();
          pageDrag.cancel();
        },
      });
    }

    function startDrag(down, card, entry) {
      let ghost = null;
      let at = null;
      const clear = () => {
        ghost?.remove();
        card.classList.remove('is-dragging');
      };
      drag.track(card, down, {
        start() {
          card.classList.add('is-dragging');
          ghost = el(doc, 'div', 'pk-dock-ghost', entry.title);
          doc.body.appendChild(ghost);
        },
        move(x, y) {
          ghost.style.transform = `translate(${x + 12}px, ${y + 12}px)`;
          const overDock = y >= dock.getBoundingClientRect().top;
          const landing = !overDock && drag.isOverGrid(x, y) ? landingFor(entry.key, drag.pointToCell(x, y)) : null;
          at = landing ? { x: landing.x, y: landing.y } : null;
          drag.showLanding(landing);
        },
        drop() {
          clear();
          if (at) onAdd(entry.key, { at });
        },
        cancel: clear,
      });
    }

    function card(entry) {
      const item = el(doc, 'div', 'pk-dock-card');
      item.setAttribute('role', 'listitem');
      item.dataset.key = entry.key;
      item.title = entry.description || entry.title;
      const art = entry.page ? el(doc, 'div', 'pk-dock-page-icon') : preview(doc, entry.custom ? 'custom' : entry.key, entry.custom ? null : ownShapes(entry.preview));
      if (entry.page && entry.icon) art.appendChild(entry.icon);
      item.append(art, el(doc, 'div', 'pk-dock-name', entry.title));
      if (entry.page) item.classList.add('is-page');
      const actions = el(doc, 'div', 'pk-dock-actions');
      const add = el(doc, 'button', 'btn btn-xs', 'Add');
      add.type = 'button';
      add.dataset.catalogAdd = entry.key;
      add.setAttribute('aria-label', `Add ${entry.title}`);
      add.addEventListener('click', (e) => onAdd(entry.key, { keyboard: e.detail === 0 }));
      actions.appendChild(add);
      if (entry.onDelete) {
        const del = el(doc, 'button', 'btn btn-ghost btn-xs', 'Delete');
        del.type = 'button';
        del.setAttribute('aria-label', `Delete ${entry.title}`);
        del.addEventListener('click', entry.onDelete);
        actions.appendChild(del);
      }
      item.appendChild(actions);
      item.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        if (entry.page && !pageDrag) return;
        e.preventDefault();
        if (entry.page) startPageDrag(e, item, entry);
        else startDrag(e, item, entry);
      });
      return item;
    }

    let signature = '';
    function update(entries) {
      const next = JSON.stringify(entries.map((e) => [e.key, e.title, e.description]));
      if (next === signature) return; // keep scroll position and focus
      signature = next;
      drag.cancel(); // a card being dragged is about to be replaced
      const focused = doc.activeElement?.closest?.('.pk-dock-card')?.dataset.key;
      // Empty sections are left out, except the one that says where AI-built widgets will appear.
      const groups = CATEGORIES.map((category) => [category, entries.filter((e) => categoryOf(e) === category.id)])
        .filter(([category, inside]) => inside.length || category.empty);
      tabs.replaceChildren(tab('all', 'All'), ...groups.map(([category]) => tab(category.id, category.title)));
      list.replaceChildren(...groups.map(([category, inside]) => section(category, inside)));
      select(groups.some(([category]) => category.id === selected) ? selected : 'all');
      if (focused) list.querySelector(`[data-key="${focused}"] [data-catalog-add]`)?.focus();
    }

    return {
      update,
      selectCategory: (id) => select(id),
      show: (visible) => dock.classList.toggle('hidden', !visible),
      height: () => (dock.classList.contains('hidden') ? 0 : dock.getBoundingClientRect().height),
      element: dock,
    };
  }

  const api = { createDock, iconButton, SHAPES, CATEGORIES, categoryOf };
  global.PolyKitBentoDock = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
