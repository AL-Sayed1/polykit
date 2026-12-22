// PolyKit renderer feature: Send to Page… for selected lines/blocks (via the floating selection
// toolbar or `/send`). A block is a top-level block of the note, or one item of a top-level list.
(function attachPolyKitFeatureNotebookBlockMenu(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
  const ITEMS = new Set(['listItem', 'taskItem']);
  const LISTS = new Set(['bulletList', 'orderedList', 'taskList']);

  /** The block holding `pos`: { index, item, pos, node }, or null. */
  function blockAt(doc, pos) {
    const $pos = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
    let index = $pos.index(0);
    if (index >= doc.childCount) index = doc.childCount - 1;
    if (index < 0) return null;
    let at = 0;
    for (let i = 0; i < index; i += 1) at += doc.child(i).nodeSize;
    const top = doc.child(index);
    if (!LISTS.has(top.type.name)) return { index, item: null, pos: at, node: top };
    const item = Math.min($pos.depth ? $pos.index(1) : 0, top.childCount - 1);
    let inner = at + 1;
    for (let i = 0; i < item; i += 1) inner += top.child(i).nodeSize;
    return { index, item, pos: inner, node: top.child(item) };
  }

  /**
   * The 1-based lines a block takes in the note's Markdown, and their text. What is written before
   * a block never depends on what follows it, so the note is serialized up to the block.
   */
  function blockRange(doc, serialize, { index, item }) {
    const lines = serialize(doc).split('\n');
    const upTo = (blocks, items) => {
      const kept = [];
      for (let i = 0; i < blocks; i += 1) kept.push(doc.child(i));
      if (items) {
        const list = doc.child(index);
        const children = [];
        for (let i = 0; i < items; i += 1) children.push(list.child(i));
        kept.push(list.type.create(list.attrs, children));
      }
      if (!kept.length) return 0;
      return serialize(doc.type.create(null, kept)).split('\n').length;
    };
    let from = upTo(index, item || 0);
    const end = item === null ? upTo(index + 1, 0) : upTo(index, item + 1);
    while (from < end && !lines[from]?.trim()) from += 1;
    if (from >= end) return null;
    return { start: from + 1, end, text: lines.slice(from, end).join('\n') };
  }

  /** The 1-based Markdown lines spanning a selection from `fromPos` to `toPos`. */
  function selectionBlockRange(doc, serialize, fromPos, toPos) {
    const startBlock = blockAt(doc, fromPos);
    const endPos = toPos > fromPos ? toPos - 1 : toPos;
    const endBlock = blockAt(doc, endPos);
    if (!startBlock || !endBlock) return null;
    const startRange = blockRange(doc, serialize, startBlock);
    const endRange = blockRange(doc, serialize, endBlock);
    if (!startRange && !endRange) return null;
    const r1 = startRange || endRange;
    const r2 = endRange || startRange;
    const start = Math.min(r1.start, r2.start);
    const end = Math.max(r1.end, r2.end);
    const lines = serialize(doc).split('\n');
    let trimmedStart = start;
    while (trimmedStart <= end && !lines[trimmedStart - 1]?.trim()) trimmedStart += 1;
    if (trimmedStart > end) return null;
    return { start: trimmedStart, end, text: lines.slice(trimmedStart - 1, end).join('\n') };
  }

  /**
   * Swaps the selected block with the one above (`-1`) or below (`1`): the innermost list item, or else the whole
   * block. Null at the edge. The neighbour is what moves, so the caret and selection stay where they were.
   */
  function moveBlocks(state, direction) {
    const { $from, $to } = state.selection;
    let depth = 0;
    for (let d = Math.min($from.depth, $to.depth); d > 1; d -= 1) {
      if (ITEMS.has($from.node(d).type.name) && $from.node(d - 1) === $to.node(d - 1)) {
        depth = d - 1;
        break;
      }
    }
    const parent = $from.node(depth);
    const first = $from.index(depth);
    const end = $to.indexAfter(depth);
    if (direction < 0 ? first === 0 : end >= parent.childCount) return null;
    const from = $from.posAtIndex(first, depth);
    const to = $from.posAtIndex(end, depth);
    const other = parent.child(direction < 0 ? first - 1 : end);
    const { tr } = state;
    if (direction < 0) tr.delete(from - other.nodeSize, from).insert(to - other.nodeSize, other);
    else tr.delete(to, to + other.nodeSize).insert(from, other);
    return tr;
  }

  const factory = pkRegistry.define('notebookBlockMenu', function createNotebookBlockMenuFeature(appCtx) {
    const { polykit, toast } = appCtx;
    const features = () => appCtx.features;

    async function sendRange(range) {
      const page = features().notebookPage;
      const note = page.current();
      if (!note) return;
      if (!(await page.flush())) {
        toast('Save this note before sending');
        return;
      }
      if (!range) {
        toast('That selection is empty');
        return;
      }
      const choice = await features().notebookPagePicker.open({ exclude: note.kind === 'page' ? note.id : null });
      if (!choice || page.current() !== note) return;
      const res = await polykit.notebook.transferBlocks({
        from: { kind: note.kind, id: note.id },
        start: range.start,
        end: range.end,
        expected: range.text,
        toPageId: choice.pageId,
        mode: choice.mode,
        breadcrumb: choice.breadcrumb,
      }).catch((err) => ({ success: false, message: err.message }));
      toast(res.success ? `${choice.mode === 'copy' ? 'Copied' : 'Moved'} to “${res.page.title}”` : res.message);
    }

    async function send(block) {
      const page = features().notebookPage;
      const note = page.current();
      if (!note || !block) return;
      if (!(await page.flush())) {
        toast('Save this note before sending a block');
        return;
      }
      const adapter = page.editor();
      const range = blockRange(adapter.editor.state.doc, adapter.serialize, block);
      await sendRange(range);
    }

    async function sendSelection() {
      const page = features().notebookPage;
      const note = page.current();
      if (!note) return;
      if (!(await page.flush())) {
        toast('Save this note before sending');
        return;
      }
      const adapter = page.editor();
      const { from, to } = adapter.editor.state.selection;
      const range = selectionBlockRange(adapter.editor.state.doc, adapter.serialize, from, to);
      await sendRange(range);
    }

    const sendAtCaret = () => sendSelection();

    function extension() {
      const Kit = pkRoot.PolyKitEditorKit;
      features().notebookCommands.add({ id: 'send', icon: 'send', group: 'Pages', label: 'Send to Page…', keywords: 'move copy block send', run: () => sendSelection() });
      const move = (direction) => ({ editor }) => {
        const tr = moveBlocks(editor.state, direction);
        if (tr) editor.view.dispatch(tr.scrollIntoView());
        return true;
      };
      return Kit.Extension.create({
        name: 'pkBlockMenu',
        addKeyboardShortcuts: () => ({
          'Alt-ArrowUp': move(-1),
          'Alt-ArrowDown': move(1),
          'Mod-Shift-h': ({ editor }) => editor.commands.toggleMark('highlight'),
        }),
      });
    }

    return { extension, send, sendSelection, sendAtCaret };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookBlockMenu', factory, blockAt, blockRange, selectionBlockRange, moveBlocks };
  }
})(typeof window !== 'undefined' ? window : globalThis);
