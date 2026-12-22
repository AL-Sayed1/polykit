'use strict';

// Changes to a PDF that never touch what is already in it: an invisible text layer over scanned pages, and a
// person's highlights as ordinary PDF annotations. Everything is appended after the original bytes (an incremental
// update), so pictures and text keep their exact quality. A PDF with restrictions has to be written again instead,
// from the same page contents.
const { PDFDocument, PDFName, PDFString, PDFHexString, PDFOperator, StandardFonts } = require('./vendor/pdf-lib.min.js');
const { RTL } = require('./ocr/layout');

const COLORS = Object.freeze({ yellow: [1, 0.86, 0.25], green: [0.5, 0.86, 0.5], blue: [0.45, 0.75, 1], pink: [1, 0.6, 0.76], purple: [0.76, 0.62, 1] });
const NOTE_FONT_SIZE = 9.5; // points; print size of a note written on a page (78-reader.css uses the same)
const NOTE_PAD = 4;
const PRINT_FLAG = 4;

async function edit(bytes, change, { keepLocks = false } = {}) {
  let doc = await PDFDocument.load(bytes, { updateMetadata: false, forIncrementalUpdate: true, ignoreEncryption: true });
  const locked = doc.isEncrypted;
  if (locked && keepLocks) throw new Error('The author of this PDF does not allow changes to it, so a copy with your highlights cannot be saved.');
  if (locked) doc = await PDFDocument.load(bytes, { updateMetadata: false, password: '' });
  await change(doc);
  return Buffer.from(locked ? await doc.save({ updateFieldAppearances: false }) : await doc.commit({ updateFieldAppearances: false }));
}

/* ---------------------------------------------------------------- the invisible text layer */

/** A TrueType font whose one glyph is empty: text set in it can be selected and searched but draws nothing. */
function emptyFont() {
  const u16 = (...list) => Buffer.from(list.flatMap((n) => [(n >> 8) & 255, n & 255]));
  const u32 = (n) => Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  const tables = {
    cmap: Buffer.concat([u16(0, 1, 3, 1), u32(12), u16(4, 24, 0, 2, 2, 0, 0, 0xffff, 0, 0xffff, 1, 0)]),
    glyf: Buffer.alloc(4),
    head: Buffer.concat([u32(0x00010000), u32(0x00010000), u32(0), u32(0x5f0f3cf5), u16(0, 1000), Buffer.alloc(16), u16(0, 0, 500, 1000, 0, 8, 2, 0, 0)]),
    hhea: Buffer.concat([u32(0x00010000), u16(1000, 0, 0, 500, 0, 0, 500, 1, 0, 0, 0, 0, 0, 0, 0, 2)]),
    hmtx: u16(500, 0, 500, 0),
    loca: u16(0, 0, 0),
    maxp: Buffer.concat([u32(0x00010000), u16(2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)]),
    post: Buffer.concat([u32(0x00030000), Buffer.alloc(28)]),
  };
  const names = Object.keys(tables);
  const head = [u32(0x00010000), u16(names.length, 128, 3, names.length * 16 - 128)];
  const body = [];
  let offset = 12 + names.length * 16;
  for (const name of names) {
    const data = tables[name];
    const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
    let sum = 0;
    for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
    head.push(Buffer.from(name, 'latin1'), u32(sum), u32(offset), u32(data.length));
    body.push(padded);
    offset += padded.length;
  }
  return Buffer.concat([...head, ...body]);
}

/** Registers the font so that a character's code is the character itself (UTF-16). */
function registerEmptyFont(context) {
  const file = context.register(context.flateStream(emptyFont(), { Length1: emptyFont().length }));
  const toUnicode = context.register(context.flateStream([
    '/CIDInit /ProcSet findresource begin 12 dict begin begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def /CMapType 2 def',
    '1 begincodespacerange <0000> <FFFF> endcodespacerange',
    // A range may only change the last byte of its codes.
    ...Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0')).reduce((out, hi, i) => {
      if (i % 100 === 0) out.push(`${Math.min(100, 256 - i)} beginbfrange`);
      out.push(`<${hi}00> <${hi}FF> <${hi}00>`);
      if (i % 100 === 99 || i === 255) out.push('endbfrange');
      return out;
    }, []),
    'endcmap CMapName currentdict /CMap defineresource pop end end',
  ].join('\n')));
  const oneGlyph = context.register(context.flateStream(Buffer.from(Array.from({ length: 65536 * 2 }, (_, i) => i % 2))));
  const descriptor = context.register(context.obj({ Type: 'FontDescriptor', FontName: 'PolyKitTextLayer', Flags: 5, FontBBox: [0, 0, 500, 1000], ItalicAngle: 0, Ascent: 1000, Descent: 0, CapHeight: 1000, StemV: 80, FontFile2: file }));
  const descendant = context.register(context.obj({
    Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'PolyKitTextLayer', DW: 500, FontDescriptor: descriptor, CIDToGIDMap: oneGlyph,
    CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 },
  }));
  return context.register(context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'PolyKitTextLayer', Encoding: 'Identity-H', DescendantFonts: [descendant], ToUnicode: toUnicode }));
}

const MIRRORED = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«' };
/** PDF text is stored in the order it is drawn, left to right; numbers inside Arabic already are. */
const drawnOrder = (word) => (RTL.test(word)
  ? word.split(/([0-9\u0660-\u0669][0-9\u0660-\u0669.,/:%]*)/).reverse().map((part, i, all) => ((all.length - 1 - i) % 2 ? part : [...part].reverse().map((c) => MIRRORED[c] || c).join(''))).join('')
  : word);

const hex = (text) => [...Buffer.from(text, 'utf16le').swap16()].map((b) => b.toString(16).padStart(2, '0')).join('');
const num = (n) => String(Math.round(n * 1e4) / 1e4);

/** The matrix that undoes `m`; both are PDF style [a b c d e f]. */
function invert([a, b, c, d, e, f]) {
  const det = a * d - b * c;
  if (!Number.isFinite(det) || !det) throw new Error('Invalid page position');
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** The drawing commands that lay `lines` (picture pixels) over a page. `toPicture` maps the page to the picture. */
function textCommands(lines, toPicture, font) {
  const [a, b, c, d, e, f] = invert(toPicture);
  const out = ['BT 3 Tr'];
  for (const { words } of lines) {
    // Left to right, as drawn, whatever the language: readers turn Arabic lines around themselves.
    const drawn = [...words].sort((p, q) => p.x - q.x);
    drawn.forEach((word, i) => {
      // The space after a word belongs to it, so copied text keeps its spaces.
      const text = `${drawnOrder(word.text)}${i < drawn.length - 1 ? ' ' : ''}`;
      const cell = word.w / word.text.length;
      const { x } = word;
      const y = word.y + word.h;
      out.push(
        `/${font} ${num(word.h)} Tf ${num((cell / (word.h * 0.5)) * 100)} Tz`,
        `${[a, b, -c, -d, a * x + c * y + e, b * x + d * y + f].map(num).join(' ')} Tm <${hex(text)}> Tj`
      );
    });
  }
  out.push('ET');
  return out.join('\n');
}

/**
 * Adds an invisible, selectable text layer. `pages`: [{ page (from 1), lines (ocr/layout.js), toPicture }], where
 * `toPicture` is the matrix from the page's own points to pixels of the picture that was read.
 */
function addTextLayer(bytes, pages) {
  return edit(bytes, (doc) => {
    const { context } = doc;
    const all = doc.getPages();
    const font = registerEmptyFont(context);
    const save = context.register(context.contentStream([PDFOperator.of('q')]));
    const restore = context.register(context.contentStream([PDFOperator.of('Q')]));
    for (const { page, lines, toPicture } of pages) {
      const target = all[page - 1];
      if (!target || !lines.length) continue;
      const { node } = target;
      node.normalize();
      // What the page draws may leave its own scale behind, which must not reach the text.
      node.wrapContentStreams(save, restore);
      const key = node.newFontDictionary('PkText', font);
      node.addContentStream(context.register(context.flateStream(textCommands(lines, toPicture, key.decodeText()))));
    }
  });
}

/* ---------------------------------------------------------------- highlights and notes */

/** Turns a rectangle in shares of the page as shown (sourceDocs.js) into the page's own points: [x1, y1, x2, y2]. */
function toPoints(page, rect) {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const x0 = Math.max(media.x, crop.x);
  const y0 = Math.max(media.y, crop.y);
  const w = Math.min(media.x + media.width, crop.x + crop.width) - x0;
  const h = Math.min(media.y + media.height, crop.y + crop.height) - y0;
  const turn = ((page.getRotation().angle % 360) + 360) % 360;
  const point = (x, y) => ({
    0: [x0 + x * w, y0 + (1 - y) * h],
    90: [x0 + y * w, y0 + x * h],
    180: [x0 + (1 - x) * w, y0 + y * h],
    270: [x0 + (1 - y) * w, y0 + (1 - x) * h],
  }[turn] || [x0 + x * w, y0 + (1 - y) * h]);
  const [ax, ay] = point(rect.x, rect.y);
  const [bx, by] = point(rect.x + rect.w, rect.y + rect.h);
  return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
}

function wrapText(text, font, size, width) {
  const out = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const longer = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(longer, size) > width) {
        out.push(line);
        line = word;
      } else line = longer;
    }
    out.push(line);
  }
  return out;
}

/** Whether the fonts every PDF reader has can draw a text: Western European letters only. */
const canWrite = (text) => /^[\n\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/.test(text);

/** A copy of the PDF with every highlight, captured area and note as an annotation other PDF apps can show and edit. */
function addAnnotations(bytes, highlights) {
  return edit(bytes, async (doc) => {
    const { context } = doc;
    const pages = doc.getPages();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const look = (box, content, resources = {}) => context.register(context.flateStream(content, { Type: 'XObject', Subtype: 'Form', BBox: box, Resources: resources }));
    const add = (page, box, entries) => page.node.addAnnot(context.register(context.obj({ Type: 'Annot', Rect: box, F: PRINT_FLAG, ...entries })));

    for (const highlight of highlights) {
      const color = COLORS[highlight.color] || COLORS.yellow;
      const paint = color.join(' ');
      const common = {
        C: color,
        NM: PDFString.of(highlight.id),
        M: PDFString.fromDate(new Date(highlight.createdAt)),
        ...(highlight.note ? { Contents: PDFHexString.fromText(highlight.note) } : {}),
      };
      for (const p of new Set(highlight.rects.map((r) => r.p))) {
        const page = pages[p - 1];
        if (!page) continue;
        const boxes = highlight.rects.filter((r) => r.p === p).map((r) => toPoints(page, r));
        const box = [0, 1].map((i) => Math.min(...boxes.map((b) => b[i]))).concat([2, 3].map((i) => Math.max(...boxes.map((b) => b[i]))));
        if (highlight.type === 'text') {
          add(page, box, {
            ...common,
            Subtype: 'Highlight',
            QuadPoints: boxes.flatMap(([x1, y1, x2, y2]) => [x1, y2, x2, y2, x1, y1, x2, y1]),
            AP: { N: look(box, `/Mul gs ${paint} rg ${boxes.map(([x1, y1, x2, y2]) => `${num(x1)} ${num(y1)} ${num(x2 - x1)} ${num(y2 - y1)} re`).join(' ')} f`, { ExtGState: { Mul: { BM: 'Multiply' } } }) },
          });
        } else if (highlight.type === 'area') {
          const [x1, y1, x2, y2] = box;
          add(page, box, { ...common, Subtype: 'Square', BS: { W: 1.5 }, AP: { N: look(box, `${paint} RG 1.5 w ${num(x1 + 1)} ${num(y1 + 1)} ${num(x2 - x1 - 2)} ${num(y2 - y1 - 2)} re S`) } });
        } else if (canWrite(highlight.note) && !page.getRotation().angle) {
          const [x1, y1, x2, y2] = box;
          const lead = NOTE_FONT_SIZE * 1.35;
          const lines = wrapText(highlight.note, font, NOTE_FONT_SIZE, x2 - x1 - NOTE_PAD * 2);
          const low = Math.min(y1, y2 - lines.length * lead - NOTE_PAD * 2);
          const frame = [x1, low, x2, y2];
          const text = lines.map((line) => `${font.encodeText(line)} Tj T*`).join(' ');
          // As light as on screen, so the writing on it stays easy to read.
          const ground = color.map((c) => num(1 - (1 - c) * 0.42)).join(' ');
          add(page, frame, {
            ...common,
            Subtype: 'FreeText',
            DA: PDFString.of(`/Helv ${NOTE_FONT_SIZE} Tf 0.1 0.1 0.1 rg`),
            AP: { N: look(frame, `${ground} rg ${frame.slice(0, 2).map(num).join(' ')} ${num(x2 - x1)} ${num(y2 - low)} re f BT /Helv ${NOTE_FONT_SIZE} Tf 0.1 0.1 0.1 rg ${num(lead)} TL ${num(x1 + NOTE_PAD)} ${num(y2 - NOTE_PAD - NOTE_FONT_SIZE)} Td ${text} ET`, { Font: { Helv: font.ref } }) },
          });
        } else {
          // Writing the built-in PDF fonts cannot draw becomes a pop-up note, which every reader shows in its own font.
          const [x1, , , y2] = box;
          add(page, [x1, y2 - 20, x1 + 20, y2], { ...common, Subtype: 'Text', Name: PDFName.of('Comment') });
        }
      }
    }
  }, { keepLocks: true });
}

module.exports = { addTextLayer, addAnnotations, toPoints, invert, drawnOrder, NOTE_FONT_SIZE };
