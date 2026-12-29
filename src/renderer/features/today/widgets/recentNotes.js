// Today widget: Notes. A line that goes into today's journal, and the pages worked on last, to go on where they were left.
(function attachPolyKitRecentNotesWidget(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;
  const Parts = root.PolyKitTodayCardParts;
  const PAGES = 12;

  async function load(w) {
    const run = (w.run = (w.run || 0) + 1);
    const tree = w.features.notebookTree;
    const [journalRes] = await Promise.all([
      w.polykit?.notebook?.readJournal?.({}).catch(() => null),
      Promise.resolve(tree.refresh()).catch(() => null),
    ]);
    if (run !== w.run || w.signal?.aborted) return;
    const { ago, journalLine } = root.PolyKitNotebookOverview;
    const { esc } = w;
    const icon = (name) => root.PolyKitIcons.svg(name, 15);
    const lines = String(journalRes?.journal?.markdown || '').split('\n').map(journalLine).filter(Boolean);
    const pages = [...tree.pages()].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, PAGES);
    const row = (attr, name, title, sub) => `<button type="button" class="pk-notes-row" ${attr}>${icon(name)}<span><b dir="auto">${esc(title)}</b><small dir="auto">${esc(sub)}</small></span></button>`;
    const html = [
      lines.length ? row('data-notes-journal', 'journal', "Today's journal", lines.at(-1)) : '',
      ...pages.map((p) => row(`data-notes-page="${esc(p.id)}"`, 'page', p.title || 'Untitled', `${tree.node(p.parentId)?.title || 'Unfiled'} · ${ago(p.updatedAt)}`)),
    ].join('') || Parts.emptyHtml('The pages you worked on last wait here.', { label: 'New Page', attr: 'data-notes-new', quiet: true });
    const list = w.root.querySelector('.pk-notes-list');
    if (list.dataset.html !== html) {
      list.dataset.html = html;
      list.innerHTML = html;
    }
    fit(list);
  }

  /** Whole rows only: PolyNotebooks has the rest. */
  function fit(list) {
    const rows = [...list.querySelectorAll('.pk-notes-row')];
    for (const row of rows) row.hidden = false;
    const room = list.clientHeight;
    if (!room) return;
    const over = rows.filter((row, i) => i > 0 && row.offsetTop + row.offsetHeight > room);
    for (const row of over) row.hidden = true;
  }

  TODAY_WIDGETS.registerWidget({
    id: 'recent-notes',
    title: 'Notes',
    description: "Jot a line into today's journal, and go on with the pages you worked on last.",
    order: 58,
    multiple: true,
    single: true,
    fill: true,
    defaultSize: { w: 4, h: 5 },
    minSize: { w: 3, h: 4 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-notes';
      card.innerHTML = `<div class="section-heading"><span>Notes</span><button type="button" class="btn btn-ghost btn-xs" data-notes-open>PolyNotebooks</button></div>
        <form class="pk-quick is-small pk-notes-jot">${root.PolyKitIcons.svg('note', 15)}<input type="text" dir="auto" placeholder="Jot down a thought" aria-label="A line for today's journal" maxlength="2000" autocomplete="off" /></form>
        <div class="pk-notes-list"></div>`;
      return card;
    },
    mount(el, w) {
      const { notebook, notebookCapture } = w.features;
      const input = el.querySelector('input');
      el.querySelector('form').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!(await notebookCapture.capture(input.value))) return;
        input.value = '';
        load(w);
      }, { signal: w.signal });
      el.addEventListener('click', (e) => {
        const page = e.target.closest('[data-notes-page]');
        if (page) notebook.openDoc({ kind: 'page', id: page.dataset.notesPage });
        else if (e.target.closest('[data-notes-journal]')) notebook.openDoc({ kind: 'journal', id: null });
        else if (e.target.closest('[data-notes-open], [data-notes-new]')) {
          w.api.switchView('study');
          notebook.show('notes');
          if (e.target.closest('[data-notes-new]')) root.document.getElementById('ribbon-new-note')?.click();
        }
      }, { signal: w.signal });
      const list = el.querySelector('.pk-notes-list');
      Parts.onResize(list, () => fit(list), w.signal);
      w.off = w.polykit?.notebook?.onChanged?.(() => { if (w.state.view === 'dashboard') load(w); });
      load(w);
    },
    onShow: (w) => load(w),
    unmount: (w) => w.off?.(),
  });
})(typeof window !== 'undefined' ? window : globalThis);
