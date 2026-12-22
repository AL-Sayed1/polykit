// PolyKit renderer feature: what sits around a note — link and tag chips, linked references,
// journal days and filing, and a notebook's own hub page.
(function attachPolyKitFeatureNotebookPanels(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('notebookPanels', function createNotebookPanelsFeature(appCtx) {
    const { polykit, $, esc, toast } = appCtx;
    const Refs = pkRoot.PolyKitNoteRefs;
    const Tree = pkRoot.PolyKitNotebookTree;
    const features = () => appCtx.features;
    const MAX_SNIPPETS = 30;
    let ticket = 0;
    let popoverTicket = 0;
    let popoverEl = null;
    let popoverAnchor = null;

    const unique = (values) => [...new Map(values.map((v) => [Refs.fold(v), v])).values()];
    const notebookNamed = (name) => features().notebookTree.notebooks().find((n) => Refs.fold(n.title) === Refs.fold(name));
    let previews = [];
    let chipsDocKey = '';

    async function openNotebook(name) {
      const node = notebookNamed(name);
      if (node) await features().notebookTree.open(node.id);
      else toast(`No notebook named “${name}”`);
    }

    function chips(markdown, { reset = false } = {}) {
      const host = $('nb-chips');
      if (!host) return;
      const { links, tags, notebooks } = Refs.extract(markdown);
      const nbList = unique(notebooks.map((n) => n.name)).filter(notebookNamed);
      const linkList = unique(links.map((l) => l.target));
      const tagList = unique(tags.map((t) => t.tag));
      const total = nbList.length + linkList.length + tagList.length;
      if (!total) {
        host.innerHTML = '';
        host.classList.add('hidden');
        return;
      }
      const keepOpen = !reset && Boolean(host.querySelector('details')?.open);
      const parts = [];
      if (nbList.length) parts.push(`${nbList.length} ${nbList.length === 1 ? 'notebook' : 'notebooks'}`);
      if (linkList.length) parts.push(`${linkList.length} ${linkList.length === 1 ? 'link' : 'links'}`);
      if (tagList.length) parts.push(`${tagList.length} ${tagList.length === 1 ? 'tag' : 'tags'}`);
      const pills = [
        ...nbList.map((n) => `<button type="button" class="pk-nb-chip pk-nb-pill" data-open-notebook="${esc(n)}" dir="auto">@${esc(n)}</button>`),
        ...linkList.map((t) => `<button type="button" class="pk-nb-chip" data-link="${esc(t)}" dir="auto">[[${esc(t)}]]</button>`),
        ...tagList.map((t) => `<button type="button" class="pk-nb-chip is-tag" data-tag="${esc(t)}" dir="auto">#${esc(t)}</button>`),
      ].join('');
      host.classList.remove('hidden');
      host.innerHTML = `<details class="pk-nb-chips-details"${keepOpen ? ' open' : ''}>
        <summary class="pk-nb-chips-summary">
          <span class="pk-nb-chips-caret" aria-hidden="true">▸</span>
          <span class="pk-nb-chips-label">Links &amp; tags</span>
          <span class="pk-nb-chips-meta">${esc(parts.join(' · '))}</span>
        </summary>
        <div class="pk-nb-chips-list">${pills}</div>
      </details>`;
    }

    const row = (r) => `<button type="button" class="pk-nb-ref" data-ref-kind="${esc(r.kind)}" data-ref-id="${esc(r.id)}">
          <strong dir="auto">${esc(r.title)}</strong>${r.text ? `<span dir="auto">${esc(r.text)}</span>` : ''}</button>`;

    /** A journal section brings its blocks along, and can be moved into the page. */
    function referenceList(references) {
      return references
        .map((r, i) => (r.section
          ? `<li class="pk-nb-section">${row(r)}<div class="pk-nb-section-body pk-nb-editor" data-section="${i}"></div>
            <button type="button" class="btn btn-sm" data-promote="${r.section.line}" data-date="${esc(r.id)}">Promote to Page Body</button></li>`
          : `<li>${row(r)}</li>`))
        .join('');
    }

    function dropPreviews() {
      previews.forEach((view) => view.destroy());
      previews = [];
    }

    async function showSections(host, list) {
      for (const [i, r] of list.entries()) {
        const body = r.section && host.querySelector(`[data-section="${i}"]`);
        if (!body) continue;
        const view = await features().notebookPreview.mount(body, r.section.blocks.join('\n\n'), { label: `Journal section from ${r.title}` });
        if (body.isConnected) previews.push(view);
        else view.destroy();
      }
    }

    /** Decks share the tags of notes, so a tag's mentions list them too. */
    async function taggedDecks(tag) {
      const res = await polykit.notebook.tags().catch(() => null);
      const hit = res?.tags?.find((t) => t.key === Refs.fold(tag.replace(/^#+/, '')));
      return (hit?.items || []).filter((i) => i.kind === 'deck').map((i) => ({ ...i, text: 'Deck' }));
    }

    function openDeck(deckId) {
      const open = () => appCtx.api.openStudyScope({ mode: 'practice', queueMode: 'all', scope: 'deck', deckId });
      features().notebook.show('practice');
      // A running exam asks before it is left.
      if (!appCtx.api.FEAT.studyGuards.leaveExamGuard(open)) open();
    }

    /** A quiet footer, closed until asked for. */
    async function references(host, query, title, open = false) {
      const mine = ++ticket;
      const res = await polykit.notebook.references(query).catch(() => null);
      const decks = query.tag ? await taggedDecks(query.tag) : [];
      if (mine !== ticket || !host) return;
      const list = [...(res?.success ? res.references : []), ...decks];
      const wasOpen = host.dataset.title === title && host.querySelector('details')?.open;
      // An autosave asks again: unchanged references keep their previews.
      const signature = JSON.stringify([title, list]);
      if (!open && host.dataset.signature === signature) {
        host.classList.toggle('hidden', !list.length);
        return;
      }
      host.dataset.title = title;
      host.dataset.signature = signature;
      host.classList.toggle('hidden', !list.length);
      dropPreviews();
      const grouped = list.some((r) => r.section);
      host.innerHTML = list.length ? `<details${open || wasOpen || grouped ? ' open' : ''}><summary class="pk-nb-panel-title">${esc(title)} <span class="mono">${list.length}</span></summary><ul class="pk-nb-refs">${referenceList(list)}</ul></details>` : '';
      if (grouped) showSections(host, list);
      return list.length;
    }

    async function promote(date, line) {
      const doc = features().notebookPage.current();
      if (!doc || !(await features().notebookPage.flush())) return;
      const res = await polykit.notebook.promoteSection({ date, line, pageId: doc.id });
      toast(res.success ? 'Moved into this page' : res.message);
      if (!res.success) delete $('nb-refs').dataset.signature;
      references($('nb-refs'), { id: doc.id }, 'Linked references');
    }

    /* ------------------------------------------------------------ journal */

    async function journalTools(doc) {
      const host = $('nb-doc-actions');
      const entriesHost = $('nb-entries');
      if (!host || !entriesHost) return;
      if (doc.kind !== 'journal') {
        entriesHost.classList.add('hidden');
        host.innerHTML = doc.parentId ? '' : '<button type="button" class="btn btn-sm" id="nb-file-page">File into notebook…</button>';
        return;
      }
      const days = [...new Set([doc.today, doc.id, ...(doc.dates || [])])].sort().reverse();
      host.innerHTML = `<select class="select pk-nb-days" id="nb-days" aria-label="Journal day">${
        days.map((d) => `<option value="${esc(d)}"${d === doc.id ? ' selected' : ''}>${d === doc.today ? 'Today' : esc(d)}</option>`).join('')
      }</select>`;
      const res = await polykit.notebook.journalEntries({ date: doc.id }).catch(() => null);
      if (features().notebookPage.current() !== doc) return;
      const entries = (res?.success ? res.entries : []).filter((e) => !/^(?:Moved to |→ )?\[\[[^\]]*\]\]$/.test(e.markdown.replace(/^\d{2}:\d{2} /, '')));
      const open = entriesHost.querySelector('details')?.open;
      entriesHost.classList.toggle('hidden', !entries.length);
      entriesHost.innerHTML = entries.length
        ? `<details${open ? ' open' : ''}><summary>File into a notebook <span class="mono">${entries.length}</span></summary>
          <ul class="pk-nb-entry-list">${entries.map((e) => `<li><span dir="auto">${esc(e.markdown.split('\n')[0])}</span><button type="button" class="btn btn-ghost btn-xs" data-file="${esc(e.key)}">File…</button></li>`).join('')}</ul>
          <button type="button" class="btn btn-sm" data-file="">File the whole day…</button></details>`
        : '';
    }

    async function file(key) {
      const doc = features().notebookPage.current();
      if (!doc || !(await features().notebookPage.save({ final: true }))) return;
      // Saving may add an anchor, which changes an entry's key: find it again by its text.
      let entryKey = key;
      if (key) {
        const before = $('nb-entries').querySelector(`[data-file="${CSS.escape(key)}"]`)?.previousElementSibling?.textContent;
        const fresh = await polykit.notebook.journalEntries({ date: doc.id });
        const bare = (text) => String(text || '').replace(/ \^b-[0-9a-z]+$/, '');
        entryKey = fresh.entries?.find((e) => e.key === key || bare(e.markdown.split('\n')[0]) === bare(before))?.key || key;
      }
      const choice = await features().notebookTree.pickNotebook({ title: key ? 'File this quick note' : 'File the whole day', confirmLabel: 'File' });
      if (!choice) return;
      const res = await polykit.notebook.promoteEntry({ date: doc.id, key: entryKey || null, notebookId: choice.notebookId });
      if (!res.success) {
        toast(res.message);
        return;
      }
      await features().notebookTree.refresh();
      toast(`Filed as “${res.node.title}”`);
    }

    /* ------------------------------------------------------------ the open note */

    function ensurePopover() {
      if (popoverEl && popoverEl.isConnected) return popoverEl;
      popoverEl = document.createElement('div');
      popoverEl.id = 'nb-tag-popover';
      popoverEl.className = 'pk-nb-tag-popover hidden';
      popoverEl.setAttribute('role', 'dialog');
      popoverEl.setAttribute('aria-label', 'Tag mentions');
      popoverEl.addEventListener('click', (e) => {
        const hit = e.target.closest('[data-pop-close], [data-ref-id]');
        if (!hit) return;
        const data = hit.dataset;
        if (data.popClose !== undefined) closeTagPopover();
        else if (data.refKind === 'deck') { closeTagPopover(); openDeck(data.refId); }
        else if (data.refId !== undefined) { closeTagPopover(); features().notebook.openDoc({ kind: data.refKind, id: data.refId }); }
      });
      document.body.appendChild(popoverEl);
      return popoverEl;
    }

    function closeTagPopover() {
      popoverTicket += 1;
      popoverAnchor = null;
      if (!popoverEl) return;
      popoverEl.classList.remove('is-open');
      popoverEl.classList.add('hidden');
    }

    function positionPopover(el, anchor) {
      const vw = pkRoot.innerWidth || document.documentElement.clientWidth || 1024;
      const vh = pkRoot.innerHeight || document.documentElement.clientHeight || 768;
      const edge = 12;
      const gap = 8;
      const pr = el.getBoundingClientRect();
      const pw = pr.width || 320;
      const ph = pr.height || 180;
      if (!anchor || (!anchor.width && !anchor.height)) {
        el.style.left = `${Math.max(edge, Math.round(vw - pw - 20))}px`;
        el.style.top = `${Math.max(edge, Math.round(vh - ph - 20))}px`;
        return;
      }
      let left = anchor.left;
      if (left + pw + edge > vw) left = Math.max(edge, vw - pw - edge);
      if (left < edge) left = edge;
      let top = anchor.bottom + gap;
      if (top + ph + edge > vh) {
        const above = anchor.top - ph - gap;
        top = above >= edge ? above : Math.max(edge, vh - ph - edge);
      }
      el.style.left = `${Math.round(left)}px`;
      el.style.top = `${Math.round(top)}px`;
    }

    function kindLabel(kind) {
      if (kind === 'journal') return 'Journal';
      if (kind === 'deck') return 'Deck';
      return 'Note';
    }

    function popoverRow(r) {
      const snippet = r.text && r.kind !== 'deck' ? `<span class="pk-nb-pop-snippet" dir="auto">${esc(r.text)}</span>` : '';
      return `<button type="button" class="pk-nb-pop-item" data-ref-kind="${esc(r.kind)}" data-ref-id="${esc(r.id)}">
        <span class="pk-nb-pop-item-head">
          <strong dir="auto">${esc(r.title)}</strong>
          <span class="pk-nb-pop-kind">${esc(kindLabel(r.kind))}</span>
        </span>
        ${snippet}
      </button>`;
    }

    async function openTag(tag, anchor = null) {
      const clean = String(tag || '').replace(/^#+/, '').trim();
      if (!clean) return;
      const el = ensurePopover();
      if (!el) return;
      const mine = ++popoverTicket;
      const rect = anchor && typeof anchor.getBoundingClientRect === 'function' ? anchor.getBoundingClientRect() : anchor;
      popoverAnchor = rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height } : null;

      el.dataset.tag = clean;
      el.setAttribute('aria-label', `Mentions of #${clean}`);
      el.innerHTML = `<div class="pk-nb-pop-head">
        <span class="pk-nb-pop-title"><span class="pk-nb-pop-badge">#${esc(clean)}</span><span class="pk-nb-pop-count mono">…</span></span>
        <button type="button" class="pk-nb-pop-close" data-pop-close aria-label="Close mentions">×</button>
      </div>
      <div class="pk-nb-pop-body"><div class="pk-nb-pop-empty">Searching mentions…</div></div>`;
      el.classList.remove('hidden');
      positionPopover(el, popoverAnchor);
      el.classList.add('is-open');

      const [res, decks] = await Promise.all([
        polykit.notebook.references({ tag: clean }).catch(() => null),
        taggedDecks(clean),
      ]);
      if (mine !== popoverTicket || !el.isConnected) return;
      const list = [...(res?.success ? res.references : []), ...decks];
      const countEl = el.querySelector('.pk-nb-pop-count');
      const bodyEl = el.querySelector('.pk-nb-pop-body');
      if (countEl) countEl.textContent = String(list.length);
      if (bodyEl) {
        bodyEl.innerHTML = list.length
          ? list.map(popoverRow).join('')
          : `<div class="pk-nb-pop-empty">No saved mentions of #${esc(clean)} yet.</div>`;
      }
      positionPopover(el, popoverAnchor);
    }

    function documentPanels(doc) {
      const nextKey = `${doc.kind}:${doc.id}`;
      const reset = nextKey !== chipsDocKey;
      if (reset) closeTagPopover();
      chipsDocKey = nextKey;
      chips(features().notebookPage.markdown(), { reset });
      journalTools(doc);
      const query = doc.kind === 'page' ? { id: doc.id } : { title: doc.id };
      references($('nb-refs'), query, 'Linked references');
    }

    function clear() {
      ticket += 1;
      closeTagPopover();
      chipsDocKey = '';
      dropPreviews();
      delete $('nb-refs')?.dataset.signature;
      for (const id of ['nb-entries', 'nb-refs', 'nb-folder']) $(id)?.classList.add('hidden');
    }

    /** A notebook's own page: its notes and, for a course, what mentions it. */
    function folder(node, model) {
      clear();
      const host = $('nb-folder');
      if (!host) return;
      const code = node.courseCode || Tree.courseCodeOf(node.title);
      const kids = model.childrenOf(node.id);
      const books = kids.filter((k) => k.kind === 'notebook');
      const pages = kids.filter((k) => k.kind === 'page').sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      const inside = (id) => model.childrenOf(id).reduce((n, k) => n + (k.kind === 'page' ? 1 : inside(k.id)), 0);
      const count = (n) => `${n} ${n === 1 ? 'page' : 'pages'}`;
      const icon = pkRoot.PolyKitIcons.svg;
      host.classList.remove('hidden');
      host.innerHTML = `
        <div class="pk-nb-folder-head">
          <span class="pk-nb-folder-icon" aria-hidden="true">${icon('book', 22)}</span>
          <h2 dir="auto">${esc(node.title)}</h2>${code ? `<span class="pill pill-neutral mono">${esc(code)}</span>` : ''}
          <button type="button" class="btn btn-primary btn-sm" data-new-page="${esc(node.id)}">New page</button>
        </div>
        <p class="pk-nb-folder-count">${count(inside(node.id))}${books.length ? ` · ${books.length} ${books.length === 1 ? 'notebook' : 'notebooks'} inside` : ''}</p>
        ${books.length ? `<ul class="pk-nb-books">${books.map((k) => `<li><button type="button" class="pk-nb-book" data-open="${esc(k.id)}">${icon('book', 18)}<strong dir="auto">${esc(k.title)}</strong><span>${count(inside(k.id))}</span></button></li>`).join('')}</ul>` : ''}
        ${pages.length ? `<ul class="pk-nb-cards">${pages.map((k) => `<li><button type="button" class="pk-nb-card" data-open="${esc(k.id)}"><strong dir="auto">${esc(k.title)}</strong><span class="pk-nb-card-text" dir="auto"></span><span class="pk-nb-card-date">${esc(edited(k.updatedAt))}</span></button></li>`).join('')}</ul>` : ''}
        ${kids.length
          ? ''
          : '<p class="pk-nb-hint">No pages yet. Lines written as <code>front :: back</code> become flashcards in a deck named after this notebook.</p>'}`;
      if (code) references($('nb-refs'), { tag: code }, `Mentions of #${code}`);
      features().notebookRibbon.folder(node.id);
      captures(host, node.title);
      snippets(host, pages);
    }

    const edited = (iso) => {
      const date = new Date(iso);
      return Number.isNaN(date.getTime()) ? '' : `Edited ${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })}`;
    };

    /** The first words of a page, without its Markdown. */
    const firstWords = (markdown) => String(markdown)
      .replace(/^```[\s\S]*?^```/gm, ' ')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, (all, text) => (all.startsWith('!') ? ' ' : text))
      .replace(/ \^b-[0-9a-z]{6,12}$/gm, '')
      .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?|\[![\w-]+\][+-]?|[*_`=]{2,}|!?\[\[|\]\]|\{\{|\}\}|^\|?[\s|:-]+$/gm, ' ')
      .replace(/ (?:::|>>) /g, ': ')
      .replace(/\s+/g, ' ').trim().slice(0, 160);

    /** Fills the cards in, the newest pages first; the list is already usable. */
    async function snippets(host, pages) {
      for (const page of pages.slice(0, MAX_SNIPPETS)) {
        const card = host.querySelector(`[data-open="${CSS.escape(page.id)}"] .pk-nb-card-text`);
        if (!card) return;
        const res = await polykit.notebook.readPage({ id: page.id }).catch(() => null);
        if (res?.success) card.textContent = firstWords(res.page.markdown) || 'Empty page';
      }
    }

    /** Journal lines tagged `@` with this notebook's name. */
    async function captures(host, name) {
      const res = await polykit.notebook.references({ notebook: name }).catch(() => null);
      if (!res?.success || !res.references.length || host.querySelector('h2')?.textContent !== name) return;
      host.querySelector('.pk-nb-captures')?.remove();
      host.insertAdjacentHTML('beforeend', `<section class="pk-nb-captures"><h3 class="pk-nb-panel-title">Recent journal captures</h3>
        <ul class="pk-nb-refs">${res.references.map((r) => `<li>${row(r)}</li>`).join('')}</ul></section>`);
    }

    async function openLink(target) {
      const tree = features().notebookTree;
      const page = tree.pages().find((p) => Refs.fold(p.title) === Refs.fold(target));
      if (page) {
        await features().notebook.openDoc({ kind: 'page', id: page.id });
        return;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(target)) {
        await features().notebook.openDoc({ kind: 'journal', id: target });
        return;
      }
      const create = await pkRoot.PolyKitSheet.confirm({ title: `Create “${target}”?`, text: 'There is no page with this name yet.', confirmLabel: 'Create page' });
      if (!create) return;
      const doc = features().notebookPage.current();
      const res = await polykit.notebook.createNode({ kind: 'page', parentId: doc?.parentId || null, title: target });
      if (!res.success) {
        toast(res.message);
        return;
      }
      await tree.refresh();
      await features().notebook.openDoc({ kind: 'page', id: res.node.id });
    }

    $('study-section-notes')?.addEventListener('click', (e) => {
      const hit = e.target.closest('[data-pop-close], [data-link], [data-tag], [data-ref-id], [data-file], [data-new-page], [data-open], [data-open-notebook], [data-promote], #nb-file-page');
      if (!hit) return;
      const data = hit.dataset;
      if (data.popClose !== undefined) closeTagPopover();
      else if (data.openNotebook !== undefined) openNotebook(data.openNotebook);
      else if (data.promote !== undefined) promote(data.date, Number(data.promote));
      else if (data.link !== undefined) openLink(data.link);
      else if (data.tag !== undefined) openTag(data.tag, hit);
      else if (data.refKind === 'deck') { closeTagPopover(); openDeck(data.refId); }
      else if (data.refId !== undefined) { closeTagPopover(); features().notebook.openDoc({ kind: data.refKind, id: data.refId }); }
      else if (data.file !== undefined) file(data.file);
      else if (data.newPage) features().notebookTree.createPage(data.newPage);
      else if (data.open) {
        const node = features().notebookTree.node(data.open);
        if (node?.kind === 'page') features().notebook.openDoc({ kind: 'page', id: node.id });
        else if (node) folder(node, features().notebookTree.model());
      } else if (hit.id === 'nb-file-page') features().notebookTree.moveToNotebook(features().notebookPage.current().id);
    });
    $('study-section-notes')?.addEventListener('change', (e) => {
      if (e.target.id === 'nb-days') features().notebook.openDoc({ kind: 'journal', id: e.target.value });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && popoverEl && !popoverEl.classList.contains('hidden')) {
        e.stopPropagation();
        closeTagPopover();
      }
    }, true);
    document.addEventListener('mousedown', (e) => {
      if (!popoverEl || popoverEl.classList.contains('hidden')) return;
      if (popoverEl.contains(e.target)) return;
      if (e.target.closest?.('.pk-tag-pill, [data-tag]')) return;
      closeTagPopover();
    });
    pkRoot.addEventListener?.('resize', () => {
      if (popoverEl && !popoverEl.classList.contains('hidden')) positionPopover(popoverEl, popoverAnchor);
    });

    return { document: documentPanels, chips, folder, clear, openNotebook, openLink, openTag, closeTagPopover, openDeck };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookPanels', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
