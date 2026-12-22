// PolyKit renderer feature: find and replace in the open note. A small bar at the top of the note; every match is
// marked, and Replace All is one step for undo.
(function attachPolyKitFeatureNotebookFind(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
  // Card anchors are out of sight, so they are never found or replaced.
  const ANCHOR_RE = /[ \t]\^b-[0-9a-z]{6,12}(?=[ \t]*(?:\n|$))/g;
  const WORD = '[\\p{L}\\p{N}\\p{M}_]';
  const HOLE = '￼';

  /** The pattern for a search as typed, or null for an empty one. */
  function pattern(query, { matchCase = false, wholeWord = false } = {}) {
    if (!query) return null;
    const text = query.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
    return new RegExp(wholeWord ? `(?<!${WORD})${text}(?!${WORD})` : text, matchCase ? 'gu' : 'giu');
  }

  /** The matches in a document: [{ from, to }]. */
  function hitsIn(doc, query, options) {
    const re = pattern(query, options);
    const out = [];
    if (!re) return out;
    doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      let text = '';
      node.forEach((child) => { text += child.isText ? child.text : child.type.name === 'hardBreak' ? '\n' : HOLE.repeat(child.nodeSize); });
      for (const match of text.replace(ANCHOR_RE, (anchor) => HOLE.repeat(anchor.length)).matchAll(re)) {
        out.push({ from: pos + 1 + match.index, to: pos + 1 + match.index + match[0].length });
      }
      return false;
    });
    return out;
  }

  const factory = pkRegistry.define('notebookFind', function createNotebookFindFeature(appCtx) {
    const { $, toast } = appCtx;
    const bar = $('nb-find');
    const field = (name) => bar.querySelector(`[data-find="${name}"]`);
    let view = null;
    let key = null;
    let replaced = 0; // by the last Replace All, until something else is searched

    const isOpen = () => Boolean(bar) && !bar.classList.contains('hidden');
    const pressed = (name) => field(name).getAttribute('aria-pressed') === 'true';
    const search = (doc) => (isOpen() ? hitsIn(doc, field('query').value, { matchCase: pressed('case'), wholeWord: pressed('word') }) : []);
    const found = () => (key && key.getState(view.state)) || { hits: [], at: -1 };

    /** The first match at or after `pos`, going round to the start. */
    const nearest = (hits, pos) => (hits.length ? Math.max(0, hits.findIndex((h) => h.from >= pos)) : -1);

    function show(next, { scroll = false } = {}) {
      view.dispatch(view.state.tr.setMeta(key, next).setMeta('addToHistory', false));
      const { hits, at } = next;
      const typed = field('query').value;
      field('count').textContent = hits.length ? `${at + 1} of ${hits.length}` : replaced ? `${replaced} replaced` : typed ? 'No results' : '';
      bar.classList.toggle('is-empty', Boolean(typed) && !hits.length && !replaced);
      for (const name of ['previous', 'next', 'one', 'all']) field(name).disabled = !hits.length;
      if (!scroll || !hits.length) return;
      appCtx.features.notebookFold.reveal(hits[at].from);
      const mark = view.dom.querySelector('.pk-find-hit.is-on');
      const box = mark?.getBoundingClientRect();
      const pane = $('nb-main').getBoundingClientRect();
      // The bar covers the top of the note.
      if (box && (box.top < pane.top + 90 || box.bottom > pane.bottom - 30)) mark.scrollIntoView({ block: 'center' });
    }

    /** Searches again, staying at the match nearest to `pos`. */
    function refresh(pos = found().hits[found().at]?.from ?? view?.state.selection.from ?? 0, options = {}) {
      if (!isOpen() || !view) return;
      const hits = search(view.state.doc);
      show({ hits, at: nearest(hits, pos) }, options);
    }

    function step(by) {
      const { hits, at } = found();
      if (hits.length) show({ hits, at: (at + by + hits.length) % hits.length }, { scroll: true });
    }

    function open({ replace = false } = {}) {
      if (!bar || !view || !appCtx.features.notebookPage.current()) return;
      const { from, to, empty } = view.state.selection;
      const selected = empty ? '' : view.state.doc.textBetween(from, to, '\n');
      const fresh = !isOpen();
      replaced = 0;
      bar.classList.remove('hidden');
      $('nb-find-open')?.setAttribute('aria-pressed', 'true');
      if (replace || fresh) expand(replace);
      if (selected && !selected.includes('\n') && selected.length <= 200 && (fresh || view.hasFocus())) field('query').value = selected;
      field('query').focus();
      field('query').select();
      refresh(from, { scroll: Boolean(field('query').value) });
    }

    function close({ focus = true } = {}) {
      if (!isOpen()) return;
      const { hits, at } = found();
      bar.classList.add('hidden');
      $('nb-find-open')?.setAttribute('aria-pressed', 'false');
      if (!view) return;
      const { TextSelection } = pkRoot.PolyKitEditorKit;
      const tr = view.state.tr.setMeta(key, { hits: [], at: -1 }).setMeta('addToHistory', false);
      // Back to writing, with the match found last selected.
      if (focus && hits[at]) tr.setSelection(TextSelection.create(tr.doc, hits[at].from, hits[at].to));
      view.dispatch(tr);
      if (focus) view.focus();
    }

    /** What the keyboard shortcut does: opens the bar, goes to it, or closes it when it is in use. */
    function toggle({ replace = false } = {}) {
      const using = isOpen() && bar.contains(document.activeElement);
      if (using && (!replace || !field('replacing').classList.contains('hidden'))) close();
      else open({ replace });
    }

    function expand(on) {
      field('replacing').classList.toggle('hidden', !on);
      field('more').setAttribute('aria-expanded', String(on));
      field('more').title = on ? 'Hide replace' : 'Show replace';
    }

    const swap = (tr, { from, to }, text) => (text ? tr.insertText(text, from, to) : tr.delete(from, to));

    function replaceOne() {
      const { hits, at } = found();
      if (!hits[at]) return;
      const text = field('with').value;
      view.dispatch(swap(view.state.tr, hits[at], text));
      refresh(hits[at].from + text.length, { scroll: true });
    }

    function replaceAll() {
      const { hits } = found();
      if (!hits.length) return;
      const text = field('with').value;
      const { tr } = view.state;
      for (let i = hits.length - 1; i >= 0; i -= 1) swap(tr, hits[i], text);
      view.dispatch(tr);
      replaced = hits.length;
      refresh(0);
      toast(`Replaced ${hits.length} ${hits.length === 1 ? 'match' : 'matches'}`, { actionLabel: 'Undo', onAction: () => appCtx.features.notebookPage.undo() });
    }

    function extension() {
      const Kit = pkRoot.PolyKitEditorKit;
      key = new Kit.PluginKey('pkFind');
      return Kit.Extension.create({
        name: 'pkFind',
        addProseMirrorPlugins: () => [new Kit.Plugin({
          key,
          state: {
            init: () => ({ hits: [], at: -1 }),
            apply(tr, value) {
              const next = tr.getMeta(key);
              if (next) return next;
              if (!tr.docChanged || !value.hits.length) return value;
              const moved = value.hits.map((h) => ({ from: tr.mapping.map(h.from, 1), to: tr.mapping.map(h.to, -1) }));
              return { hits: moved.filter((h) => h.to > h.from), at: value.at };
            },
          },
          view: (editorView) => {
            view = editorView;
            let timer = null;
            return {
              // Typing in the note changes what matches.
              update(_, before) {
                if (!isOpen() || before.doc === view.state.doc) return;
                clearTimeout(timer);
                timer = setTimeout(refresh, 120);
              },
              destroy: () => clearTimeout(timer),
            };
          },
          props: {
            decorations(state) {
              const { hits, at } = key.getState(state);
              if (!hits.length) return null;
              return Kit.DecorationSet.create(state.doc, hits.map((h, i) => Kit.Decoration.inline(h.from, h.to, { class: `pk-find-hit${i === at ? ' is-on' : ''}` })));
            },
          },
        })],
      });
    }

    if (bar) {
      $('nb-find-open').title = `Find and replace (${pkRoot.PolyKitPlatform.formatShortcut('Mod+F')})`;
      const actions = {
        more: () => {
          expand(field('replacing').classList.contains('hidden'));
          (field('replacing').classList.contains('hidden') ? field('query') : field('with')).focus();
        },
        case: () => flip('case'),
        word: () => flip('word'),
        previous: () => step(-1),
        next: () => step(1),
        close: () => close(),
        one: replaceOne,
        all: replaceAll,
      };
      const flip = (name) => {
        field(name).setAttribute('aria-pressed', String(!pressed(name)));
        replaced = 0;
        refresh(undefined, { scroll: true });
      };
      bar.addEventListener('submit', (e) => e.preventDefault());
      bar.addEventListener('input', (e) => {
        if (e.target !== field('query')) return;
        replaced = 0;
        refresh(view?.state.selection.from, { scroll: true });
      });
      bar.addEventListener('click', (e) => {
        const button = e.target.closest('button[data-find]');
        if (button) actions[button.dataset.find]();
      });
      bar.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') close();
        else if (e.key === 'Enter' && e.target === field('query')) step(e.shiftKey ? -1 : 1);
        else if (e.key === 'Enter' && e.target === field('with')) replaceOne();
        else return;
        e.preventDefault();
        e.stopPropagation();
      });
      $('nb-find-open').addEventListener('click', () => (isOpen() ? close() : open()));
    }

    return { extension, open, close, toggle, refresh, isOpen };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'notebookFind', factory, hitsIn, pattern };
})(typeof window !== 'undefined' ? window : globalThis);
