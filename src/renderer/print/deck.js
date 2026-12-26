// Lays one study deck out for printing. Runs in a window with no preload and no network; the main process
// passes the portable deck, pictures included as data URLs.
(function attachPolyKitDeckPage(root) {
  const MATH_RE = /\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$/g;

  const make = (tag, className, value) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (value !== undefined) {
      el.textContent = value;
      el.dir = 'auto';
    }
    return el;
  };

  function math(source, display) {
    const el = make('span', display ? 'pk-math pk-math-block' : 'pk-math', source);
    el.dir = 'ltr';
    root.katex.render(source, el, { displayMode: display, trust: false, throwOnError: false, strict: 'ignore' });
    return el;
  }

  /** Splits one text at `pattern`, turning each hit into math. */
  function split(value, spans) {
    const parts = [];
    let last = 0;
    for (const span of spans) {
      parts.push(value.slice(last, span.from), math(span.source, span.display));
      last = span.to;
    }
    parts.push(value.slice(last));
    return parts;
  }

  /** `\(…\)`, `\[…\]`, `$$…$$` as Moodle writes them, then single-dollar spans as PolyNotebooks does. */
  function renderMath(host) {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      if (!walker.currentNode.parentElement.closest('pre, code, .katex')) nodes.push(walker.currentNode);
    }
    for (const node of nodes) {
      const value = node.textContent;
      const spans = [...value.matchAll(MATH_RE)].map((m) => ({
        from: m.index,
        to: m.index + m[0].length,
        source: m[1] ?? m[2] ?? m[3],
        display: m[1] === undefined,
      }));
      const parts = split(value, spans).flatMap((part) =>
        typeof part === 'string' ? split(part, root.PolyKitNotebookMathSyntax.mathSpans(part)) : [part]);
      node.replaceWith(...parts.map((part) => (typeof part === 'string' ? part.replace(/\\\$/g, '$') : part)));
    }
  }

  function missing(label) {
    return make('span', 'pk-missing', label || 'Picture not included');
  }

  function image(ref, alt, media) {
    const url = String(ref).startsWith('data:image/') ? ref : media[ref];
    if (!url) return missing(alt);
    const img = make('img');
    img.src = url;
    img.alt = alt || '';
    return img;
  }

  /** Imported HTML, through the same sanitiser the app uses; pictures only from the deck. */
  function rich(html, media) {
    const box = make('div', 'deck-rich');
    box.dir = 'auto';
    box.innerHTML = root.PolyKitStudyWidgets.sanitizeStudyHtml(html);
    for (const img of box.querySelectorAll('img')) {
      const ref = img.dataset.studyMedia || img.getAttribute('src') || '';
      const url = ref.startsWith('data:image/') ? ref : media[ref];
      if (url) img.src = url;
      else img.replaceWith(missing(img.alt));
    }
    return box;
  }

  const BLOCKS = {
    text: (b) => make('p', 'deck-text', b.text),
    note: (b) => make('p', 'deck-note', b.text),
    rich: (b, media) => rich(b.html, media),
    lines(b) {
      const box = make('div', 'deck-lines');
      for (let i = 0; i < b.count; i += 1) box.append(make('span'));
      return box;
    },
    options(b) {
      const box = make('ul', 'deck-options');
      for (const item of b.items) {
        const li = make('li');
        li.append(make('b', '', item.mark), make('span', '', item.text));
        box.append(li);
      }
      return box;
    },
    bank(b) {
      const box = make('div', 'deck-bank');
      box.append(make('strong', '', b.title));
      for (const item of b.items) box.append(make('span', 'deck-chip', item));
      return box;
    },
    tiles(b, media) {
      const box = make('div', 'deck-bank');
      for (const item of b.items) {
        const tile = make('span', 'deck-chip');
        if (item.image) tile.append(image(item.image, item.text, media));
        if (item.text) tile.append(make('span', '', item.text));
        box.append(tile);
      }
      return box;
    },
    rows(b) {
      const table = make('table', 'deck-rows');
      const body = make('tbody');
      for (const cells of b.rows) {
        const tr = make('tr');
        for (const cell of cells) tr.append(make('td', '', cell));
        body.append(tr);
      }
      table.append(body);
      return table;
    },
    match(b) {
      const box = make('div', 'deck-match');
      box.append(BLOCKS.options({ items: b.left.map((text) => ({ mark: '___', text })) }), BLOCKS.options({ items: b.right }));
      return box;
    },
    code(b) {
      const box = make('figure', 'deck-code');
      const pre = make('pre');
      pre.append(make('code', '', b.text));
      pre.dir = 'ltr';
      box.append(make('figcaption', '', b.title), pre);
      return box;
    },
    drawing(b) {
      const box = make('div', 'deck-drawing');
      const img = make('img');
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(b.svg)}`;
      img.alt = 'Question drawing';
      box.append(img);
      return box;
    },
    figure(b, media) {
      const box = make('div', 'deck-figure');
      box.append(image(b.image, 'Question picture', media));
      for (const zone of b.zones) {
        const pin = make('span', zone.w ? 'deck-cover' : 'deck-pin', zone.label);
        if (zone.w) {
          pin.style.width = `${Math.min(100, zone.w)}%`;
          pin.style.height = `${Math.min(100, zone.h)}%`;
        }
        pin.style.left = `${Math.max(0, Math.min(100, zone.x))}%`;
        pin.style.top = `${Math.max(0, Math.min(100, zone.y))}%`;
        box.append(pin);
      }
      return box;
    },
  };

  const blocks = (list, media) => list.map((b) => BLOCKS[b.kind](b, media));

  function figure(ref, alt, media) {
    const wrap = make('div', 'deck-figure');
    wrap.append(image(ref, alt, media));
    return wrap;
  }

  function question(q, media) {
    const section = make('section', 'deck-question');
    section.dataset.type = q.type;
    const head = make('h3');
    head.append(make('span', '', `Question ${q.number}`), make('small', '', q.label));
    section.append(head);
    if (q.prompt) section.append(BLOCKS[q.prompt.kind](q.prompt, media));
    if (q.image) section.append(figure(q.image, q.imageAlt, media));
    section.append(...blocks(q.blocks, media));
    return section;
  }

  function answer(q, media) {
    const section = make('section', 'deck-answer');
    section.append(make('h3', '', `${q.number}.`));
    const body = make('div');
    body.append(...blocks(q.answer, media));
    if (q.answerImage) body.append(figure(q.answerImage, q.answerImageAlt, media));
    if (q.explanation) body.append(make('p', 'deck-explanation', q.explanation));
    section.append(body);
    return section;
  }

  // A printed note draws its addon questions with the same blocks (note.html).
  root.PolyKitDeckBlocks = blocks;

  root.PolyKitPrint = {
    async render({ deck = {}, media = {}, prints = [], credit = false } = {}) {
      const model = root.PolyKitDeckPrintModel.build(deck, prints);
      document.title = model.title;

      const header = make('header', 'deck-header');
      header.append(make('h1', '', model.title));
      const facts = [model.courseCode, `${model.count} question${model.count === 1 ? '' : 's'}`, model.date];
      header.append(make('p', 'deck-facts', facts.filter(Boolean).join(' · ')));
      if (model.description) header.append(make('p', 'deck-note', model.description));

      const key = make('div', 'deck-key');
      key.append(make('h2', '', 'Answer key'), ...model.questions.map((q) => answer(q, media)));

      const host = document.getElementById('pk-print');
      host.replaceChildren(header, ...model.questions.map((q) => question(q, media)), key);
      if (credit && root.PolyKitMadeWith) host.append(root.PolyKitMadeWith.creditElement(document));
      renderMath(host);
      await document.fonts.ready;
      await Promise.all([...host.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
      return true;
    },
  };
})(window);
