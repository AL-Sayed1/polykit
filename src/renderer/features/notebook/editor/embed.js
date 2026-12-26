// PolyKit renderer feature: `![[Page]]` draws that page under its line, and `@Notebook` shows as a
// pill. Decorations only: the note keeps the text as written, and an edit made in a card is saved
// to the embedded page's own file.
(function attachPolyKitFeatureNotebookEmbed(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
  const SAVE_DELAY = 1000;
  const NOTEBOOK_RE = /(?<=^|[\s([{,;>"'])@(?:\[\[([^[\]\n]+)\]\]|([\p{L}\p{M}\p{N}_-]+))/gu;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const WIKI_LINK_RE = /(?<![\\!#@])\[\[([^[\]\n]+)\]\]/g;
  const TAG_PILL_RE = /(?<=^|[\s([{,;>"'])#(?:\[\[([^[\]\n]+)\]\]|([\p{L}\p{M}\p{N}_/-]+))/gu;

  const factory = pkRegistry.define('notebookEmbed', function createNotebookEmbedFeature(appCtx) {
    const { polykit, toast } = appCtx;
    const features = () => appCtx.features;
    const cards = new Set();
    // Part of every card's key, so a newly opened note never reuses another note's cards.
    let epoch = 0;

    const trimmed = (text) => String(text || '').replace(/\n+$/, '');
    const dirty = (card) => Boolean(card.view) && trimmed(card.view.markdown()) !== trimmed(card.baseline);

    function button(label, run) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'btn btn-ghost btn-xs';
      el.textContent = label;
      el.addEventListener('click', run);
      return el;
    }

    function status(card, text, actions = []) {
      card.state.textContent = text;
      card.state.append(...actions);
    }

    /** The note on screen: the first link of every embed chain. */
    function rootChain() {
      const note = features().notebookPage.current();
      if (!note) return [];
      return [{ id: note.id, title: note.kind === 'journal' ? 'Journal' : note.title }];
    }

    function notice(card, text, action = null) {
      card.body.textContent = '';
      const p = document.createElement('p');
      p.className = 'pk-transclude-notice';
      p.textContent = text;
      card.body.append(p);
      if (action) card.body.append(action);
      card.open.classList.add('hidden');
      card.edit.classList.add('hidden');
    }

    async function create(card) {
      const res = await polykit.notebook.createNode({ kind: 'page', parentId: features().notebookPage.current()?.parentId || null, title: card.title });
      if (!res.success) {
        toast(res.message);
        return;
      }
      await features().notebookTree.refresh();
      load(card);
    }

    async function load(card) {
      // The note being opened is only known once its text is in the editor.
      await null;
      const chain = card.chain();
      const res = await polykit.notebook.resolvePage({ title: card.title }).catch((err) => ({ success: false, message: err.message }));
      if (card.gone || card.view) return;
      card.missing = res.success && !res.page;
      if (!res.success) {
        notice(card, res.message);
        return;
      }
      const { page } = res;
      if (!page) {
        notice(card, `No page named “${card.title}” yet.`, button('Create page', () => create(card)));
        return;
      }
      if (!pkRoot.PolyKitNoteSections.embedAllowed(chain.map((c) => c.id), page.id)) {
        notice(card, chain.some((c) => c.id === page.id)
          ? `Circular embed: ${[...chain.map((c) => c.title), page.title].join(' → ')}`
          : 'Embeds go three pages deep. Open the page to see the rest.');
        return;
      }
      const inner = [...chain, { id: page.id, title: page.title }];
      card.pageId = page.id;
      card.body.textContent = '';
      const view = await features().notebookPreview.mount(card.body, page.markdown, {
        extensions: [extension(() => inner)],
        onChange: () => changed(card),
        onBlur: () => save(card),
        label: `Embedded page ${page.title}`,
      });
      if (card.gone) {
        view.destroy();
        return;
      }
      Object.assign(card, { view, revision: page.revision, baseline: view.markdown(), conflict: false });
      card.name.textContent = page.title;
      card.name.classList.add('is-link');
      card.name.setAttribute('role', 'button');
      card.name.setAttribute('tabindex', '0');
      card.name.title = `Open “${page.title}”`;
      card.open.classList.remove('hidden');
      card.edit.classList.remove('hidden');
    }

    function changed(card) {
      status(card, 'Editing…');
      clearTimeout(card.timer);
      card.timer = setTimeout(() => save(card), SAVE_DELAY);
    }

    /** Takes the page as it is now on disk, dropping nothing the card has not saved. */
    async function pull(card) {
      const res = await polykit.notebook.readPage({ id: card.pageId }).catch(() => null);
      if (!res?.success || card.gone) return false;
      const { markdown, revision } = res.page;
      if (revision === card.revision) return true;
      const theirs = card.view.normalize(markdown);
      const merged = dirty(card) ? pkRoot.PolyKitNotebookBlocks.mergeChanges(card.baseline, card.view.markdown(), theirs) : theirs;
      if (merged === null) {
        card.conflict = true;
        status(card, 'Changed elsewhere ', [
          button('Reload page', () => {
            card.view.load(markdown);
            Object.assign(card, { conflict: false, revision, baseline: card.view.markdown() });
            status(card, '');
          }),
          button('Keep mine', () => {
            Object.assign(card, { conflict: false, revision, baseline: theirs });
            save(card);
          }),
        ]);
        return false;
      }
      card.revision = revision;
      card.baseline = theirs;
      card.view.replace(merged);
      return true;
    }

    async function write(card) {
      const sent = card.view.markdown();
      const activeLine = card.view.hasFocus() ? card.view.activeLine() : null;
      status(card, 'Saving…');
      const res = await polykit.notebook.writePage({ id: card.pageId, markdown: sent, expectedRevision: card.revision, activeLine })
        .catch((err) => ({ success: false, message: err.message }));
      if (!res.success) {
        if (res.code === 'REVISION_CONFLICT') return !card.gone && (await pull(card)) ? 'retry' : false;
        status(card, 'Not saved');
        toast(res.message);
        return false;
      }
      card.revision = res.revision;
      if (card.gone) return true;
      const current = card.view.markdown();
      card.view.addAnchors(current, pkRoot.PolyKitNotebookBlocks.adoptIds(current, sent, res.markdown));
      card.baseline = current === sent ? card.view.markdown() : res.markdown;
      status(card, 'Saved');
      return true;
    }

    /** False when the card holds an edit that could not be saved. */
    async function save(card) {
      clearTimeout(card.timer);
      while (card.saving) await card.saving;
      if (card.gone || !dirty(card)) return true;
      if (card.conflict) return false;
      card.saving = write(card);
      let result;
      try {
        result = await card.saving;
      } finally {
        card.saving = null;
      }
      return result === 'retry' ? save(card) : result;
    }

    async function flush() {
      const results = await Promise.all([...cards].map(save));
      return results.every(Boolean);
    }

    /** A card removed with its line still saves what was typed in it. */
    function destroy(card) {
      card.gone = true;
      cards.delete(card);
      clearTimeout(card.timer);
      if (!card.view) return;
      const markdown = dirty(card) && !card.conflict ? card.view.markdown() : null;
      queueMicrotask(() => card.view.destroy());
      if (markdown === null) return;
      Promise.resolve(card.saving)
        .then(() => polykit.notebook.writePage({ id: card.pageId, markdown, expectedRevision: card.revision }))
        .then((res) => { if (!res.success) toast(`Your edit to the embedded page “${card.title}” was not saved`); })
        .catch((err) => toast(err.message));
    }

    function build(title, chain) {
      const el = document.createElement('div');
      el.className = 'pk-transclude';
      el.contentEditable = 'false';
      el.dataset.embed = title;
      const head = document.createElement('div');
      head.className = 'pk-transclude-head';
      const icon = document.createElement('span');
      icon.className = 'pk-transclude-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>';
      const openCardPage = async () => {
        if (!card.pageId) return;
        if (await flush()) features().notebook.openDoc({ kind: 'page', id: card.pageId });
      };
      const name = document.createElement('strong');
      name.dir = 'auto';
      name.textContent = title;
      name.addEventListener('click', (e) => {
        if (!card.pageId || e.button !== 0) return;
        e.preventDefault();
        openCardPage();
      });
      name.addEventListener('keydown', (e) => {
        if (!card.pageId || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        openCardPage();
      });
      const state = document.createElement('span');
      state.className = 'pk-transclude-state';
      const card = { el, title, chain, name, state, view: null, gone: false };
      card.edit = button('Edit', async () => {
        const editing = !card.view.editor.isEditable;
        if (!editing && !(await save(card))) return;
        card.view.editor.setEditable(editing, false);
        card.edit.textContent = editing ? 'Done' : 'Edit';
        el.classList.toggle('is-editing', editing);
        if (editing) card.view.focus();
        else status(card, '');
      });
      card.open = button('Open', openCardPage);
      card.edit.title = 'Edit this embedded page inline';
      card.open.title = 'Open this page';
      card.edit.classList.add('hidden');
      card.open.classList.add('hidden');
      head.append(icon, name, state, card.edit, card.open);
      card.body = document.createElement('div');
      card.body.className = 'pk-transclude-body';
      el.append(head, card.body);
      el.pkCard = card;
      cards.add(card);
      load(card);
      return el;
    }

    /** Links, tags and embedded pages as drawn in a note; `embeds: false` leaves embedded pages as their line of text. */
    function decorate(state, chain, focused, { embeds = true } = {}) {
      const { Decoration, DecorationSet } = pkRoot.PolyKitEditorKit;
      const { textblockLines } = pkRoot.PolyKitNotebookLines;
      const { fold, notebookTag } = pkRoot.PolyKitNoteRefs;
      const { embedTarget } = pkRoot.PolyKitNoteSections;
      const pages = new Set(features().notebookTree.pages().map((p) => fold(p.title)));
      const known = new Map(features().notebookTree.notebooks().map((n) => [fold(n.title), n.title]));
      const alt = pkRoot.PolyKitPlatform.isMac() ? 'Option' : 'Alt';
      const { from: selFrom, to: selTo } = state.selection;
      const seen = new Map();
      const out = [];
      let redraws = false;
      // The brackets show only while the caret is in the link.
      const editingSpan = (from, to) => focused && selFrom <= to && selTo >= from;
      const hide = (from, to) => { if (to > from) out.push(Decoration.inline(from, to, { class: 'pk-link-mark' })); };
      state.doc.descendants((node, pos) => {
        if (!node.isTextblock) return true;
        if (node.type.name === 'codeBlock') return false;
        const lines = textblockLines(node, pos);
        for (const line of lines) {
          const matchedSpans = [];
          const overlaps = (start, end) => matchedSpans.some(([s, e]) => start < e && end > s);
          for (const hit of line.text.matchAll(NOTEBOOK_RE)) {
            const name = known.get(fold(hit[1] || hit[2]));
            if (!name || !notebookTag(name)) continue;
            const s = line.from + hit.index;
            const e = s + hit[0].length;
            matchedSpans.push([s, e]);
            redraws = true;
            const boxed = hit[0].startsWith('@[[') && !editingSpan(s, e);
            if (boxed) {
              hide(s, s + 3);
              hide(e - 2, e);
            }
            out.push(Decoration.inline(boxed ? s + 3 : s, boxed ? e - 2 : e, {
              class: 'pk-nb-pill', 'data-notebook': name, 'data-tip': `Click to open the notebook (${alt}+click to edit)`,
            }));
          }
          for (const hit of line.text.matchAll(WIKI_LINK_RE)) {
            const target = String(hit[1] || '').split('|')[0].trim();
            if (!target) continue;
            const s = line.from + hit.index;
            const e = s + hit[0].length;
            if (overlaps(s, e)) continue;
            matchedSpans.push([s, e]);
            redraws = true;
            const open = editingSpan(s, e);
            // [[Page|shown words]] shows only the words.
            const shown = open ? s : s + 2 + (hit[1].includes('|') && hit[1].split('|')[1].trim() ? hit[1].indexOf('|') + 1 : 0);
            if (!open) {
              hide(s, shown);
              hide(e - 2, e);
            }
            out.push(Decoration.inline(shown, open ? e : e - 2, {
              class: `pk-wiki-link${pages.has(fold(target)) || DATE_RE.test(target) ? '' : ' is-missing'}`,
              'data-wiki-link': target,
            }));
          }
          for (const hit of line.text.matchAll(TAG_PILL_RE)) {
            const rawTag = String(hit[1] || hit[2] || '').trim();
            if (!rawTag || (!hit[1] && !/\p{L}/u.test(rawTag))) continue;
            const s = line.from + hit.index;
            const e = s + hit[0].length;
            if (overlaps(s, e)) continue;
            matchedSpans.push([s, e]);
            out.push(Decoration.inline(s, e, {
              class: 'pk-tag-pill', 'data-tag-pill': rawTag, 'data-tip': `Click to browse mentions of #${rawTag} (${alt}+click to edit)`,
            }));
          }
          const title = embeds && embedTarget(line.text);
          if (!title) continue;
          redraws = true;
          const n = (seen.get(title) || 0) + 1;
          seen.set(title, n);
          if (lines.length === 1) {
            const editing = focused && selFrom <= pos + node.nodeSize - 1 && selTo >= pos + 1;
            out.push(Decoration.node(pos, pos + node.nodeSize, { class: editing ? 'pk-transclude-src' : 'pk-transclude-src is-hidden' }));
          }
          out.push(Decoration.widget(pos + node.nodeSize, () => build(title, chain), {
            key: `embed:${epoch}:${n}:${title}`,
            side: 1,
            stopEvent: () => true,
            ignoreSelection: true,
            destroy: (dom) => destroy(dom.pkCard),
          }));
        }
        return false;
      });
      return { set: DecorationSet.create(state.doc, out), redraws };
    }

    function pillFromTarget(rawTarget) {
      const el = rawTarget?.nodeType === 1 ? rawTarget : rawTarget?.parentElement;
      if (!el?.closest) return null;
      const tag = el.closest('.pk-tag-pill');
      if (tag?.dataset?.tagPill) return { kind: 'tag', value: tag.dataset.tagPill, anchorRect: rectOf(tag) };
      const pill = el.closest('.pk-nb-pill');
      if (pill?.dataset?.notebook) return { kind: 'notebook', value: pill.dataset.notebook, anchorRect: rectOf(pill) };
      const link = el.closest('.pk-wiki-link');
      if (link?.dataset?.wikiLink) return { kind: 'link', value: link.dataset.wikiLink, anchorRect: rectOf(link) };
      return null;
    }

    function rectOf(el) {
      const r = el?.getBoundingClientRect?.();
      if (!r || (!r.width && !r.height)) return null;
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    }

    function activatePill(hit) {
      if (!hit) return false;
      const panels = features().notebookPanels;
      if (hit.kind === 'tag') {
        panels.openTag?.(hit.value, hit.anchorRect);
        return true;
      }
      if (hit.kind === 'notebook') {
        panels.openNotebook?.(hit.value);
        return true;
      }
      if (hit.kind === 'link') {
        panels.openLink?.(hit.value);
        return true;
      }
      return false;
    }

    function extension(chain = rootChain) {
      const Kit = pkRoot.PolyKitEditorKit;
      const key = new Kit.PluginKey('pkEmbed');
      features().notebookCommands.add({
        id: 'embed',
        icon: 'embed',
        group: 'Pages',
        hint: '![[',
        label: 'Embed a page',
        keywords: 'transclude include ![[ link',
        run: (e) => {
          const { $from, empty } = e.state.selection;
          if (empty && $from.parent.content.size) e.chain().focus().setTextSelection($from.end()).keyboardShortcut('Enter').run();
          e.chain().focus().insertContent({ type: 'text', text: '![[' }).run();
        },
      });
      return Kit.Extension.create({
        name: 'pkEmbed',
        addProseMirrorPlugins() {
          let editorView = null;
          let redraws = false;
          return [new Kit.Plugin({
            key,
            view: (v) => {
              editorView = v;
              return {};
            },
            props: {
              decorations: (state) => {
                const built = decorate(state, chain, Boolean(editorView?.hasFocus()));
                redraws = built.redraws;
                return built.set;
              },
              handleDOMEvents: {
                focus(v) {
                  if (redraws) v.dispatch(v.state.tr.setMeta(key, true));
                  return false;
                },
                blur(v) {
                  if (redraws) v.dispatch(v.state.tr.setMeta(key, true));
                  return false;
                },
                // A plain click on a pill opens it, like a link, so the press must not move the caret into the pill
                // (that would open the typing menu, left behind after the page changes). Alt+click edits.
                mousedown(_v, event) {
                  if (event.button !== 0 || event.altKey || !pillFromTarget(event.target)) return false;
                  event.preventDefault();
                  return true;
                },
                click(_v, event) {
                  if (event.button !== 0 || event.altKey) return false;
                  const hit = pillFromTarget(event.target);
                  if (!hit) return false;
                  event.preventDefault();
                  return activatePill(hit);
                },
              },
            },
          })];
        },
      });
    }

    /** A page changed on disk, or the tree did. */
    function onChanged(change) {
      for (const card of cards) {
        if (change.kind === 'page' && card.pageId === change.id && card.view && !card.saving) pull(card);
        else if (change.kind === 'tree' && card.missing) load(card);
      }
    }

    return { extension, flush, onChanged, draw: (state) => decorate(state, [], false, { embeds: false }).set, reset: () => { epoch += 1; } };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookEmbed', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
