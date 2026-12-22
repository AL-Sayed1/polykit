// PolyKit renderer feature: draws card lines (cloze blanks and the arrow between front and back) and embedded questions.
// Decorations only: the Markdown stays the source. Cloze braces, separators and question lines show
// as written only under the caret. Block anchors stay hidden, so the caret is kept out of them.
(function attachPolyKitFeatureNotebookRecall(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../../core/features.js');

  // One space only: a space typed before the anchor belongs to the text, not to what is hidden.
  const ANCHOR_RE = /[ \t]\^b-[0-9a-z]{6,12}[ \t]*$/;
  const KINDS = new Set(['flashcard', 'cloze']);

  const CLOZE_RE = /\{\{(?:c\d+::)?([^{}]+?)\}\}/g;
  const SEPARATOR_RE = /[ \t](::|>>)[ \t]/;

  /** The cloze spans and the front/back separator of a card line, in document positions. */
  function lineMarks(line, kind) {
    if (kind === 'cloze') {
      return {
        clozes: [...line.text.matchAll(CLOZE_RE)].map((m) => {
          const from = line.from + m.index;
          const to = from + m[0].length;
          return { from, to, openTo: to - 2 - m[1].length, closeFrom: to - 2 };
        }),
        sep: null,
      };
    }
    const hit = SEPARATOR_RE.exec(line.text.replace(CLOZE_RE, (m) => 'x'.repeat(m.length)));
    return { clozes: [], sep: hit ? { from: line.from + hit.index + 1, to: line.from + hit.index + 3 } : null };
  }

  /**
   * The recall blocks of a document: card lines [{ type: 'card', kind, id, to, anchor, clozes, sep }],
   * other anchored lines [{ type: 'anchor', anchor }] and embedded questions
   * [{ type: 'embed', id, pos, end }]. Code, headings and tables never make cards.
   */
  function recallBlocks(doc, parse, textblockLines) {
    const out = [];
    doc.descendants((node, pos) => {
      if (['codeBlock', 'heading', 'table'].includes(node.type.name)) return false;
      if (node.type.name === 'pkQuestion') {
        out.push({ type: 'embed', id: node.attrs.id, pos, end: pos + node.nodeSize });
        return false;
      }
      if (!node.isTextblock) return true;
      for (const line of textblockLines(node, pos)) {
        const found = ANCHOR_RE.exec(line.text);
        // An anchor alone on a line stays visible, so it can be removed.
        const anchor = found && found.index > 0 ? { from: line.from + found.index, to: line.to, line: line.from } : null;
        const block = parse(line.text).blocks[0];
        if (!block || !KINDS.has(block.kind)) {
          if (anchor) out.push({ type: 'anchor', anchor });
          continue;
        }
        out.push({ type: 'card', kind: block.kind, id: block.id || null, to: line.to, anchor, ...lineMarks(line, block.kind) });
      }
      return false;
    });
    return out;
  }

  /**
   * Whether the text just typed on a line (up to the caret) ends in the `>> ` that separates a card's two sides. It is
   * turned into `:: `, so there is one way to write a card. A `>>` in the answer or in code stays as typed.
   */
  function endsInOldSeparator(text, parse) {
    const line = text.slice(text.lastIndexOf('\n') + 1);
    return /[ \t]>>[ \t]$/.test(line) && parse(`${line}x`).blocks[0]?.back === 'x';
  }

  /**
   * Where the selection may rest given the hidden anchors, or null when it is fine. A caret never
   * sits inside one: moving right past it goes to the next line. A selection that takes only the end
   * of a card line leaves the anchor out; selecting the whole line takes it.
   */
  function guardSelection({ anchor, head }, anchors, { from: wasAt = null, nextStart }) {
    const inside = (pos) => anchors.find((a) => pos > a.from && pos <= a.to);
    if (anchor === head) {
      const hit = inside(head);
      if (!hit) return null;
      const next = wasAt === hit.from ? nextStart(hit) : null;
      const pos = next ?? hit.from;
      return { anchor: pos, head: pos };
    }
    const end = Math.max(anchor, head);
    const hit = inside(end);
    if (!hit || Math.min(anchor, head) <= hit.line) return null;
    return anchor > head ? { anchor: hit.from, head } : { anchor, head: hit.from };
  }

  const factory = pkRegistry.define('notebookRecall', function createNotebookRecallFeature(appCtx) {
    const { polykit } = appCtx;
    let cards = new Map();
    let cardsFor = null;
    let view = null;
    let key = null;
    let timer = null;
    // True while the last key pressed was the arrow that moves forward through the text.
    let stepping = false;
    // True from a key that must act after a hidden anchor until the document changes or the key is
    // released. A flag rather than a transaction mark: other plugins' follow-ups lose the mark.
    let held = false;

    const redraw = () => view && !view.isDestroyed && view.dispatch(view.state.tr.setMeta(key, true));

    async function load() {
      const doc = appCtx.features.notebookPage.current();
      if (!doc) return;
      const res = await polykit.notebook.cards({ pageId: doc.id }).catch(() => null);
      if (!res?.success || appCtx.features.notebookPage.current()?.id !== doc.id) return;
      cards = new Map(res.cards.map((c) => [c.blockId, c]));
      cardsFor = doc.id;
      appCtx.features.notebookRibbon?.setPracticeCount?.(cards.size);
      redraw();
    }

    /** Debounced: a save and a deck change often arrive together. */
    function refresh() {
      clearTimeout(timer);
      timer = setTimeout(load, 120);
    }

    const entryFor = (id) => (cardsFor === appCtx.features.notebookPage.current()?.id ? cards.get(id) : null);

    const blocksOf = (doc) => recallBlocks(doc, pkRoot.PolyKitNotebookBlocks.parse, pkRoot.PolyKitNotebookLines.textblockLines);
    const anchorsOf = (doc) => blocksOf(doc).map((b) => b.anchor).filter(Boolean);

    function decorate(state, focused) {
      const { Decoration, DecorationSet } = pkRoot.PolyKitEditorKit;
      const { from, to } = state.selection;
      const touched = (span) => focused && from <= span.to && to >= span.from;
      const out = [];
      const mark = (a, b, name) => out.push(Decoration.inline(a, b, { class: name }));
      for (const block of blocksOf(state.doc)) {
        if (block.anchor) mark(block.anchor.from, block.anchor.to, 'pk-anchor');
        if (block.type === 'anchor') continue;
        if (block.type === 'card') {
          for (const cloze of block.clozes) {
            const raw = touched(cloze);
            mark(cloze.from, cloze.openTo, raw ? 'pk-cloze-raw' : 'pk-cloze-mark');
            if (!raw) mark(cloze.openTo, cloze.closeFrom, 'pk-cloze');
            mark(cloze.closeFrom, cloze.to, raw ? 'pk-cloze-raw' : 'pk-cloze-mark');
          }
          if (block.sep) mark(block.sep.from, block.sep.to, touched(block.sep) ? 'pk-cloze-raw' : 'pk-sep');
          continue;
        }
        // The card's node view draws whatever the deck holds now.
        out.push(Decoration.node(block.pos, block.end, {}, { pkEntry: (block.id && entryFor(block.id)) || null }));
      }
      return DecorationSet.create(state.doc, out);
    }

    /** Joining lines can leave an anchor in the middle of one: it goes back to the end. */
    function rehomeAnchors(transactions, oldState, tr) {
      const { documentLines } = pkRoot.PolyKitNotebookLines;
      for (const anchor of anchorsOf(oldState.doc).reverse()) {
        const text = oldState.doc.textBetween(anchor.from, anchor.to);
        let { from, to } = anchor;
        for (const step of transactions) {
          from = step.mapping.map(from, 1);
          to = step.mapping.map(to, -1);
        }
        from = tr.mapping.map(from, 1);
        to = tr.mapping.map(to, -1);
        if (to - from !== text.length || tr.doc.textBetween(from, to) !== text) continue;
        const line = documentLines(tr.doc).find((l) => l.from <= from && l.to >= to);
        if (!line) continue;
        const rest = tr.doc.textBetween(to, line.to, '', '\ufffc');
        if (!rest.trim()) continue;
        // Two cards joined into one line: the first one's identity is kept.
        const other = ANCHOR_RE.exec(rest);
        if (other) tr.delete(line.to - other[0].length, line.to);
        const end = other ? line.to - other[0].length : line.to;
        tr.delete(from, to).insertText(text, end - text.length);
      }
    }

    function keepClear(transactions, oldState, newState) {
      const changed = transactions.some((t) => t.docChanged);
      if (held && !changed) return null;
      held = false;
      const { TextSelection } = pkRoot.PolyKitEditorKit;
      const tr = newState.tr;
      if (changed) rehomeAnchors(transactions, oldState, tr);
      const move = guardSelection(tr.selection, anchorsOf(tr.doc), {
        // Only a step forward leaves the line; End or a click stops at the end of its text.
        from: stepping && !changed && oldState.selection.empty ? oldState.selection.head : null,
        nextStart: (hit) => {
          if (hit.to + 1 > tr.doc.content.size) return null;
          const next = TextSelection.near(tr.doc.resolve(hit.to + 1), 1).head;
          return next > hit.to ? next : null;
        },
      });
      if (move) tr.setSelection(TextSelection.create(tr.doc, move.anchor, move.head));
      return tr.docChanged || move ? tr : null;
    }

    function extension() {
      const Kit = pkRoot.PolyKitEditorKit;
      key = new Kit.PluginKey('pkRecall');
      return Kit.Extension.create({
        name: 'pkRecall',
        // Before the list and paragraph keymaps, so `???` is seen first.
        priority: 1000,
        addKeyboardShortcuts() {
          return {
            'Mod-Shift-c': () => {
              appCtx.features.notebookCommands.cloze(this.editor);
              return true;
            },
          };
        },
        addInputRules() {
          return [new Kit.InputRule({
            find: (text) => (endsInOldSeparator(text, pkRoot.PolyKitNotebookBlocks.parse) ? { index: text.length - 3, text: text.slice(-3) } : null),
            handler: ({ state, range }) => {
              const { $from } = state.selection;
              // Headings and tables never hold cards.
              if ($from.parent.type.name !== 'paragraph' || Array.from({ length: $from.depth }, (_, d) => $from.node(d).type.name).includes('table')) return null;
              state.tr.insertText(':: ', range.from, range.to);
              return undefined;
            },
          })];
        },
        addProseMirrorPlugins() {
          const { editor } = this;
          return [new Kit.Plugin({
            key,
            view: (editorView) => {
              view = editorView;
              return {};
            },
            appendTransaction: keepClear,
            props: {
              nodeViews: { pkQuestion: (...args) => appCtx.features.notebookQuestion.view(...args) },
              // Typing over a selected card would replace it; Delete and Backspace remove it.
              handleTextInput: (editorView) => editorView.state.selection.node?.type.name === 'pkQuestion',
              decorations: (state) => decorate(state, Boolean(view?.hasFocus())),
              handleDOMEvents: {
                mousedown: () => {
                  stepping = false;
                  held = false;
                  return false;
                },
                keyup: () => {
                  held = false;
                  return false;
                },
              },
              handleKeyDown(editorView, event) {
                const { $head } = editorView.state.selection;
                const dom = editorView.domAtPos($head.pos).node;
                const rtl = pkRoot.getComputedStyle(dom.nodeType === 1 ? dom : dom.parentElement).direction === 'rtl';
                stepping = event.key === (rtl ? 'ArrowLeft' : 'ArrowRight') && !event.ctrlKey && !event.metaKey && !event.altKey;
                if (!['Enter', 'Delete'].includes(event.key) || event.isComposing) return false;
                const { state } = editorView;
                const { $from, empty, head } = state.selection;
                if (!empty) return false;
                // Breaking or joining at the end of a card line happens after its hidden anchor.
                const hit = anchorsOf(state.doc).find((a) => a.from === head);
                if (hit) {
                  held = true;
                  editorView.dispatch(state.tr.setSelection(Kit.TextSelection.create(state.doc, hit.to)));
                  return false;
                }
                if (event.key !== 'Enter' || event.shiftKey || $from.parent.type.name !== 'paragraph' || $from.parent.textContent.trim() !== '???') return false;
                editorView.dispatch(state.tr.delete($from.start(), $from.end()));
                appCtx.features.notebookQuestion.create(editor);
                return true;
              },
            },
          })];
        },
      });
    }

    return { extension, refresh, draw: (state) => decorate(state, false) };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookRecall', factory, recallBlocks, guardSelection, endsInOldSeparator };
  }
})(typeof window !== 'undefined' ? window : globalThis);
