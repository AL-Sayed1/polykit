// PolyKit renderer feature: the PolyNotebooks controls in the Study Hub ribbon (history, styles, inserts).
(function attachPolyKitFeatureNotebookToolbar(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');

  // { id, label, text, shortcut, run(editor), command?, active?: [name, attrs] }
  const tool = (id, label, text, extra) => ({ id, label, text, ...extra });
  const mark = (id, label, text, shortcut, name, method) => tool(id, label, text, { shortcut, active: [name], run: (e) => e.chain().focus()[method]().run() });
  const align = (id, label, text, value) => tool(id, label, text, { active: [{ textAlign: value }], run: (e) => e.chain().focus().setTextAlign(value).run() });
  const insert = (id, label, text, command = id, extra) => tool(id, label, text, { command, ...extra });

  const QUICK = [
    tool('undo', 'Undo', 'undo', { shortcut: 'Mod+Z', run: (e) => e.chain().focus().undo().run() }),
    tool('redo', 'Redo', 'redo', { shortcut: 'Mod+Shift+Z', run: (e) => e.chain().focus().redo().run() }),
  ];

  // Ribbon groups. `rows` are small stacked buttons; `big` are full-height ones.
  // `collapse`: which group folds into a dropdown first as the window narrows.
  const GROUPS = [
    {
      id: 'text', label: 'Text', icon: 'text', collapse: 7,
      rows: [['style'], [
        mark('bold', 'Bold', 'B', 'Mod+B', 'bold', 'toggleBold'),
        mark('italic', 'Italic', 'I', 'Mod+I', 'italic', 'toggleItalic'),
        mark('underline', 'Underline', 'U', 'Mod+U', 'underline', 'toggleUnderline'),
        mark('strike', 'Strikethrough', 'S', 'Mod+Shift+S', 'strike', 'toggleStrike'),
        mark('inline-code', 'Inline code', 'code', 'Mod+E', 'code', 'toggleCode'),
        tool('highlight', 'Highlight', 'marker', { shortcut: 'Mod+Shift+H', active: ['highlight'], run: (e) => e.chain().focus().toggleMark('highlight').run() }),
      ]],
    },
    {
      id: 'lists', label: 'Lists & Align', icon: 'list', collapse: 5,
      rows: [[
        insert('bullet', 'Bulleted list', 'list', 'bullet', { active: ['bulletList'] }),
        insert('ordered', 'Numbered list', 'ordered', 'ordered', { active: ['orderedList'] }),
        insert('task', 'Task list', 'task', 'task', { active: ['taskList'] }),
        insert('quote', 'Quote', 'quote', 'quote', { active: ['blockquote'] }),
      ], [
        align('align-left', 'Align left', 'alignLeft', 'left'),
        align('align-center', 'Center', 'alignCenter', 'center'),
        align('align-right', 'Align right', 'alignRight', 'right'),
        tool('rtl', 'Right to left', 'direction', { active: [{ dir: 'rtl' }], run: (e) => e.chain().focus()[e.isActive({ dir: 'rtl' }) ? 'unsetTextDirection' : 'setTextDirection']('rtl').run() }),
      ]],
    },
    {
      id: 'insert', label: 'Insert', icon: 'plus', collapse: 2,
      big: [
        insert('table', 'Table', 'table'),
        insert('math', 'Math', 'math'),
        insert('callout', 'Callout', 'callout'),
        insert('image', 'Image', 'image'),
        tool('link', 'Link', 'link', { command: 'link', active: ['link'] }),
      ],
      rows: [[insert('code', 'Code block', '{ } Code')], [insert('divider', 'Divider', '― Divider')]],
    },
    {
      id: 'recall', label: 'Recall', icon: 'card', collapse: 4,
      big: [
        insert('flashcard', 'Flashcard', 'card', 'flashcard', { hint: 'Insert front :: back flashcard' }),
        insert('reveal', 'Reveal', 'reveal', 'reveal', { hint: 'Insert Question >> Answer reveal card' }),
        insert('cloze', 'Cloze', 'cloze', 'cloze', { shortcut: 'Mod+Shift+C', hint: 'Wrap {{blank}} cloze card' }),
        insert('question', 'Question', 'question', 'question', { hint: 'Insert multi-type question (or type ??? + Enter)' }),
      ],
    },
  ];

  const items = () => [...QUICK, ...GROUPS.flatMap((g) => [...(g.big || []), ...(g.rows || []).flat()])].filter((i) => i !== 'style');

  const factory = pkRegistry.define('notebookToolbar', function createNotebookToolbarFeature(appCtx) {
    const { esc, toast } = appCtx;
    let editor = null;
    let hosts = [];

    const find = (selector) => hosts.map((h) => h.querySelector(selector)).find(Boolean);
    const title = (item) => {
      const base = item.hint || item.label;
      return item.shortcut ? `${base} (${pkRoot.PolyKitPlatform.formatShortcut(item.shortcut)})` : base;
    };

    // Labels in this file are app-authored; an icon is named by its `text`.
    const glyph = (text, size) => (pkRoot.PolyKitIcons.has(text) ? pkRoot.PolyKitIcons.svg(text, size) : esc(text));
    const attributes = (item) => `data-tool="${item.id}" title="${esc(title(item))}" aria-label="${esc(item.label)}"${item.active ? ' aria-pressed="false"' : ''} disabled`;
    const small = (item) => (item === 'style'
      ? `<select class="pk-select" id="nb-style" aria-label="Paragraph style" disabled>
          <option value="0">Text</option><option value="1">Heading 1</option><option value="2">Heading 2</option><option value="3">Heading 3</option><option value="4">Heading 4</option><option value="5">Heading 5</option><option value="6">Heading 6</option>
        </select>`
      : `<button type="button" class="pk-tool pk-tool-${item.id}" ${attributes(item)}>${glyph(item.text, 16)}</button>`);
    const large = (item) => `<button type="button" class="pk-big pk-tool-${item.id}" ${attributes(item)}><span class="pk-ico" aria-hidden="true">${glyph(item.text, 19)}</span><span>${esc(item.label)}</span></button>`;
    const body = (g) => `${(g.big || []).map(large).join('')}${g.rows ? `<div class="pk-rb-rows">${g.rows.map((row) => `<div class="pk-rb-row">${row.map(small).join('')}</div>`).join('')}</div>` : ''}`;

    async function editLink() {
      const current = editor.getAttributes('link').href || '';
      const input = document.createElement('input');
      input.type = 'url';
      input.className = 'input';
      input.value = current;
      input.placeholder = 'https://';
      input.setAttribute('aria-label', 'Link address');
      const answer = await pkRoot.PolyKitSheet.open({
        title: 'Link',
        body: input,
        buttons: [{ label: 'Cancel', value: null }, { label: 'Save', primary: true, value: () => ({ href: input.value.trim() }) }],
      });
      if (!answer) return;
      const chain = editor.chain().focus().extendMarkRange('link');
      if (!answer.href) chain.unsetLink().run();
      else if (!pkRoot.PolyKitEditorKit.isSafeLink(answer.href)) toast('That link type is not allowed');
      else if (editor.state.selection.empty && !current) editor.chain().focus().insertContent({ type: 'text', text: answer.href, marks: [{ type: 'link', attrs: { href: answer.href } }] }).run();
      else chain.setLink({ href: answer.href }).run();
    }

    function run(item) {
      if (!editor) return;
      if (item.command === 'link') editLink();
      else if (item.command) appCtx.features.notebookCommands.run(item.command, editor);
      else item.run(editor);
    }

    function refresh() {
      for (const item of items()) {
        if (!item.active) continue;
        const on = Boolean(editor && editor.isActive(...item.active));
        find(`[data-tool="${item.id}"]`)?.setAttribute('aria-pressed', String(on));
      }
      const style = find('#nb-style');
      if (style && editor) style.value = String(editor.getAttributes('heading').level || 0);
    }

    /** Builds the groups once; the controls stay disabled until an editor is bound. */
    function mount(strip, quick) {
      hosts = [strip, quick].filter(Boolean);
      strip?.insertAdjacentHTML('beforeend', GROUPS.map((g) => pkRoot.PolyKitRibbon.group({ ...g, body: body(g) })).join(''));
      if (quick) quick.innerHTML = QUICK.map(small).join('');
      for (const host of hosts) {
        // Keeps the selection in the editor while a button is pressed.
        host.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
        host.addEventListener('click', (e) => {
          const id = e.target.closest('[data-tool]')?.dataset.tool;
          const item = items().find((i) => i.id === id);
          if (item) run(item);
        });
        host.addEventListener('change', (e) => {
          if (!editor || e.target.id !== 'nb-style') return;
          const level = Number(e.target.value);
          if (level) editor.chain().focus().setHeading({ level }).run();
          else editor.chain().focus().setParagraph().run();
        });
      }
    }

    function bind(next) {
      editor = next;
      for (const host of hosts) host.querySelectorAll('[data-tool], #nb-style').forEach((el) => { el.disabled = !editor; });
      editor?.on('transaction', refresh);
      refresh();
    }

    return { mount, bind, editLink };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookToolbar', factory, GROUPS, items };
  }
})(typeof window !== 'undefined' ? window : globalThis);
