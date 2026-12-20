// PolyKit renderer feature: what sits around a note — link and tag chips, linked references,
// journal days and filing, and a notebook's own hub page.
(function attachPolyKitFeatureNotebookPanels(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('notebookPanels', function createNotebookPanelsFeature(appCtx) {
    const { polykit, $, esc, toast } = appCtx;
    const Refs = pkRoot.PolyKitNoteRefs;
    const Tree = pkRoot.PolyKitNotebookTree;
    const features = () => appCtx.features;
    let ticket = 0;

    const unique = (values) => [...new Map(values.map((v) => [Refs.fold(v), v])).values()];
    const notebookNamed = (name) => features().notebookTree.notebooks().find((n) => Refs.fold(n.title) === Refs.fold(name));
    let previews = [];

    async function openNotebook(name) {
      const node = notebookNamed(name);
      if (node) await features().notebookTree.open(node.id);
      else toast(`No notebook named “${name}”`);
    }

    function chips(markdown) {
      const host = $('nb-chips');
      if (!host) return;
      const { links, tags, notebooks } = Refs.extract(markdown);
      host.innerHTML = [
        ...unique(notebooks.map((n) => n.name)).filter(notebookNamed)
          .map((n) => `<button type="button" class="pk-nb-chip pk-nb-pill" data-open-notebook="${esc(n)}" dir="auto">@${esc(n)}</button>`),
        ...unique(links.map((l) => l.target)).map((t) => `<button type="button" class="pk-nb-chip" data-link="${esc(t)}" dir="auto">[[${esc(t)}]]</button>`),
        ...unique(tags.map((t) => t.tag)).map((t) => `<button type="button" class="pk-nb-chip is-tag" data-tag="${esc(t)}" dir="auto">#${esc(t)}</button>`),
      ].join('');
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

    function documentPanels(doc) {
      chips(features().notebookPage.markdown());
      journalTools(doc);
      const query = doc.kind === 'page' ? { id: doc.id } : { title: doc.id };
      references($('nb-refs'), query, 'Linked references');
    }

    function clear() {
      ticket += 1;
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
      host.classList.remove('hidden');
      host.innerHTML = `
        <div class="pk-nb-folder-head">
          <h2 dir="auto">${esc(node.title)}</h2>${code ? `<span class="pill pill-neutral mono">${esc(code)}</span>` : ''}
          <button type="button" class="btn btn-primary btn-sm" data-new-page="${esc(node.id)}">New page</button>
        </div>
        ${kids.length
          ? `<ul class="pk-nb-folder-list">${kids.map((k) => `<li><button type="button" class="pk-nb-ref" data-open="${esc(k.id)}"><strong dir="auto">${esc(k.title)}</strong><span>${k.kind === 'notebook' ? 'Notebook' : 'Page'}</span></button></li>`).join('')}</ul>`
          : '<p class="pk-nb-hint">No pages yet. Lines written as <code>front :: back</code> become flashcards in a deck named after this notebook.</p>'}`;
      if (code) references($('nb-refs'), { tag: code }, `Mentions of #${code}`);
      features().notebookRibbon.folder(node.id);
      captures(host, node.title);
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
      const hit = e.target.closest('[data-link], [data-tag], [data-ref-id], [data-file], [data-new-page], [data-open], [data-open-notebook], [data-promote], #nb-file-page');
      if (!hit) return;
      const data = hit.dataset;
      if (data.openNotebook !== undefined) openNotebook(data.openNotebook);
      else if (data.promote !== undefined) promote(data.date, Number(data.promote));
      else if (data.link !== undefined) openLink(data.link);
      else if (data.tag !== undefined) references($('nb-refs'), { tag: data.tag }, `Mentions of #${data.tag}`, true);
      else if (data.refKind === 'deck') openDeck(data.refId);
      else if (data.refId !== undefined) features().notebook.openDoc({ kind: data.refKind, id: data.refId });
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

    const openTag = (tag) => references($('nb-refs'), { tag }, `Mentions of #${tag}`, true);

    return { document: documentPanels, chips, folder, clear, openNotebook, openLink, openTag, openDeck };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookPanels', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
