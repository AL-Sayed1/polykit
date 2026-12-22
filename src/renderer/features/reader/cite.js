// PolyKit renderer feature: puts a place in a document into the open note: quoted text, a cropped picture or a
// flashcard, each with an ordinary Markdown link back to the exact spot.
(function attachPolyKitFeatureReaderCite(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const NOTE_WAIT_MS = 4000;
  const MIN_WIDTH = 30;

  /** Text that would otherwise start a flashcard, a blank or a link when it lands in a note. */
  const plain = (text) => String(text).replace(/ ::(?= )/g, ':').replace(/ >>(?= )/g, ' »').replace(/\{\{/g, '{').replace(/\}\}/g, '}').replace(/\[\[/g, '[').replace(/\]\]/g, ']');

  const factory = pkRegistry.define('readerCite', function createReaderCiteFeature(appCtx) {
    const { toast, polykit } = appCtx;
    const Docs = pkRoot.PolyKitSourceDocs;
    const page = () => appCtx.features.notebookPage;

    /** The note on screen, once it has loaded. Null (and a toast) when none is open. */
    async function openNote() {
      const until = Date.now() + NOTE_WAIT_MS;
      while (!page().current() || !page().editor()) {
        if (Date.now() > until) {
          toast('Open a page first, then add to it.');
          return null;
        }
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      return page().current();
    }

    /** What a highlight says: the words it marks, or the ones a person wrote on the page. */
    const wordsOf = (highlight) => (highlight.type === 'note' ? highlight.note : highlight.text).replace(/\s+/g, ' ');

    const link = (sourceId, highlight) => ({ type: 'link', attrs: { href: Docs.linkFor(sourceId, highlight.id) } });

    /** Writes inline content on a line of its own after the caret: the caret's line when it is empty. */
    function write(content) {
      const { editor } = page().editor();
      const { $to } = editor.state.selection;
      const parent = $to.parent;
      // A note nobody has clicked into has its caret before the first word; there, a new last line is meant.
      const { doc } = editor.state;
      if ($to.pos <= 1 && doc.textContent) {
        const last = doc.lastChild;
        const at = last.type.name === 'paragraph' && !last.content.size ? { from: doc.content.size - last.nodeSize, to: doc.content.size } : doc.content.size;
        editor.chain().insertContentAt(at, { type: 'paragraph', content }).focus().unsetMark('link').scrollIntoView().run();
        return;
      }
      if (!parent.isTextblock || parent.type.name === 'codeBlock') {
        editor.chain().focus().insertContentAt($to.depth ? $to.after(1) : editor.state.doc.content.size, { type: 'paragraph', content }).run();
        return;
      }
      if (parent.content.size) {
        // One at a time: Enter acts on the caret as it is, not as a chain is about to leave it.
        editor.commands.setTextSelection($to.end());
        editor.commands.keyboardShortcut('Enter');
      }
      // The link must not go on into whatever is typed next.
      editor.chain().focus().insertContent(content).unsetMark('link').scrollIntoView().run();
    }

    /** Writes only the link, where the caret is: citing a place without repeating it. */
    function writeLink(content) {
      const { editor } = page().editor();
      const { $to } = editor.state.selection;
      if (($to.pos <= 1 && editor.state.doc.textContent) || !$to.parent.isTextblock || $to.parent.type.name === 'codeBlock') {
        write([content, { type: 'text', text: ' ' }]);
        return;
      }
      const before = $to.parent.textBetween(Math.max(0, $to.parentOffset - 1), $to.parentOffset, '', ' ');
      const spaced = [...(before.trim() ? [{ type: 'text', text: ' ' }] : []), content, { type: 'text', text: ' ' }];
      editor.chain().focus().insertContentAt($to.pos, spaced).unsetMark('link').scrollIntoView().run();
    }

    /** Adds a highlight to the open note: its text or picture with a link to the place, or the link alone. */
    async function add(source, highlight, { linkOnly = false } = {}) {
      const note = await openNote();
      if (!note) return false;
      const mark = link(source.id, highlight);
      const n = Docs.pageOf(highlight);
      if (linkOnly) {
        writeLink({ type: 'text', text: `p. ${n}`, marks: [mark] });
      } else if (highlight.type === 'area' && highlight.image) {
        const width = Math.min(100, Math.max(MIN_WIDTH, Math.round(highlight.rects[0].w * 100)));
        write([{ type: 'image', attrs: { src: highlight.image, alt: `Figure, p. ${n}`, width }, marks: [mark] }, { type: 'text', text: ' ' }]);
      } else {
        write([{ type: 'text', text: `${plain(wordsOf(highlight))} ` }, { type: 'text', text: `p. ${n}`, marks: [mark] }, { type: 'text', text: ' ' }]);
      }
      await linkDocument(source, note);
      return true;
    }

    /** Asks for the front of a card whose back is the highlighted text, and writes it in the note. */
    async function flashcard(source, highlight) {
      const note = await openNote();
      if (!note) return false;
      const body = document.createElement('div');
      body.className = 'pk-rd-card-form';
      const field = (label, value) => {
        const wrap = document.createElement('label');
        const input = Object.assign(document.createElement('textarea'), { className: 'input', rows: 2, maxLength: 1000, value, dir: 'auto' });
        wrap.append(Object.assign(document.createElement('span'), { textContent: label }), input);
        body.append(wrap);
        return input;
      };
      const front = field('Front', '');
      const back = field('Back', wordsOf(highlight));
      front.placeholder = 'The question or term';
      const ok = await pkRoot.PolyKitSheet.open({
        title: 'New flashcard',
        body,
        buttons: [{ label: 'Cancel', value: null }, { label: 'Add card', primary: true, value: () => (front.value.trim() && back.value.trim() ? true : undefined) }],
      });
      if (!ok) return false;
      const side = (input) => plain(input.value.replace(/\s+/g, ' ').trim());
      write([
        { type: 'text', text: `${side(front)} :: ${side(back)} ` },
        { type: 'text', text: `p. ${Docs.pageOf(highlight)}`, marks: [link(source.id, highlight)] },
      ]);
      await linkDocument(source, note);
      return true;
    }

    async function linkDocument(source, note) {
      const target = note.kind === 'journal' ? { date: note.id } : { pageId: note.id };
      const res = await polykit.reader.link({ sourceId: source.id, target }).catch((err) => ({ success: false, message: err.message }));
      if (!res.success) toast(res.message);
    }

    /** The same citation as Markdown, for pasting anywhere. */
    const markdown = (source, highlight) => `${wordsOf(highlight) ? `${wordsOf(highlight)} ` : ''}[p. ${Docs.pageOf(highlight)}](${Docs.linkFor(source.id, highlight.id)})`;

    return { add, flashcard, markdown };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'readerCite', factory, plain };
})(typeof window !== 'undefined' ? window : globalThis);
