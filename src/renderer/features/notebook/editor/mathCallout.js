// PolyKit renderer feature: draws math (KaTeX) and callouts over the stored source.
// Decorations only, so the Markdown is never changed; the source shows while the caret is in it.
(function attachPolyKitFeatureNotebookMath(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');

  const INLINE_MATH_RE = /\$\$([^$\n]+?)\$\$|\$(?![\s$])((?:\\.|[^$\\\n])*?)(?<!\s)\$(?!\d)/g;
  const CALLOUT_RE = /^\[!([A-Za-z-]+)\][+-]?/;
  const CALLOUT_KINDS = {
    note: 'note', info: 'note', abstract: 'note', summary: 'note', quote: 'note',
    tip: 'tip', hint: 'tip', success: 'tip', example: 'tip',
    important: 'important', question: 'important',
    warning: 'warning', caution: 'warning', attention: 'warning',
    danger: 'danger', error: 'danger', bug: 'danger', failure: 'danger',
  };

  /** `$…$` spans of one line: [{ from, to, source, display }] as offsets. Escaped dollars are skipped. */
  function mathSpans(text) {
    const clean = String(text).replace(/\\\$/g, '￼￼');
    return [...clean.matchAll(INLINE_MATH_RE)].map((m) => ({
      from: m.index,
      to: m.index + m[0].length,
      source: m[1] ?? m[2],
      display: m[1] !== undefined,
    }));
  }

  const calloutKind = (text) => {
    const match = CALLOUT_RE.exec(String(text));
    return match ? { kind: CALLOUT_KINDS[match[1].toLowerCase()] || 'note', name: match[1].toLowerCase(), length: match[0].length } : null;
  };

  // The print page reads the same syntax.
  pkRoot.PolyKitNotebookMathSyntax = { mathSpans, calloutKind };

  const factory = pkRegistry.define('notebookMath', function createNotebookMathFeature(appCtx) {
    function render(host, source, display) {
      host.textContent = source;
      if (pkRoot.katex) pkRoot.katex.render(source, host, { displayMode: display, trust: false, throwOnError: false, strict: 'ignore' });
    }

    function preview(source, display, pos) {
      return (view) => {
        const el = document.createElement(display ? 'div' : 'span');
        el.className = display ? 'pk-math pk-math-block' : 'pk-math';
        el.contentEditable = 'false';
        el.setAttribute('aria-label', `Math: ${source}`);
        render(el, source, display);
        el.addEventListener('mousedown', (e) => {
          e.preventDefault();
          view.dispatch(view.state.tr.setSelection(pkRoot.PolyKitEditorKit.TextSelection.create(view.state.doc, pos)));
          view.focus();
        });
        return el;
      };
    }

    /** The icon, and the kind's name when the callout has no title of its own. */
    const calloutTitle = ({ kind, name }, titled) => () => {
      const el = document.createElement('span');
      el.className = 'pk-callout-title pk-callout-icon';
      el.contentEditable = 'false';
      el.innerHTML = pkRoot.PolyKitIcons.svg({ note: 'info', tip: 'tip', important: 'star', warning: 'warning', danger: 'warning' }[kind], 17);
      if (!titled) el.append(name[0].toUpperCase() + name.slice(1));
      return el;
    };

    // The source shows only under a caret the user is actually using.
    function decorate(state, requestKatex, focused, onDrawn) {
      const { Decoration, DecorationSet } = pkRoot.PolyKitEditorKit;
      const { textblockLines } = pkRoot.PolyKitNotebookLines;
      const { from: selFrom, to: selTo } = state.selection;
      const touched = (from, to) => focused && selFrom <= to && selTo >= from;
      const out = [];
      let math = false;
      let source = false; // something here shows its source under the caret
      state.doc.descendants((node, pos) => {
        if (node.type.name === 'blockquote') {
          const first = node.firstChild;
          const callout = first?.isTextblock && calloutKind(first.textContent);
          if (callout) {
            out.push(Decoration.node(pos, pos + node.nodeSize, { class: `pk-callout pk-callout-${callout.kind}` }));
            source = true;
            const [line] = textblockLines(first, pos + 1);
            const typed = line.from + callout.length;
            const titled = Boolean(line.text.slice(callout.length).trim());
            if (touched(line.from, line.to)) out.push(Decoration.inline(line.from, typed, { class: 'pk-callout-marker' }));
            else {
              out.push(Decoration.inline(line.from, typed, { class: 'pk-link-mark' }));
              out.push(Decoration.widget(line.from, calloutTitle(callout, titled), { side: -1, key: `callout:${callout.kind}:${titled ? '' : callout.name}` }));
            }
            if (titled) out.push(Decoration.inline(typed, line.to, { class: 'pk-callout-title' }));
          }
          return true;
        }
        if (node.type.name === 'codeBlock') {
          if (node.attrs.language !== '$$') {
            out.push(Decoration.node(pos, pos + node.nodeSize, { spellcheck: 'false' }));
            return false;
          }
          math = true;
          const end = pos + node.nodeSize;
          const editing = touched(pos + 1, end - 1);
          out.push(Decoration.node(pos, end, { class: editing ? 'pk-math-source' : 'pk-math-source is-hidden' }));
          if (node.textContent.trim()) {
            out.push(Decoration.widget(end, preview(node.textContent, true, pos + 1), { side: -1, key: `math-b:${node.textContent}:${pos}:${Boolean(pkRoot.katex)}` }));
          }
          return false;
        }
        if (!node.isTextblock) return true;
        for (const line of textblockLines(node, pos)) {
          for (const span of mathSpans(line.text)) {
            const from = line.from + span.from;
            const to = line.from + span.to;
            math = true;
            if (touched(from, to)) continue;
            out.push(Decoration.inline(from, to, { class: 'pk-math-hidden' }));
            out.push(Decoration.widget(from, preview(span.source, span.display, from + 1), { side: -1, key: `math:${span.source}:${from}:${Boolean(pkRoot.katex)}` }));
          }
        }
        return false;
      });
      if (math && !pkRoot.katex) requestKatex();
      onDrawn(math || source);
      return DecorationSet.create(state.doc, out);
    }

    function extension() {
      const Kit = pkRoot.PolyKitEditorKit;
      const key = new Kit.PluginKey('pkMath');
      return Kit.Extension.create({
        name: 'pkMath',
        addProseMirrorPlugins() {
          let view = null;
          let asked = false;
          let drawn = false;
          const redraw = (v) => {
            if (drawn) v.dispatch(v.state.tr.setMeta(key, true));
            return false;
          };
          const requestKatex = () => {
            if (asked) return;
            asked = true;
            appCtx.features.notebookVendor.load('katex')
              .then(() => view && !view.isDestroyed && view.dispatch(view.state.tr.setMeta(key, true)))
              .catch(() => { asked = false; });
          };
          return [new Kit.Plugin({
            key,
            view: (editorView) => {
              view = editorView;
              return {};
            },
            props: {
              decorations: (state) => decorate(state, requestKatex, Boolean(view?.hasFocus()), (any) => { drawn = any; }),
              handleDOMEvents: { focus: redraw, blur: redraw },
            },
          })];
        },
      });
    }

    return { extension };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookMath', factory, mathSpans, calloutKind };
  }
})(typeof window !== 'undefined' ? window : globalThis);
