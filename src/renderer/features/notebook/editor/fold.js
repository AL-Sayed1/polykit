// PolyKit renderer feature: collapsible headings. A heading folds everything under it up to the next
// heading of its level or higher. View only: the note is not changed, and what was folded is
// remembered for each note on this device.
(function attachPolyKitFeatureNotebookFold(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');

  const PREF = 'polykit_notes_folds';
  const REMEMBERED = 200;

  /**
   * The top-level headings: [{ pos, level, key, from, to }], where `from`–`to` is what each one
   * folds. `key` names a heading by its level, text and which such heading it is.
   */
  function sections(doc) {
    const blocks = [];
    doc.forEach((node, pos) => blocks.push({ node, pos }));
    const seen = new Map();
    return blocks.flatMap(({ node, pos }, i) => {
      if (node.type.name !== 'heading') return [];
      const { level } = node.attrs;
      const name = `${level} ${node.textContent}`;
      seen.set(name, (seen.get(name) || 0) + 1);
      const next = blocks.slice(i + 1).find((b) => b.node.type.name === 'heading' && b.node.attrs.level <= level);
      return [{ pos, level, key: `${name} ${seen.get(name)}`, from: pos + node.nodeSize, to: next ? next.pos : doc.content.size }];
    });
  }

  const factory = pkRegistry.define('notebookFold', function createNotebookFoldFeature(appCtx) {
    const { prefs } = appCtx;
    let view = null;
    let key = null;

    const shut = (state) => key.getState(state) || new Set();
    const hidden = (state) => sections(state.doc).filter((s) => shut(state).has(s.pos) && s.to > s.from);

    function remember(state) {
      const doc = appCtx.features.notebookPage.current();
      if (!doc) return;
      const all = prefs?.getJSON(PREF, {}) || {};
      delete all[doc.id];
      const keys = sections(state.doc).filter((s) => shut(state).has(s.pos)).map((s) => s.key);
      if (keys.length) all[doc.id] = keys;
      prefs?.setJSON(PREF, Object.fromEntries(Object.entries(all).slice(-REMEMBERED)));
    }

    const set = (positions) => view.dispatch(view.state.tr.setMeta(key, positions).setMeta('addToHistory', false));

    function toggle(pos) {
      const next = new Set(shut(view.state));
      if (!next.delete(pos)) next.add(pos);
      set(next);
      remember(view.state);
    }

    /** Opens whatever hides `pos`, so it can be shown. */
    function reveal(pos) {
      if (!view) return;
      const closed = hidden(view.state).filter((s) => pos >= s.from && pos < s.to);
      if (!closed.length) return;
      const next = new Set(shut(view.state));
      closed.forEach((s) => next.delete(s.pos));
      set(next);
      remember(view.state);
    }

    /** Folds what was folded when this note was last open. */
    function restore(docId) {
      if (!view) return;
      const keys = new Set((prefs?.getJSON(PREF, {}) || {})[docId] || []);
      set(new Set(sections(view.state.doc).filter((s) => keys.has(s.key)).map((s) => s.pos)));
    }

    function toggleButton(section, closed) {
      return () => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pk-fold';
        button.contentEditable = 'false';
        button.innerHTML = pkRoot.PolyKitIcons.svg(closed ? 'right' : 'down', 15);
        button.setAttribute('aria-expanded', String(!closed));
        button.setAttribute('aria-label', closed ? 'Expand section' : 'Collapse section');
        button.title = `${closed ? 'Expand' : 'Collapse'} section (${pkRoot.PolyKitPlatform.formatShortcut('Mod+.')})`;
        button.addEventListener('mousedown', (e) => e.preventDefault());
        // The heading may have moved since this button was drawn.
        button.addEventListener('click', () => {
          const pos = view.posAtDOM(button.parentElement, 0) - 1;
          toggle(pos);
        });
        return button;
      };
    }

    function decorate(state) {
      const { Decoration, DecorationSet } = pkRoot.PolyKitEditorKit;
      const closed = shut(state);
      const out = [];
      for (const section of sections(state.doc)) {
        if (section.to <= section.from) continue;
        const isShut = closed.has(section.pos);
        out.push(Decoration.widget(section.pos + 1, toggleButton(section, isShut), { side: -1, key: `fold:${isShut}`, stopEvent: () => true }));
        if (!isShut) continue;
        out.push(Decoration.node(section.pos, section.from, { class: 'is-folded' }));
        state.doc.nodesBetween(section.from, section.to, (node, pos) => {
          if (pos >= section.from) out.push(Decoration.node(pos, pos + node.nodeSize, { class: 'pk-folded' }));
          return false;
        });
      }
      return DecorationSet.create(state.doc, out);
    }

    /** The caret never edits out of sight: it steps over a folded section, and typing into one opens it. */
    function keepVisible(transactions, oldState, newState) {
      const { head } = newState.selection;
      const section = hidden(newState).find((s) => head >= s.from && head < s.to);
      if (!section) return null;
      const { TextSelection } = pkRoot.PolyKitEditorKit;
      const open = () => {
        const next = new Set(shut(newState));
        next.delete(section.pos);
        return newState.tr.setMeta(key, next);
      };
      if (transactions.some((t) => t.docChanged)) return open();
      const forward = oldState.selection.head < section.from;
      const target = TextSelection.near(newState.doc.resolve(forward ? section.to : section.from - 1), forward ? 1 : -1);
      if (target.head >= section.from && target.head < section.to) {
        return newState.tr.setSelection(TextSelection.near(newState.doc.resolve(section.from - 1), -1));
      }
      return newState.tr.setSelection(target);
    }

    function extension() {
      const Kit = pkRoot.PolyKitEditorKit;
      key = new Kit.PluginKey('pkFold');
      return Kit.Extension.create({
        name: 'pkFold',
        addKeyboardShortcuts() {
          return {
            'Mod-.': () => {
              const { $head } = this.editor.state.selection;
              if ($head.depth !== 1 || $head.parent.type.name !== 'heading') return false;
              toggle($head.before(1));
              return true;
            },
          };
        },
        addProseMirrorPlugins() {
          return [new Kit.Plugin({
            key,
            state: {
              init: () => new Set(),
              apply(tr, value) {
                const next = tr.getMeta(key);
                if (next) return next;
                if (!tr.docChanged) return value;
                return new Set([...value]
                  .map((pos) => tr.mapping.map(pos, 1))
                  .filter((pos) => tr.doc.nodeAt(pos)?.type.name === 'heading'));
              },
            },
            view: (editorView) => {
              view = editorView;
              return {};
            },
            appendTransaction: keepVisible,
            props: { decorations: decorate },
          })];
        },
      });
    }

    return { extension, restore, reveal, toggle, sections };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookFold', factory, sections };
  }
})(typeof window !== 'undefined' ? window : globalThis);
