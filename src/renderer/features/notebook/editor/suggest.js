// PolyKit renderer feature: the typing menus — `/` for blocks, `[[` for pages, `#` for tags and
// `@` for notebooks.
(function attachPolyKitFeatureNotebookSuggest(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
  const MAX_ITEMS = 12;

  const factory = pkRegistry.define('notebookSuggest', function createNotebookSuggestFeature(appCtx) {
    /** One list for every trigger: arrows move, Enter or Tab picks, Esc closes. */
    function menu(label) {
      let popup = null;
      let items = [];
      let pick = null;
      let active = 0;
      let editorDom = null;

      function paint() {
        if (!popup) return;
        popup.textContent = '';
        items.forEach((item, i) => {
          const row = document.createElement('div');
          row.id = `nb-suggest-${i}`;
          row.className = `pk-suggest-item${i === active ? ' is-active' : ''}`;
          row.setAttribute('role', 'option');
          row.setAttribute('aria-selected', String(i === active));
          row.dir = 'auto';
          row.textContent = item.label;
          // mousedown, so the editor keeps the selection.
          row.addEventListener('mousedown', (e) => {
            e.preventDefault();
            pick(item);
          });
          popup.append(row);
        });
        popup.classList.toggle('hidden', !items.length);
        editorDom?.setAttribute('aria-activedescendant', items.length ? `nb-suggest-${active}` : '');
        popup.children[active]?.scrollIntoView({ block: 'nearest' });
      }

      function place(rect) {
        if (!popup || !rect) return;
        const height = popup.offsetHeight;
        const below = rect.bottom + 6 + height <= window.innerHeight;
        popup.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 8))}px`;
        popup.style.top = `${below ? rect.bottom + 6 : Math.max(8, rect.top - height - 6)}px`;
      }

      function update(props) {
        items = props.items;
        pick = props.command;
        active = Math.min(active, Math.max(0, items.length - 1));
        paint();
        place(props.clientRect?.());
      }

      return {
        onStart(props) {
          document.getElementById('nb-suggest')?.remove();
          popup?.remove();
          popup = document.createElement('div');
          popup.id = 'nb-suggest';
          popup.className = 'pk-suggest hidden';
          popup.setAttribute('role', 'listbox');
          popup.setAttribute('aria-label', label);
          document.body.append(popup);
          editorDom = props.editor.view.dom;
          active = 0;
          update(props);
        },
        onUpdate: update,
        onKeyDown({ event }) {
          if (event.key === 'Escape') {
            popup?.classList.add('hidden');
            items = [];
            return true;
          }
          if (!items.length) return false;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            active = (active + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
            paint();
            return true;
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            pick(items[active]);
            return true;
          }
          return false;
        },
        onExit() {
          editorDom?.removeAttribute('aria-activedescendant');
          popup?.remove();
          popup = null;
          items = [];
        },
      };
    }

    const notInCode = (state, range) => {
      const $from = state.doc.resolve(range.from);
      return $from.parent.type.name !== 'codeBlock' && !$from.marks().some((m) => m.type.name === 'code');
    };

    /** Page titles and tags already used, for the `[[` and `#` lists. */
    const matching = (values, query) => {
      const q = query.toLowerCase();
      return values.filter((v) => v.toLowerCase().includes(q)).slice(0, MAX_ITEMS).map((v) => ({ label: v, value: v }));
    };

    /** Notebooks matching what follows `@`, written the way their name needs. */
    function notebooks(query) {
      if (query.includes(']')) return [];
      const q = query.replace(/^\[\[/, '').toLowerCase();
      return appCtx.features.notebookTree.notebooks()
        .map((n) => ({ label: n.title, value: pkRoot.PolyKitNoteRefs.notebookTag(n.title) }))
        .filter((i) => i.value && i.label.toLowerCase().includes(q))
        .slice(0, MAX_ITEMS);
    }

    // Course codes, and the tags of every note opened since start.
    const seenTags = new Set();
    function tags() {
      for (const tag of pkRoot.PolyKitNoteRefs.extract(appCtx.features.notebookPage.markdown()).tags) seenTags.add(tag.tag);
      const codes = appCtx.features.notebookTree.courseCodes();
      const decks = (appCtx.state?.studyDecks || []).flatMap((d) => d.tags || []);
      return [...new Map([...decks, ...codes, ...seenTags].map((t) => [t.toLowerCase(), t])).values()];
    }

    function extension() {
      const Kit = pkRoot.PolyKitEditorKit;
      const trigger = (name, options) => Kit.Suggestion({
        editor: options.editor,
        pluginKey: new Kit.PluginKey(name),
        char: options.char,
        allowedPrefixes: options.prefixes,
        allowSpaces: options.spaces || false,
        allow: ({ state, range }) => notInCode(state, range) && (options.allow?.(state, range) ?? true),
        items: options.items,
        command: options.command,
        render: () => menu(options.label),
      });
      const insert = (text) => ({ editor, range }) => editor.chain().focus().insertContentAt(range, { type: 'text', text }).run();

      return Kit.Extension.create({
        name: 'pkSuggest',
        addProseMirrorPlugins() {
          const { editor } = this;
          return [
            trigger('pkSlash', {
              editor,
              char: '/',
              prefixes: [' '],
              label: 'Insert a block',
              items: ({ query }) => appCtx.features.notebookCommands.filter(query),
              command: ({ range, props }) => {
                editor.chain().focus().deleteRange(range).run();
                appCtx.features.notebookCommands.run(props.id, editor);
              },
            }),
            trigger('pkLinks', {
              editor,
              char: '[[',
              prefixes: null,
              spaces: true,
              label: 'Link a page',
              // `@[[` names a notebook, which the `@` menu offers.
              allow: (state, range) => state.doc.textBetween(Math.max(0, range.from - 1), range.from) !== '@',
              items: ({ query }) => (query.includes(']') ? [] : matching(appCtx.features.notebookTree.pages().map((p) => p.title), query)),
              command: ({ range, props }) => insert(`[[${props.value}]] `)({ editor, range }),
            }),
            trigger('pkNotebooks', {
              editor,
              char: '@',
              prefixes: [' '],
              spaces: true,
              label: 'Tag a notebook',
              items: ({ query }) => notebooks(query),
              command: ({ range, props }) => insert(`${props.value} `)({ editor, range }),
            }),
            trigger('pkTags', {
              editor,
              char: '#',
              prefixes: [' '],
              label: 'Tags',
              items: ({ query }) => (query ? matching(tags(), query).filter((i) => i.value !== query) : []),
              command: ({ range, props }) => insert(`#${props.value} `)({ editor, range }),
            }),
          ];
        },
      });
    }

    /** Whether one of these menus is showing: each keeps its own list, all under the same id. */
    function isOpen() {
      const list = document.getElementById('nb-suggest');
      return Boolean(list && !list.classList.contains('hidden'));
    }

    return { extension, menu, isOpen };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookSuggest', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
