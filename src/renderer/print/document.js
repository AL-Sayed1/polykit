// Lays out the drawing data of a Word or PowerPoint file (services/officeDocument.js) for printing to PDF. Runs in a
// window with no preload and no network. Everything from the file is set as text, never as HTML.
(function attachPolyKitDocumentPrint(root) {
  const make = (tag, className) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    return el;
  };
  const COLOR_RE = /^#[0-9a-f]{6}$/i;

  function runs(parent, list) {
    for (const run of list || []) {
      const span = make('span');
      span.textContent = run.text;
      if (run.bold) span.style.fontWeight = '700';
      if (run.italic) span.style.fontStyle = 'italic';
      if (run.underline) span.style.textDecoration = 'underline';
      if (run.size) span.style.fontSize = `${Number(run.size)}pt`;
      if (COLOR_RE.test(run.color || '')) span.style.color = run.color;
      parent.append(span);
    }
    return parent;
  }

  function picture(src, width) {
    const img = make('img');
    img.src = src;
    if (width) img.style.width = `${Number(width)}pt`;
    return img;
  }

  /** A paragraph with its bullet or number beside it. */
  function item(paragraph, mark, level) {
    const row = make('div', 'doc-item');
    row.style.marginInlineStart = `${level * 18}pt`;
    const sign = make('span');
    sign.textContent = mark;
    const first = paragraph.querySelector('span');
    if (first) sign.style.cssText = first.style.cssText;
    row.append(sign, paragraph);
    return row;
  }

  function paragraph(data, tag = 'p') {
    const el = runs(make(tag), data.runs);
    el.dir = 'auto';
    if (data.align) el.style.textAlign = data.align;
    return el;
  }

  function table(rows, cell) {
    const el = make('table');
    for (const row of rows) {
      const tr = make('tr');
      for (const content of row) {
        const td = make('td');
        td.append(...cell(content));
        tr.append(td);
      }
      el.append(tr);
    }
    return el;
  }

  function textBlocks(blocks) {
    const out = [];
    const counts = [];
    for (const block of blocks) {
      if (block.type !== 'li') counts.length = 0;
      if (block.type === 'break') out.push(make('div', 'doc-break'));
      else if (block.type === 'image') out.push(picture(block.image, block.width));
      else if (block.type === 'table') out.push(table(block.rows, textBlocks));
      else if (block.type === 'h') out.push(paragraph(block, `h${block.level}`));
      else if (block.type === 'li') {
        counts.length = Math.min(counts.length, block.level + 1);
        counts[block.level] = (counts[block.level] || 0) + 1;
        out.push(item(paragraph(block), block.ordered ? `${counts[block.level]}.` : '•', block.level));
      } else out.push(paragraph(block));
    }
    return out;
  }

  const slideText = (paras) => paras.map((p) => (p.bullet ? item(paragraph(p), '•', p.level) : paragraph(p)));

  function slide(data, width, height) {
    const el = make('section', 'doc-slide');
    el.style.width = `${width}pt`;
    el.style.height = `${height}pt`;
    if (COLOR_RE.test(data.background.color || '')) el.style.backgroundColor = data.background.color;
    if (data.background.image) el.style.backgroundImage = `url("${data.background.image}")`;
    for (const shape of data.shapes) {
      const box = make('div', `doc-shape${shape.image ? ' is-picture' : ''}`);
      for (const [name, value] of [['left', shape.x], ['top', shape.y], ['width', shape.w]]) box.style[name] = `${Number(value)}pt`;
      box.style[shape.table ? 'minHeight' : 'height'] = `${Number(shape.h)}pt`;
      if (COLOR_RE.test(shape.fill || '')) box.style.backgroundColor = shape.fill;
      if (shape.anchor) box.style.justifyContent = shape.anchor;
      if (shape.image) box.append(picture(shape.image));
      else if (shape.table) box.append(table(shape.table, slideText));
      else if (shape.paras) box.append(...slideText(shape.paras));
      el.append(box);
    }
    return el;
  }

  root.PolyKitPrint = {
    async render(data) {
      const main = document.getElementById('pk-print');
      if (data.kind === 'slides') main.replaceChildren(...data.slides.map((s) => slide(s, data.width, data.height)));
      else {
        main.className = 'doc-text';
        main.replaceChildren(...textBlocks(data.blocks));
      }
      await Promise.all([...main.querySelectorAll('img')].map((img) => img.decode().catch(() => img.remove())));
      await document.fonts.ready;
      return true;
    },
  };
})(window);
