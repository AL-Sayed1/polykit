// PolyKit renderer feature: the typing menus — `/` for blocks, `[[` for pages, `#` for tags and
// `@` for notebooks.
(function attachPolyKitFeatureNotebookSuggest(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
  const MAX_ITEMS = 12;
  const GROUP_FROM = 6; // a short list of matches needs no headings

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
        const grouped = items.every((item) => item.group) && items.length > GROUP_FROM;
        items.forEach((item, i) => {
          if (grouped && item.group !== items[i - 1]?.group) {
            const head = document.createElement('div');
            head.className = 'pk-suggest-group';
            head.setAttribute('role', 'presentation');
            head.textContent = item.group;
            popup.append(head);
          }
          const row = document.createElement('div');
          row.id = `nb-suggest-${i}`;
          row.className = `pk-suggest-item${i === active ? ' is-active' : ''}`;
          row.setAttribute('role', 'option');
          row.setAttribute('aria-selected', String(i === active));
          row.dir = 'auto';
          // An addon's icon is its own text; ours are drawn by name.
          if (item.icon && pkRoot.PolyKitIcons.has(item.icon)) row.innerHTML = `<span class="pk-suggest-icon">${pkRoot.PolyKitIcons.svg(item.icon, 16)}</span>`;
          row.append(Object.assign(document.createElement('span'), { className: 'pk-suggest-label', textContent: item.label }));
          if (item.hint) row.append(Object.assign(document.createElement('span'), { className: 'pk-suggest-hint', textContent: item.hint }));
          // mousedown, so the editor keeps the selection.
          row.addEventListener('mousedown', (e) => {
            e.preventDefault();
            pick(item);
          });
          popup.append(row);
        });
        popup.classList.toggle('hidden', !items.length);
        editorDom?.setAttribute('aria-activedescendant', items.length ? `nb-suggest-${active}` : '');
        popup.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });
        if (!active) popup.scrollTop = 0;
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

    /** Tags already used, for the `#` list. */
    const matching = (values, query) => {
      const q = query.toLowerCase();
      return values.filter((v) => v.toLowerCase().includes(q)).slice(0, MAX_ITEMS).map((v) => ({ label: v, value: v, icon: 'tag' }));
    };

    /** Pages for `[[`, with the notebook each is in, and an offer to make the one that is missing. */
    function pages(query) {
      if (query.includes(']')) return [];
      const tree = appCtx.features.notebookTree;
      const { fold } = pkRoot.PolyKitNoteRefs;
      const name = query.trim();
      const all = tree.pages();
      const hits = all.filter((p) => p.title.toLowerCase().includes(name.toLowerCase())).slice(0, MAX_ITEMS)
        .map((p) => ({ label: p.title, value: p.title, icon: 'page', hint: tree.node(p.parentId)?.title }));
      if (name && !/[|#[]/.test(name) && name.length <= 120 && !all.some((p) => fold(p.title) === fold(name))) {
        hits.push({ label: `Create “${name}”`, value: name, icon: 'plus', create: true });
      }
      return hits;
    }

    /** The new page goes beside the open one; writing goes on where it was. */
    async function createPage(title) {
      const doc = appCtx.features.notebookPage.current();
      const res = await appCtx.polykit.notebook.createNode({ kind: 'page', parentId: doc?.kind === 'page' ? doc.parentId : null, title })
        .catch((err) => ({ success: false, message: err.message }));
      if (!res.success) {
        appCtx.toast(res.message);
        return;
      }
      await appCtx.features.notebookTree.refresh();
      appCtx.toast(`Created “${res.node.title}”`);
    }

    /** Notebooks matching what follows `@`, written the way their name needs. */
    function notebooks(query) {
      if (query.includes(']')) return [];
      const q = query.replace(/^\[\[/, '').toLowerCase();
      return appCtx.features.notebookTree.notebooks()
        .map((n) => ({ label: n.title, icon: 'book', value: pkRoot.PolyKitNoteRefs.notebookTag(n.title) }))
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
              items: ({ query }) => pages(query),
              command: ({ range, props }) => {
                insert(`[[${props.value}]] `)({ editor, range });
                if (props.create) createPage(props.value);
              },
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
