// Lays one note out for printing. Runs in a window with no preload and no network; the main process
// passes the Markdown, its pictures as data URLs and the embedded questions.
(function attachPolyKitPrint(root) {
  const ANCHOR_RE = /[ \t]\^b-[0-9a-z]{6,12}[ \t]*$/;
  const EMBED_RE = /^<!--[ \t]*pk:q[ \t]+id=(b-[0-9a-z]{6,12})[ \t]*-->$/;
  const CLOZE_RE = /\{\{(?:c\d+::)?([^{}]+?)\}\}/g;

  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) {
      el.textContent = text;
      el.dir = 'auto';
    }
    return el;
  };

  function math(source, display) {
    const el = make(display ? 'div' : 'span', display ? 'pk-math pk-math-block' : 'pk-math', source);
    el.dir = 'ltr';
    root.katex.render(source, el, { displayMode: display, trust: false, throwOnError: false, strict: 'ignore' });
    return el;
  }

  /** The document the editor would show, as static DOM. */
  function render(markdown) {
    const host = document.createElement('div');
    const editor = root.PolyKitEditorKit.createEditor({ markdown, element: host, editable: false, textDirection: 'auto' });
    const body = editor.view.dom.cloneNode(true);
    editor.destroy();
    body.className = 'pk-note';
    body.removeAttribute('contenteditable');
    body.querySelectorAll('.ProseMirror-trailingBreak, .ProseMirror-separator').forEach((el) => el.remove());
    return body;
  }

  /** `![[Page]]` lines become that page, boxed; a loop or a missing page only names it. */
  function transclude(body, embeds, chain) {
    const { embedTarget, embedAllowed } = root.PolyKitNoteSections;
    for (const paragraph of [...body.querySelectorAll('p')]) {
      if (paragraph.closest('pre, .pk-transclude') || paragraph.querySelector('br, code')) continue;
      const title = embedTarget(paragraph.textContent);
      if (!title) continue;
      const page = embeds[root.PolyKitNoteRefs.fold(title)];
      if (!page || !embedAllowed(chain, page.id, 2)) {
        paragraph.replaceWith(make('p', 'pk-missing', `Embedded page: ${title}`));
        continue;
      }
      const inner = render(page.markdown);
      transclude(inner, embeds, [...chain, page.id]);
      inner.className = 'pk-transclude-body';
      const box = make('div', 'pk-transclude');
      box.append(make('p', 'pk-transclude-title', page.title), inner);
      paragraph.replaceWith(box);
    }
  }

  function textNodes(body) {
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const out = [];
    while (walker.nextNode()) {
      if (!walker.currentNode.parentElement.closest('pre, code')) out.push(walker.currentNode);
    }
    return out;
  }

  /** `[[Page|shown]]` reads as on screen: its words, without the brackets. */
  const linkText = (text) => text.replace(/(?<!\\)([#!@]?)\[\[([^[\]\n]+)\]\]/g, (_, sign, target) => {
    const [page, shown] = target.split('|');
    return `${sign === '#' ? '#' : ''}${(shown || page).trim()}`;
  });

  /** `{{answer}}` is underlined, and a `\$` is a dollar. */
  function plain(source) {
    const text = linkText(source);
    const parts = [];
    let last = 0;
    for (const match of text.matchAll(CLOZE_RE)) {
      parts.push(text.slice(last, match.index).replace(/\\\$/g, '$'), make('span', 'pk-cloze', match[1]));
      last = match.index + match[0].length;
    }
    parts.push(text.slice(last).replace(/\\\$/g, '$'));
    return parts;
  }

  function inline(body) {
    const { mathSpans } = root.PolyKitNotebookMathSyntax;
    for (const node of textNodes(body)) {
      const block = node.parentElement.closest('p, h1, h2, h3, h4, h5, h6, th, td');
      let text = node.textContent;
      if (!block?.lastChild || block.lastChild === node || block.lastChild.contains(node)) text = text.replace(ANCHOR_RE, '');
      const parts = [];
      let last = 0;
      for (const span of mathSpans(text)) {
        parts.push(...plain(text.slice(last, span.from)), math(span.source, span.display));
        last = span.to;
      }
      parts.push(...plain(text.slice(last)));
      node.replaceWith(...parts);
    }
  }

  function blocks(body, cards) {
    const { calloutKind } = root.PolyKitNotebookMathSyntax;
    // A paragraph can still hold the comment as text inside a table cell.
    for (const paragraph of [...body.querySelectorAll('div[data-pk-question], p')]) {
      const id = paragraph.dataset.pkQuestion || EMBED_RE.exec(paragraph.textContent.trim())?.[1];
      if (!id) continue;
      const card = cards[id];
      if (!card) {
        paragraph.remove();
        continue;
      }
      const box = make('div', 'pk-question');
      box.append(make('p', 'pk-question-prompt', card.prompt));
      if (card.print?.blocks) {
        const [drawn] = root.PolyKitDeckPrintModel.build({ cards: [{ type: card.type, prompt: card.prompt }] }, [card.print]).questions;
        box.append(...root.PolyKitDeckBlocks(drawn.blocks, {}));
        if (drawn.answer.length) box.append(make('p', 'pk-question-answer', 'Answer:'), ...root.PolyKitDeckBlocks(drawn.answer, {}));
        paragraph.replaceWith(box);
        continue;
      }
      if (card.options?.length) {
        const list = make('ul');
        for (const option of card.options) list.append(make('li', '', option));
        box.append(list);
      }
      if (card.answer) box.append(make('p', 'pk-question-answer', `Answer: ${card.answer}`));
      if (card.print?.extra) {
        const [added] = root.PolyKitDeckPrintModel.build({ cards: [{ type: 'addon:extra', prompt: '' }] }, [{ blocks: card.print.extra }]).questions;
        box.append(...root.PolyKitDeckBlocks(added.blocks, {}));
      }
      paragraph.replaceWith(box);
    }
    for (const code of [...body.querySelectorAll('pre > code.language-\\$\\$')]) {
      code.parentElement.replaceWith(math(code.textContent, true));
    }
    for (const quote of body.querySelectorAll('blockquote')) {
      const first = quote.querySelector('p');
      const callout = first && calloutKind(first.textContent);
      if (!callout) continue;
      quote.className = `pk-callout pk-callout-${callout.kind}`;
      const lead = first.firstChild;
      if (lead?.nodeType === Node.TEXT_NODE) {
        const [line, ...more] = lead.textContent.slice(callout.length).split('\n');
        const titled = Boolean(line.trim()) || (!more.length && lead.nextSibling && lead.nextSibling.nodeName !== 'BR');
        const label = make('strong', 'pk-callout-title', titled ? line.trimStart() : `${callout.name.charAt(0).toUpperCase()}${callout.name.slice(1)}`);
        lead.textContent = more.join('\n');
        // The rest of the title line can be bold, a link or math.
        while (titled && !more.length && lead.nextSibling && lead.nextSibling.nodeName !== 'BR') label.append(lead.nextSibling);
        if (lead.nextSibling?.nodeName === 'BR' && !more.length) lead.nextSibling.remove();
        first.prepend(label);
      }
    }
  }

  /** Code blocks an addon drew for paper, through the same whitelist as its questions. */
  function addonBlocks(body, drawn) {
    const bySource = new Map(drawn.map((b) => [`${b.lang}\n${b.source}`, b.blocks]));
    if (!bySource.size) return;
    for (const code of [...body.querySelectorAll('pre > code[class*="language-"]')]) {
      const lang = /language-(\S+:\S+)/.exec(code.className)?.[1];
      const made = lang && bySource.get(`${lang}\n${code.textContent.replace(/\n$/, '')}`);
      if (!made) continue;
      const [printed] = root.PolyKitDeckPrintModel.build({ cards: [{ type: lang, prompt: '' }] }, [{ blocks: made }]).questions;
      const box = make('div', 'pk-addon-block');
      box.append(...root.PolyKitDeckBlocks(printed.blocks, {}));
      code.parentElement.replaceWith(box);
    }
  }

  function pictures(body, images) {
    for (const img of body.querySelectorAll('img')) {
      const id = /^assets\/([\w.-]+)$/.exec(img.getAttribute('data-src') || '')?.[1];
      const url = id && images[id];
      if (!url) {
        img.replaceWith(make('span', 'pk-missing', img.alt || 'Picture not included'));
        continue;
      }
      if (img.dataset.width) img.style.width = `${Number(img.dataset.width)}%`;
      img.src = url;
    }
  }

  root.PolyKitPrint = {
    async render({ id = '', title = '', markdown = '', images = {}, cards = {}, embeds = {}, blocks: drawn = [], credit = false } = {}) {
      document.title = title;
      const body = render(markdown);
      transclude(body, embeds, [id]);
      // Pictures first: it replaces any that are not the note's own, and question drawings come with their data.
      pictures(body, images);
      addonBlocks(body, drawn);
      blocks(body, cards);
      inline(body);
      const main = document.getElementById('pk-print');
      main.replaceChildren(make('h1', 'pk-print-title', title), body);
      if (credit && root.PolyKitMadeWith) main.append(root.PolyKitMadeWith.creditElement(document));
      await Promise.all([...main.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
      await document.fonts.ready;
      return true;
    },
  };
})(window);
