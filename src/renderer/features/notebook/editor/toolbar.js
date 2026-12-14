// PolyKit renderer feature: the PolyNotebooks controls in the Study Hub ribbon (history, styles, inserts).
(function attachPolyKitFeatureNotebookToolbar(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');

  // { id, label, text, shortcut, run(editor), command?, active?: [name, attrs] }
  const tool = (id, label, text, extra) => ({ id, label, text, ...extra });
  const mark = (id, label, text, shortcut, name, method) => tool(id, label, text, { shortcut, active: [name], run: (e) => e.chain().focus()[method]().run() });
  const align = (id, label, text, value) => tool(id, label, text, { active: [{ textAlign: value }], run: (e) => e.chain().focus().setTextAlign(value).run() });
  const insert = (id, label, text, command = id, extra) => tool(id, label, text, { command, ...extra });
  const table = (id, label, method) => tool(id, label, label, { run: (e) => e.chain().focus()[method]().run() });

  const QUICK = [
    tool('undo', 'Undo', '↶', { shortcut: 'Mod+Z', run: (e) => e.chain().focus().undo().run() }),
    tool('redo', 'Redo', '↷', { shortcut: 'Mod+Shift+Z', run: (e) => e.chain().focus().redo().run() }),
  ];

  // Ribbon groups. `rows` are small stacked buttons; `big` are full-height ones.
  // `collapse`: which group folds into a dropdown first as the window narrows.
  const GROUPS = [
    {
      id: 'text', label: 'Text', icon: 'Aa', collapse: 7,
      rows: [['style'], [
        mark('bold', 'Bold', 'B', 'Mod+B', 'bold', 'toggleBold'),
        mark('italic', 'Italic', 'I', 'Mod+I', 'italic', 'toggleItalic'),
        mark('underline', 'Underline', 'U', 'Mod+U', 'underline', 'toggleUnderline'),
        mark('strike', 'Strikethrough', 'S', 'Mod+Shift+S', 'strike', 'toggleStrike'),
        mark('inline-code', 'Inline code', '<>', 'Mod+E', 'code', 'toggleCode'),
      ]],
    },
    {
      id: 'lists', label: 'Lists & Align', icon: '≡', collapse: 5,
      rows: [[
        insert('bullet', 'Bulleted list', '•≡', 'bullet', { active: ['bulletList'] }),
        insert('ordered', 'Numbered list', '1≡', 'ordered', { active: ['orderedList'] }),
        insert('task', 'Task list', '☑', 'task', { active: ['taskList'] }),
        insert('quote', 'Quote', '❞', 'quote', { active: ['blockquote'] }),
      ], [
        align('align-left', 'Align left', '⇤', 'left'),
        align('align-center', 'Center', '↔', 'center'),
        align('align-right', 'Align right', '⇥', 'right'),
        tool('rtl', 'Right to left', '¶←', { active: [{ dir: 'rtl' }], run: (e) => e.chain().focus()[e.isActive({ dir: 'rtl' }) ? 'unsetTextDirection' : 'setTextDirection']('rtl').run() }),
      ]],
    },
    {
      id: 'insert', label: 'Insert', icon: '▦', collapse: 2,
      big: [
        insert('table', 'Table', '▦'),
        insert('math', 'Math', '∑'),
        insert('callout', 'Callout', '❝'),
        insert('image', 'Image', '▣'),
        tool('link', 'Link', '🔗', { command: 'link', active: ['link'] }),
      ],
      rows: [[insert('code', 'Code block', '{ } Code')], [insert('divider', 'Divider', '― Divider')]],
    },
    {
      id: 'recall', label: 'Recall', icon: '⧉', collapse: 4,
      big: [
        insert('flashcard', 'Flashcard', '⧉', 'flashcard', { hint: 'Insert front :: back flashcard' }),
        insert('reveal', 'Reveal', '»', 'reveal', { hint: 'Insert Question >> Answer reveal card' }),
        insert('cloze', 'Cloze', '[…]', 'cloze', { shortcut: 'Mod+Shift+C', hint: 'Wrap {{blank}} cloze card' }),
        insert('question', 'Question', '?', 'question', { hint: 'Insert multi-type question (or type ??? + Enter)' }),
      ],
    },
    // Shown only while the caret is in a table.
    {
      id: 'table-edit', label: 'Table', icon: '▦', collapse: 8, hidden: true,
      rows: [
        [table('row-add', '+ Row', 'addRowAfter'), table('col-add', '+ Column', 'addColumnAfter')],
        [table('row-del', '− Row', 'deleteRow'), table('col-del', '− Column', 'deleteColumn'), table('table-del', 'Delete', 'deleteTable')],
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

    const attributes = (item) => `data-tool="${item.id}" title="${esc(title(item))}" aria-label="${esc(item.label)}"${item.active ? ' aria-pressed="false"' : ''} disabled`;
    const small = (item) => (item === 'style'
      ? `<select class="pk-select" id="nb-style" aria-label="Paragraph style" disabled>
          <option value="0">Text</option><option value="1">Heading 1</option><option value="2">Heading 2</option><option value="3">Heading 3</option><option value="4">Heading 4</option><option value="5">Heading 5</option><option value="6">Heading 6</option>
        </select>`
      : `<button type="button" class="pk-tool pk-tool-${item.id}" ${attributes(item)}>${esc(item.text)}</button>`);
    const large = (item) => `<button type="button" class="pk-big pk-tool-${item.id}" ${attributes(item)}><span class="pk-ico" aria-hidden="true">${esc(item.text)}</span><span>${esc(item.label)}</span></button>`;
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
      const tableGroup = find('[data-group="table-edit"]');
      const outside = !editor?.isActive('table');
      if (tableGroup && tableGroup.classList.contains('hidden') !== outside) {
        tableGroup.classList.toggle('hidden', outside);
        appCtx.features.notebookRibbon.layout();
      }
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
