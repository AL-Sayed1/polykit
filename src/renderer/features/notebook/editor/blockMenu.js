// PolyKit renderer feature: each block's ⋯ menu, and Send to Page… (also `/send`). A block is a
// top-level block of the note, or one item of a top-level list.
(function attachPolyKitFeatureNotebookBlockMenu(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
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

  const factory = pkRegistry.define('notebookBlockMenu', function createNotebookBlockMenuFeature(appCtx) {
    const { polykit, toast } = appCtx;
    const features = () => appCtx.features;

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
      if (!range) {
        toast('That block is empty');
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

    const sendAtCaret = () => {
      const { editor } = features().notebookPage.editor();
      return send(blockAt(editor.state.doc, editor.state.selection.head));
    };

    /** One button at the end of the block under the pointer, or holding the caret. */
    function gutter(view) {
      const host = view.dom.parentElement;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pk-block-more hidden';
      button.textContent = '⋯';
      button.setAttribute('aria-label', 'Block actions');
      button.setAttribute('aria-haspopup', 'true');
      host.append(button);
      let target = null;

      function aim(block) {
        const dom = block && view.nodeDOM(block.pos);
        if (!dom?.getBoundingClientRect || !block.node.nodeSize || (block.node.isTextblock && !block.node.content.size)) {
          button.classList.add('hidden');
          target = null;
          return;
        }
        target = block;
        button.classList.remove('hidden');
        button.style.top = `${dom.getBoundingClientRect().top - host.getBoundingClientRect().top}px`;
      }

      const hover = (e) => {
        if (button.contains(e.target) || e.target.closest('.pk-transclude')) return;
        const box = view.dom.getBoundingClientRect();
        const hit = view.posAtCoords({ left: Math.min(Math.max(e.clientX, box.left + 8), box.right - 8), top: e.clientY });
        if (hit) aim(blockAt(view.state.doc, hit.pos));
      };
      host.addEventListener('mousemove', hover);
      button.addEventListener('mousedown', (e) => e.preventDefault());
      button.addEventListener('click', () => {
        const block = target;
        pkRoot.PolyKitMenu.open({
          anchor: button,
          label: 'Block actions',
          items: [{ label: 'Send to Page…', run: () => send(block) }],
        });
      });
      return {
        update(next, previous) {
          if (next.state.doc === previous.doc && next.state.selection.eq(previous.selection)) return;
          aim(next.hasFocus() ? blockAt(next.state.doc, next.state.selection.head) : null);
        },
        destroy() {
          host.removeEventListener('mousemove', hover);
          button.remove();
        },
      };
    }

    function extension() {
      const Kit = pkRoot.PolyKitEditorKit;
      features().notebookCommands.add({ id: 'send', label: 'Send to Page…', keywords: 'move copy block', run: () => sendAtCaret() });
      return Kit.Extension.create({
        name: 'pkBlockMenu',
        addProseMirrorPlugins() {
          return [new Kit.Plugin({ view: gutter })];
        },
      });
    }

    return { extension, send, sendAtCaret };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookBlockMenu', factory, blockAt, blockRange };
  }
})(typeof window !== 'undefined' ? window : globalThis);
