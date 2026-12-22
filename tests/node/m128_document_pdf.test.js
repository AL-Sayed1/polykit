'use strict';

// Word and PowerPoint to PDF: which program is used, what it is told, and PolyKit's own reading of the files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createDocumentPdf } = require('../../src/main/documentPdf');
const { readOfficeDocument } = require('../../src/services/officeDocument');
const { writeZip } = require('../../src/services/storage/zip');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pk-docpdf-'));
const PDF = Buffer.from('%PDF-1.4\n%%EOF');
const text = (value) => Buffer.from(value, 'utf8');
const rels = (...list) => text(`<Relationships>${list.map(([id, type, target, mode = '']) => `<Relationship Id="${id}" Type="x/${type}" Target="${target}"${mode}/>`).join('')}</Relationships>`);

const DOCX = writeZip(new Map([
  ['word/document.xml', text(`<w:document><w:body>
    <w:p><w:pPr><w:pStyle w:val="H1"/></w:pPr><w:r><w:t>Title</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Bold</w:t></w:r><w:r><w:rPr><w:b w:val="0"/></w:rPr><w:t> plain</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="3"/></w:numPr></w:pPr><w:r><w:t>Step</w:t></w:r></w:p>
    <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
  </w:body></w:document>`)],
  ['word/styles.xml', text('<w:styles><w:style w:styleId="H1"><w:name w:val="heading 1"/></w:style></w:styles>')],
  ['word/numbering.xml', text('<w:numbering><w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="3"><w:abstractNumId w:val="7"/></w:num></w:numbering>')],
]));

const TREE = (inner) => text(`<p:sld><p:cSld><p:spTree>${inner}</p:spTree></p:cSld></p:sld>`);
const PPTX = writeZip(new Map([
  ['ppt/presentation.xml', text('<p:presentation><p:sldIdLst><p:sldId r:id="r2"/><p:sldId r:id="r1"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/></p:presentation>')],
  ['ppt/_rels/presentation.xml.rels', rels(['r1', 'slide', 'slides/slide1.xml'], ['r2', 'slide', 'slides/slide2.xml'])],
  ['ppt/slides/slide1.xml', TREE('<p:sp><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12700" cy="12700"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:t>Second</a:t></a:r></a:p></p:txBody></p:sp>')],
  ['ppt/slides/slide2.xml', TREE('<p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:p><a:r><a:rPr b="1"/><a:t>First</a:t></a:r></a:p></p:txBody></p:sp>')],
  ['ppt/slides/_rels/slide1.xml.rels', rels(['r1', 'slideLayout', '../slideLayouts/slideLayout1.xml'])],
  ['ppt/slides/_rels/slide2.xml.rels', rels(['r1', 'slideLayout', '../slideLayouts/slideLayout1.xml'])],
  ['ppt/slideLayouts/slideLayout1.xml', TREE('<p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="127000" y="254000"/><a:ext cx="1270000" cy="635000"/></a:xfrm></p:spPr></p:sp>')],
  ['ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels(['r1', 'slideMaster', '../slideMasters/slideMaster1.xml'])],
  ['ppt/slideMasters/slideMaster1.xml', text('<p:sldMaster><p:cSld><p:spTree/></p:cSld><p:txStyles><p:titleStyle><a:lvl1pPr algn="ctr"><a:defRPr sz="4400"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill></a:defRPr></a:lvl1pPr></p:titleStyle></p:txStyles></p:sldMaster>')],
  ['ppt/slideMasters/_rels/slideMaster1.xml.rels', rels(['r1', 'theme', '../theme/theme1.xml'])],
  ['ppt/theme/theme1.xml', text('<a:theme><a:themeElements><a:clrScheme><a:dk1><a:srgbClr val="112233"/></a:dk1></a:clrScheme></a:themeElements></a:theme>')],
]));

test('a Word file is read as headings, styled text, numbered items and tables', () => {
  const { kind, blocks } = readOfficeDocument(DOCX, 'docx');
  assert.equal(kind, 'text');
  assert.deepEqual(blocks.map((b) => b.type), ['h', 'p', 'li', 'table']);
  assert.deepEqual(blocks[1].runs.map((r) => [r.text, r.bold]), [['Bold', true], [' plain', false]]);
  assert.deepEqual([blocks[2].ordered, blocks[2].level], [true, 1]);
  assert.equal(blocks[3].rows[0][0][0].runs[0].text, 'Cell');
});

test('slides keep the presentation order and take place, size and colour from the layout, master and theme', () => {
  const deck = readOfficeDocument(PPTX, 'pptx');
  assert.deepEqual([deck.width, deck.height, deck.slides.length], [720, 405, 2]);
  const title = deck.slides[0].shapes[0];
  assert.deepEqual([title.x, title.y, title.w, title.h], [10, 20, 100, 50]);
  assert.equal(title.paras[0].align, 'center');
  assert.deepEqual(title.paras[0].runs[0], { text: 'First', bold: true, italic: false, underline: false, size: 44, color: '#112233' });
  assert.equal(deck.slides[1].shapes[0].paras[0].runs[0].text, 'Second');
});

test('a format PolyKit cannot read is left to Office or LibreOffice; a damaged file throws', () => {
  assert.equal(readOfficeDocument(text('x'), 'ppt'), null);
  assert.throws(() => readOfficeDocument(text('not a zip'), 'docx'), /could not be read/);
});

test('the first program that works is used, once per file, and its failure moves on to the next', async () => {
  const dir = tmp();
  const source = path.join(dir, 'My lecture & $(notes);.docx');
  fs.writeFileSync(source, DOCX);
  const calls = [];
  const engine = (name, result) => ({ name, convert: async ({ input, output }) => { calls.push([name, path.basename(input)]); return result(output); } });
  const converter = createDocumentPdf({
    cacheDir: () => path.join(dir, 'cache'),
    engines: [engine('broken', () => { throw new Error('no'); }), engine('absent', () => false), engine('good', (output) => { fs.writeFileSync(output, PDF); return true; }), engine('unused', () => true)],
  });
  const [a, b] = await Promise.all([converter.toPdf(source, 'docx'), converter.toPdf(source, 'docx')]);
  assert.equal(a, b);
  assert.deepEqual(fs.readFileSync(a), PDF);
  await converter.toPdf(source, 'docx');
  // The other programs never see the real file name.
  assert.deepEqual(calls, [['broken', 'document.docx'], ['absent', 'document.docx'], ['good', 'document.docx']]);
});

test('when nothing can convert a file the message says what to do', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'old.ppt'), 'x');
  const converter = createDocumentPdf({ cacheDir: () => dir, engines: [{ name: 'none', convert: async () => false }] });
  await assert.rejects(converter.toPdf(path.join(dir, 'old.ppt'), 'ppt'), /LibreOffice/);
});

test('Office gets the paths outside its script and with macros off; LibreOffice gets a profile of its own', async () => {
  const dir = tmp();
  const source = path.join(dir, 'a.pptx');
  fs.writeFileSync(source, PPTX);
  const runs = [];
  const runProgram = async (file, args, options) => {
    runs.push({ file, args, env: options.env });
    const out = options.env?.PK_OUT || path.join(args[args.indexOf('--outdir') + 1], 'document.pdf');
    fs.writeFileSync(out, PDF);
  };
  await createDocumentPdf({ cacheDir: () => path.join(dir, 'w'), platform: 'win32', runProgram }).toPdf(source, 'pptx');
  const script = runs[0].args[runs[0].args.length - 1];
  assert.match(script, /AutomationSecurity = 3/);
  assert.doesNotMatch(script, /polykit-doc-|document\.pptx/);
  assert.match(runs[0].env.PK_IN, /document\.pptx$/);

  await createDocumentPdf({ cacheDir: () => path.join(dir, 'm'), platform: 'darwin', runProgram, exists: (f) => /soffice$/.test(f) }).toPdf(source, 'pptx');
  assert.match(runs[1].file, /LibreOffice\.app/);
  assert.match(runs[1].args[0], /^-env:UserInstallation=file:/);
});
