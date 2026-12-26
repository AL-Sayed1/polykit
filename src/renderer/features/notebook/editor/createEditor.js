// PolyKit renderer feature: the block editor over Markdown. The stored note stays plain Markdown.
// The adapter maps between document positions and the serialized lines that card sync works on.
(function attachPolyKitFeatureNotebookEditor(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');

  // Private-use characters: never typed, never escaped by the Markdown serializer.
  const MARK = '';
  const END = '';
  const MARKER_RE = /(\d+)/g;
  const HINT = 'Type / for blocks, front :: back or {{cloze}} for flashcards, [[ to link, # to tag';

  /** The lines of a textblock (split at line breaks): [{ from, to, text }] in document positions. */
  function textblockLines(node, pos) {
    const lines = [];
    let from = pos + 1;
    let at = from;
    let text = '';
    node.forEach((child) => {
      if (child.type.name === 'hardBreak') {
        lines.push({ from, to: at, text });
        at += child.nodeSize;
        from = at;
        text = '';
        return;
      }
      const code = child.marks?.some((m) => m.type.name === 'code');
      text += child.isText && !code ? child.text : '￼'.repeat(child.nodeSize);
      at += child.nodeSize;
    });
    lines.push({ from, to: at, text });
    return lines;
  }

  /** Every written line of the document, in order. Code blocks are left out. */
  function documentLines(doc) {
    const out = [];
    doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      if (node.type.name !== 'codeBlock') out.push(...textblockLines(node, pos));
      return false;
    });
    return out;
  }

  /**
   * The 0-based Markdown line of each document position. The positions are marked in a copy of the
   * document and the serializer itself decides where they land (lists, quotes, tables, breaks).
   */
  function linesOfPositions(state, serialize, positions) {
    const tr = state.tr;
    positions
      .map((pos, index) => ({ pos, index }))
      .sort((a, b) => b.pos - a.pos)
      .forEach(({ pos, index }) => tr.insertText(`${MARK}${index}${END}`, pos));
    const out = positions.map(() => -1);
    serialize(tr.doc).split('\n').forEach((line, number) => {
      for (const match of line.matchAll(MARKER_RE)) out[Number(match[1])] = number;
    });
    return out;
  }

  // Headings, lists, quotes, fences, tables and display math: what makes pasted text Markdown and not just lines.
  const BLOCK_RE = /^[ \t]*(?:#{1,6}[ \t]+\S|(?:[-*+]|\d{1,3}[.)])[ \t]+\S|>[ \t]?\S|```|~~~|\$\$|\\\[|\|?[ \t]*:?-{3,}:?[ \t]*\|)/m;

  /**
   * Pasted plain text as Markdown for the editor, or null when it is only lines. AI assistants write math as
   * \( \) and \[ \]: outside code that becomes $ $ and $$ $$.
   */
  function pastedMarkdown(raw) {
    const text = String(raw || '').replace(/\r\n?/g, '\n');
    if (!BLOCK_RE.test(text)) return null;
    let fence = null;
    const parts = [[]]; // text and fenced code, in turn
    for (const line of text.split('\n')) {
      const mark = /^[ \t]*(```|~~~)/.exec(line)?.[1];
      if (mark && !fence) {
        fence = mark;
        parts.push([line]);
      } else {
        parts.at(-1).push(line);
        if (mark && mark === fence) {
          fence = null;
          parts.push([]);
        }
      }
    }
    return parts
      .map((lines, i) => (i % 2 ? lines.join('\n') : lines.join('\n')
        .replace(/\\\[([\s\S]+?)\\\]/g, (_, math) => `$$${math.trim().replace(/\s*\n\s*/g, ' ')}$$`)
        .replace(/\\\((.+?)\\\)/g, (_, math) => `$${math.trim()}$`)))
      .filter((part, i) => part || i % 2)
      .join('\n');
  }

  // The other editor files read document lines the same way.
  pkRoot.PolyKitNotebookLines = { textblockLines, documentLines, linesOfPositions };

  const factory = pkRegistry.define('notebookEditor', function createNotebookEditorFeature(appCtx) {
    const { polykit, toast } = appCtx;

    async function storeImages(view, files, at) {
      for (const file of files) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const res = await polykit.notebook.attachData({ name: file.name, mime: file.type, bytes })
          .catch((err) => ({ success: false, message: err.message }));
        if (!res.success) {
          toast(res.message);
          continue;
        }
        const image = view.state.schema.nodes.image.create({ src: res.ref, alt: file.name || null });
        view.dispatch(at === null ? view.state.tr.replaceSelectionWith(image) : view.state.tr.insert(at, image));
      }
    }

    const PICTURE_RE = /^image\/(?:png|jpeg|gif|webp)$/;
    /** Pictures go into the text; every other file is attached to the note and listed above it. */
    function sortFiles(list) {
      const files = Array.from(list || []);
      return { images: files.filter((f) => PICTURE_RE.test(f.type)), others: files.filter((f) => !PICTURE_RE.test(f.type)) };
    }

    function assetPlugin() {
      const Kit = pkRoot.PolyKitEditorKit;
      return Kit.Extension.create({
        name: 'pkAssets',
        addProseMirrorPlugins() {
          return [new Kit.Plugin({
            props: {
              nodeViews: { image: appCtx.features.notebookImage.view },
              handlePaste(view, event) {
                const { images, others } = sortFiles(event.clipboardData?.files);
                if (!images.length && !others.length) return false;
                if (images.length) storeImages(view, images, null);
                if (others.length) appCtx.features.notebookMaterials.attachFiles(others);
                return true;
              },
              handleDrop(view, event) {
                const { images, others } = sortFiles(event.dataTransfer?.files);
                if (!images.length && !others.length) return false;
                event.preventDefault();
                if (others.length) appCtx.features.notebookMaterials.attachFiles(others);
                const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null;
                if (images.length) storeImages(view, images, at);
                return true;
              },
            },
          })];
        },
      });
    }

    /**
     * Mounts an editor in `host`. `extensions` are the PolyKit additions (suggestions, math, recall).
     * Handlers: onChange(), onCaret(), onBlur().
     */
    function create(host, { extensions = [], onChange, onCaret, onBlur, label = 'Note text', hint = true } = {}) {
      const Kit = pkRoot.PolyKitEditorKit;
      // The hint teaches the shortcuts on a blank page; it does not follow the caret while writing.
      const placeholder = ({ editor: current }) => (hint && current.isEmpty ? HINT : '');
      const addons = pkRoot.PolyKitAddonEditor?.build(Kit, appCtx.features.notebookSuggest?.menu) || [];
      // Commands, names and passwords in `code` are not spelling mistakes.
      const base = Kit.buildExtensions({ placeholder }).map((e) => (e.name === 'code' ? e.configure({ HTMLAttributes: { spellcheck: 'false' } }) : e));
      const list = [...base, assetPlugin(), ...extensions, ...addons];
      let silent = false;
      const editor = new Kit.Editor({
        element: host,
        extensions: list,
        injectCSS: false,
        textDirection: 'auto',
        editorProps: {
          attributes: { class: 'pk-prose', 'aria-label': label, spellcheck: 'true', role: 'textbox', 'aria-multiline': 'true' },
          clipboardTextParser: parsePastedText,
        },
        onUpdate: () => { if (!silent) onChange?.(); },
        onSelectionUpdate: () => onCaret?.(),
        onBlur: () => onBlur?.(),
      });

      // The codec must build nodes from the editor's own schema, or ProseMirror drops them.
      const codec = Kit.createMarkdownCodec(editor.schema);
      const markdown = () => codec.serialize(editor.state.doc);
      const normalize = (text) => codec.serialize(codec.parse(text));

      /** Markdown copied from an AI assistant or another notes app keeps its blocks. Pasting without formatting stays plain. */
      function parsePastedText(text, $context, plain) {
        let inTable = false; // a cell holds one line of text
        for (let d = $context.depth; d > 0; d -= 1) inTable ||= $context.node(d).type.name === 'table';
        const source = plain || inTable ? null : pastedMarkdown(text);
        return source === null ? null : codec.parse(source).slice(0);
      }

      function quietly(fn) {
        silent = true;
        try {
          fn();
        } finally {
          silent = false;
        }
      }

      /** A new document: undo cannot reach the previous note. */
      function load(text) {
        const { state } = editor;
        editor.view.updateState(state.constructor.create({ doc: codec.parse(text), plugins: state.plugins }));
      }

      /**
       * Takes another text, touching only the range that differs so the caret stays put. Changes from outside pass
       * quietly; an `undoable` one is an edit like any other.
       */
      function replace(text, { undoable = false } = {}) {
        const next = codec.parse(text);
        const { doc } = editor.state;
        const start = doc.content.findDiffStart(next.content);
        if (start === null || start === undefined) return;
        let { a, b } = doc.content.findDiffEnd(next.content);
        const overlap = start - Math.min(a, b);
        if (overlap > 0) {
          a += overlap;
          b += overlap;
        }
        const tr = editor.state.tr.replace(start, a, next.slice(start, b));
        if (undoable) editor.view.dispatch(tr);
        else quietly(() => editor.view.dispatch(tr.setMeta('addToHistory', false)));
      }

      /** Appends ` ^id` to the lines that `target` anchored, without touching anything else. */
      function addAnchors(current, target) {
        const before = current.split('\n');
        const wanted = new Map();
        target.split('\n').forEach((line, i) => {
          const id = /\^(b-[0-9a-z]{6,12})[ \t]*$/.exec(line)?.[1];
          if (id && !(before[i] || '').includes(id)) wanted.set(i, id);
        });
        if (!wanted.size) return;
        const ends = documentLines(editor.state.doc).map((l) => l.to);
        const numbers = linesOfPositions(editor.state, codec.serialize, ends);
        const tr = editor.state.tr;
        for (let i = ends.length - 1; i >= 0; i -= 1) {
          const id = wanted.get(numbers[i]);
          if (!id) continue;
          wanted.delete(numbers[i]);
          tr.insertText(` ^${id}`, ends[i]);
          // The caret stays before an anchor added where it stands.
          if (editor.state.selection.head === ends[i]) tr.setSelection(Kit.TextSelection.create(tr.doc, ends[i]));
        }
        quietly(() => editor.view.dispatch(tr.setMeta('addToHistory', false)));
      }

      /** 1-based Markdown line under the caret, or null. */
      function activeLine() {
        const { head, $head } = editor.state.selection;
        if (!$head.parent.isTextblock) return null;
        const [line] = linesOfPositions(editor.state, codec.serialize, [head]);
        return line < 0 ? null : line + 1;
      }

      /** Puts the caret on the line holding a block anchor, or selects its question card. */
      function reveal(blockId) {
        let card = null;
        editor.state.doc.descendants((node, pos) => {
          if (node.type.name === 'pkQuestion' && node.attrs.id === blockId) card = pos;
        });
        if (card !== null) {
          appCtx.features.notebookFold.reveal(card);
          editor.chain().focus().setNodeSelection(card).scrollIntoView().run();
          return;
        }
        const line = documentLines(editor.state.doc).find((l) => l.text.includes(`^${blockId}`));
        if (!line) return;
        appCtx.features.notebookFold.reveal(line.from);
        editor.chain().focus().setTextSelection(line.from).scrollIntoView().run();
      }

      return {
        editor,
        markdown,
        normalize,
        serialize: codec.serialize,
        load,
        replace,
        addAnchors,
        activeLine,
        reveal,
        focus: () => editor.commands.focus(),
        hasFocus: () => document.activeElement === editor.view.dom,
        destroy: () => editor.destroy(),
      };
    }

    return { create };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookEditor', factory, textblockLines, documentLines, linesOfPositions, pastedMarkdown, HINT };
  }
})(typeof window !== 'undefined' ? window : globalThis);
