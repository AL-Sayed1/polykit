// PolyKit renderer feature: the small toolbar that floats over selected note text.
(function attachPolyKitFeatureNotebookBubble(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');

  const GAP = 8;
  const style = (level, label, text) => ({
    id: level ? `h${level}` : 'text', label, text,
    active: level ? ['heading', { level }] : ['paragraph'],
    run: (e) => (level ? e.chain().focus().setHeading({ level }).run() : e.chain().focus().setParagraph().run()),
  });
  const mark = (id, label, text, shortcut, name, method) => ({ id, label, text, shortcut, active: [name], run: (e) => e.chain().focus()[method]().run() });

  const GROUPS = [
    { label: 'Block style', items: [style(0, 'Text', 'Text'), style(1, 'Heading 1', 'H1'), style(2, 'Heading 2', 'H2'), style(3, 'Heading 3', 'H3')] },
    {
      label: 'Formatting',
      items: [
        mark('bold', 'Bold', 'B', 'Mod+B', 'bold', 'toggleBold'),
        mark('italic', 'Italic', 'I', 'Mod+I', 'italic', 'toggleItalic'),
        mark('underline', 'Underline', 'U', 'Mod+U', 'underline', 'toggleUnderline'),
        mark('strike', 'Strikethrough', 'S', 'Mod+Shift+S', 'strike', 'toggleStrike'),
        mark('code', 'Inline code', 'code', 'Mod+E', 'code', 'toggleCode'),
        { id: 'highlight', label: 'Highlight', text: 'marker', shortcut: 'Mod+Shift+H', active: ['highlight'], run: (e) => e.chain().focus().toggleMark('highlight').run() },
      ],
    },
    {
      label: 'Study and links',
      items: [
        { id: 'cloze', label: 'Cloze', text: 'Cloze', shortcut: 'Mod+Shift+C' },
        { id: 'link', label: 'Link', text: 'Link', active: ['link'] },
        { id: 'send', label: 'Send selected lines to another page', text: 'Send to page' },
      ],
    },
  ];
  const ITEMS = GROUPS.flatMap((g) => g.items);

  /** Over the selection and centred on it; under it when there is no room above. All in viewport px. */
  function place({ top, bottom, left, right }, size, bounds) {
    const below = top - GAP - size.height < bounds.top;
    const x = (left + right) / 2 - size.width / 2;
    return {
      below,
      top: below ? bottom + GAP : top - GAP - size.height,
      left: Math.max(bounds.left, Math.min(x, bounds.right - size.width)),
    };
  }

  const factory = pkRegistry.define('notebookBubble', function createNotebookBubbleFeature(appCtx) {
    const { esc } = appCtx;

    /** Words are selected, outside code. A picture or question card is selected as a block, not text. */
    function wanted(view) {
      const { selection, doc } = view.state;
      if (!(selection instanceof pkRoot.PolyKitEditorKit.TextSelection) || selection.empty) return false;
      if (!view.editable || !doc.textBetween(selection.from, selection.to).trim()) return false;
      let code = false;
      doc.nodesBetween(selection.from, selection.to, (node) => { if (node.type.name === 'codeBlock') code = true; });
      return !code;
    }

    function scroller(el) {
      for (let at = el.parentElement; at; at = at.parentElement) {
        if (/auto|scroll/.test(pkRoot.getComputedStyle(at).overflowY)) return at;
      }
      return document.documentElement;
    }

    function build() {
      const bar = document.createElement('div');
      bar.className = 'pk-bubble hidden';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', 'Format selection');
      const title = (i) => (i.shortcut ? `${i.label} (${pkRoot.PolyKitPlatform.formatShortcut(i.shortcut)})` : i.label);
      bar.innerHTML = `${GROUPS.map((g) => `<div class="pk-bubble-group" role="group" aria-label="${esc(g.label)}">${g.items.map((i) => `<button type="button" data-bubble="${i.id}" title="${esc(title(i))}" aria-label="${esc(i.label)}"${i.active ? ' aria-pressed="false"' : ''}>${pkRoot.PolyKitIcons.has(i.text) ? pkRoot.PolyKitIcons.svg(i.text, 15) : esc(i.text)}</button>`).join('')}</div>`).join('')}<div class="pk-bubble-group hidden" role="group" aria-label="Addons"><button type="button" data-bubble="addon-more" title="More actions" aria-label="More actions" aria-haspopup="true">⋯</button></div>`;
      return bar;
    }

    function mount(editor, view) {
      const bar = build();
      document.body.append(bar);
      let dragging = false;
      let dismissed = null;

      /** Addons' actions on the selected words (api.content.addAction, on: 'selection'). */
      function actions() {
        const { from, to } = view.state.selection;
        const pageId = appCtx.features.notebookPage?.current?.()?.id;
        return pageId ? pkRoot.PolyKitAddonSurfaces?.actionItems('selection', [pageId], view.state.doc.textBetween(from, to, '\n'), () => selectedBox(from, to)) || [] : [];
      }

      function selectedBox(from, to) {
        const start = view.coordsAtPos(from);
        const end = view.coordsAtPos(to, -1);
        // Over more than one line, the text column.
        const column = Math.abs(start.top - end.top) < 2 ? { left: Math.min(start.left, end.left), right: Math.max(start.right, end.right) } : view.dom.getBoundingClientRect();
        return { left: column.left, top: start.top, right: column.right, bottom: end.bottom };
      }

      function update() {
        const { from, to } = view.state.selection;
        const held = view.hasFocus() || bar.contains(document.activeElement);
        // A hidden editor (another tab) has no box.
        if (dragging || !held || !view.dom.offsetParent || dismissed === `${from}:${to}` || !wanted(view)) {
          bar.classList.add('hidden');
          return;
        }
        dismissed = null;
        for (const item of ITEMS) {
          if (item.active) bar.querySelector(`[data-bubble="${item.id}"]`).setAttribute('aria-pressed', String(editor.isActive(...item.active)));
        }
        // A card is one line: not across blocks, and headings and tables never make cards.
        const { $from, $to } = view.state.selection;
        bar.querySelector('[data-bubble="cloze"]').disabled = !$from.sameParent($to) || editor.isActive('heading') || editor.isActive('table')
          || view.state.doc.textBetween(from, to, '', '\n').includes('\n');
        const sendBtn = bar.querySelector('[data-bubble="send"]');
        if (sendBtn) sendBtn.disabled = !appCtx.features.notebookPage?.current?.();

        const box = selectedBox(from, to);
        const bounds = scroller(view.dom).getBoundingClientRect();
        if (box.bottom < bounds.top || box.top > bounds.bottom) {
          bar.classList.add('hidden');
          return;
        }
        const rect = { ...box, top: Math.max(box.top, bounds.top), bottom: Math.min(box.bottom, bounds.bottom) };
        const added = bar.querySelector('[data-bubble="addon-more"]');
        added?.parentElement.classList.toggle('hidden', !actions().length);
        bar.classList.remove('hidden');
        const inside = { top: bounds.top, left: bounds.left + GAP, right: bounds.right - GAP };
        const spot = place(rect, { width: bar.offsetWidth, height: bar.offsetHeight }, inside);
        bar.style.top = `${Math.round(spot.top)}px`;
        bar.style.left = `${Math.round(spot.left)}px`;
        bar.dataset.side = spot.below ? 'below' : 'above';
      }

      const down = () => { dragging = true; update(); };
      const up = () => {
        if (!dragging) return;
        dragging = false;
        // The editor takes the new selection first.
        setTimeout(update);
      };
      const escape = (e) => {
        if (e.key !== 'Escape' || bar.classList.contains('hidden')) return;
        const { from, to } = view.state.selection;
        dismissed = `${from}:${to}`;
        e.stopPropagation();
        update();
      };
      const left = () => setTimeout(update);

      bar.addEventListener('mousedown', (e) => e.preventDefault());
      bar.addEventListener('click', (e) => {
        const more = e.target.closest('[data-bubble="addon-more"]');
        if (more) {
          pkRoot.PolyKitMenu.open({ anchor: more, label: 'Actions for the selection', items: actions() });
          return;
        }
        const item = ITEMS.find((i) => i.id === e.target.closest('[data-bubble]')?.dataset.bubble);
        if (!item) return;
        if (item.id === 'cloze') appCtx.features.notebookCommands.cloze(editor);
        else if (item.id === 'link') {
          // Out of the way of the link sheet.
          const { from, to } = view.state.selection;
          dismissed = `${from}:${to}`;
          update();
          appCtx.features.notebookToolbar.editLink();
        } else if (item.id === 'send') {
          const { from, to } = view.state.selection;
          dismissed = `${from}:${to}`;
          update();
          appCtx.features.notebookBlockMenu.sendSelection();
        } else item.run(editor);
      });
      bar.addEventListener('focusout', left);
      view.dom.addEventListener('mousedown', down);
      view.dom.addEventListener('keydown', escape, true);
      view.dom.addEventListener('focus', left);
      view.dom.addEventListener('blur', left);
      document.addEventListener('mouseup', up);
      document.addEventListener('scroll', update, true);
      pkRoot.addEventListener('resize', update);
      const watch = new pkRoot.ResizeObserver(update);
      watch.observe(view.dom);

      return {
        update,
        destroy() {
          watch.disconnect();
          view.dom.removeEventListener('mousedown', down);
          view.dom.removeEventListener('keydown', escape, true);
          view.dom.removeEventListener('focus', left);
          view.dom.removeEventListener('blur', left);
          document.removeEventListener('mouseup', up);
          document.removeEventListener('scroll', update, true);
          pkRoot.removeEventListener('resize', update);
          bar.remove();
        },
      };
    }

    function extension() {
      const Kit = pkRoot.PolyKitEditorKit;
      return Kit.Extension.create({
        name: 'pkBubble',
        addProseMirrorPlugins() {
          const { editor } = this;
          return [new Kit.Plugin({ view: (editorView) => mount(editor, editorView) })];
        },
      });
    }

    return { extension };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookBubble', factory, place, GROUPS };
  }
})(typeof window !== 'undefined' ? window : globalThis);
