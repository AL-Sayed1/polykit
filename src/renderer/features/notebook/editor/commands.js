// PolyKit renderer feature: the block commands shared by the toolbar and the slash menu.
(function attachPolyKitFeatureNotebookCommands(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');

  /** Inserts `before + word + after` at the caret and selects `word`, so typing replaces it. */
  function insertSelected(editor, before, word, after) {
    const from = editor.state.selection.from;
    editor.chain().focus()
      .insertContent({ type: 'text', text: `${before}${word}${after}` })
      .setTextSelection({ from: from + before.length, to: from + before.length + word.length })
      .run();
  }

  /** Card lines need a line of their own. */
  function onOwnLine(editor) {
    const { $from, empty } = editor.state.selection;
    if (empty && $from.parent.isTextblock && $from.parent.content.size) editor.chain().focus().setTextSelection($from.end()).keyboardShortcut('Enter').run();
  }

  /** Turns the selected words into a cloze, or inserts a new one. */
  function cloze(editor) {
    const { from, to } = editor.state.selection;
    if (from === to) {
      insertSelected(editor, '{{', 'answer', '}}');
      return;
    }
    editor.chain().focus().insertContentAt(to, { type: 'text', text: '}}' }).insertContentAt(from, { type: 'text', text: '{{' })
      .setTextSelection(to + 4).run();
  }

  const block = (editor, name, attrs) => editor.chain().focus()[name](attrs).run();

  // `run(editor, ctx)`: ctx.attach() picks a picture, ctx.question() adds an embedded question.
  const COMMANDS = Object.freeze([
    { id: 'text', label: 'Text', keywords: 'paragraph plain', run: (e) => block(e, 'setParagraph') },
    { id: 'h1', label: 'Heading 1', keywords: 'title h1', run: (e) => block(e, 'setHeading', { level: 1 }) },
    { id: 'h2', label: 'Heading 2', keywords: 'subtitle h2', run: (e) => block(e, 'setHeading', { level: 2 }) },
    { id: 'h3', label: 'Heading 3', keywords: 'h3', run: (e) => block(e, 'setHeading', { level: 3 }) },
    ...[4, 5, 6].map((level) => ({ id: `h${level}`, label: `Heading ${level}`, keywords: `h${level}`, run: (e) => block(e, 'setHeading', { level }) })),
    { id: 'bullet', label: 'Bulleted list', keywords: 'ul unordered', run: (e) => block(e, 'toggleBulletList') },
    { id: 'ordered', label: 'Numbered list', keywords: 'ol ordered', run: (e) => block(e, 'toggleOrderedList') },
    { id: 'task', label: 'Task list', keywords: 'todo checkbox', run: (e) => block(e, 'toggleTaskList') },
    { id: 'quote', label: 'Quote', keywords: 'blockquote', run: (e) => block(e, 'toggleBlockquote') },
    { id: 'code', label: 'Code block', keywords: 'pre snippet', run: (e) => block(e, 'toggleCodeBlock') },
    { id: 'divider', label: 'Divider', keywords: 'horizontal rule line hr', run: (e) => block(e, 'setHorizontalRule') },
    { id: 'table', label: 'Table', keywords: 'grid rows columns', run: (e) => block(e, 'insertTable', { rows: 3, cols: 3, withHeaderRow: true }) },
    { id: 'math', label: 'Math block', keywords: 'equation latex katex formula', run: (e) => e.chain().focus().setNode('codeBlock', { language: '$$' }).run() },
    { id: 'inline-math', label: 'Inline math', keywords: 'equation latex formula', run: (e) => insertSelected(e, '$', 'x^2', '$') },
    {
      id: 'callout',
      label: 'Callout',
      keywords: 'note tip warning info box',
      run: (e) => e.chain().focus().insertContent({ type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: '[!note] ' }] }] }).run(),
    },
    { id: 'image', label: 'Picture', keywords: 'image attach photo diagram', run: (e, ctx) => ctx.attach(e) },
    { id: 'flashcard', label: 'Flashcard (front :: back)', keywords: 'card front back recall ::', run: (e) => { onOwnLine(e); insertSelected(e, '', 'Front', ' :: Back'); } },
    { id: 'reveal', label: 'Reveal card (Q >> A)', keywords: 'question answer recall >>', run: (e) => { onOwnLine(e); insertSelected(e, '', 'Question', ' >> Answer'); } },
    { id: 'cloze', label: 'Cloze ({{blank}})', keywords: 'blank hide recall {{}}', shortcut: 'Mod+Shift+C', run: (e) => cloze(e) },
  ]);

  /** Commands matching what was typed after `/`, best first. */
  function filterCommands(query, commands = COMMANDS) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [...commands];
    const rank = (c) => {
      const label = c.label.toLowerCase();
      if (label.startsWith(q) || c.id.startsWith(q)) return 0;
      if (label.includes(q)) return 1;
      return String(c.keywords || '').toLowerCase().split(' ').some((w) => w.startsWith(q)) ? 2 : -1;
    };
    return commands.map((c) => [rank(c), c]).filter(([r]) => r >= 0).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
  }

  const factory = pkRegistry.define('notebookCommands', function createNotebookCommandsFeature(appCtx) {
    const { polykit, toast } = appCtx;
    const extra = [];

    async function attach(editor) {
      const res = await polykit.notebook.attach({ imagesOnly: true }).catch((err) => ({ success: false, message: err.message }));
      if (!res.success) {
        if (res.message) toast(res.message);
        return;
      }
      editor.chain().focus().insertContent({ type: 'image', attrs: { src: res.ref } }).run();
    }

    const context = { attach };
    const all = () => [...COMMANDS, ...extra, ...(pkRoot.PolyKitAddonEditor?.commands() || [])];

    return {
      all,
      filter: (query) => filterCommands(query, all()),
      get: (id) => all().find((c) => c.id === id),
      add: (command) => { if (!extra.some((c) => c.id === command.id)) extra.push(command); },
      run: (id, editor) => all().find((c) => c.id === id)?.run(editor, context),
      cloze,
    };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookCommands', factory, COMMANDS, filterCommands };
  }
})(typeof window !== 'undefined' ? window : globalThis);
