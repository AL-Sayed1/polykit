'use strict';

// Reads a .pptx or .docx into plain drawing data for the print page (renderer/print/document.js), for computers with
// no Office or LibreOffice. It keeps text, pictures, tables and slide positions; charts, SmartArt and effects are left out.
//   { kind: 'slides', width, height, slides: [{ background, shapes: [shape] }] }      sizes in points
//   { kind: 'text', blocks: [block] }
//   shape: { x, y, w, h, fill?, image?, anchor?, paras?: [para], table?: [[[para]]] }
//   para:  { runs: [{ text, bold, italic, underline, size?, color? }], align?, bullet?, level? }
const path = require('path');
const cheerio = require('cheerio');
const { extractZipEntries } = require('./documentExtractor');

const EMU_PER_POINT = 12700;
const MAX_ENTRY = 40 * 1024 * 1024;
const MAX_SLIDES = 500;
const MAX_BLOCKS = 20000;
const IMAGE_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };
const THEME_ALIASES = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };

const points = (emu) => Math.round((Number(emu) || 0) / EMU_PER_POINT * 100) / 100;

function openPackage(buffer) {
  const entries = extractZipEntries(buffer, MAX_ENTRY);
  const xml = (name) => (entries.has(name) ? cheerio.load(entries.get(name).toString('utf8'), { xmlMode: true }) : null);
  /** Relationship id → { target, type } for a part. */
  function rels(name) {
    const $ = xml(`${path.posix.dirname(name)}/_rels/${path.posix.basename(name)}.rels`);
    const out = new Map();
    $?.('Relationship').each((_, el) => {
      if ($(el).attr('TargetMode') === 'External') return;
      const target = String($(el).attr('Target') || '');
      out.set($(el).attr('Id'), {
        target: target.startsWith('/') ? target.slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(name), target)),
        type: String($(el).attr('Type') || '').split('/').pop(),
      });
    });
    return out;
  }
  function image(target) {
    const mime = IMAGE_MIME[path.posix.extname(target || '').slice(1).toLowerCase()];
    return mime && entries.has(target) ? `data:${mime};base64,${entries.get(target).toString('base64')}` : null;
  }
  return { entries, xml, rels, image };
}

const kids = ($, el, name) => $(el).children().toArray().filter((c) => c.name === name);
const kid = ($, el, ...names) => names.reduce((at, name) => (at ? kids($, at, name)[0] : null), el);

/* ---------------------------------------------------------------- PowerPoint */

function themeColors(pkg, masterRels) {
  const theme = [...masterRels.values()].find((r) => r.type === 'theme');
  const $ = theme && pkg.xml(theme.target);
  const out = {};
  $?.('a\\:clrScheme').first().children().each((_, el) => {
    const color = $(el).children().first();
    out[el.name.replace('a:', '')] = `#${color.attr('lastClr') || color.attr('val') || '000000'}`;
  });
  return out;
}

function readSlides(buffer) {
  const pkg = openPackage(buffer);
  const main = 'ppt/presentation.xml';
  const $p = pkg.xml(main);
  if (!$p) throw new Error('This presentation could not be read.');
  const size = $p('p\\:sldSz').first();
  const width = points(size.attr('cx')) || 960;
  const height = points(size.attr('cy')) || 540;
  const deckRels = pkg.rels(main);
  const parts = new Map();

  /** A slide, layout or master with its relationships, read once. */
  function part(name) {
    if (!name) return null;
    if (!parts.has(name)) {
      const $ = pkg.xml(name);
      const rels = $ ? pkg.rels(name) : new Map();
      const up = [...rels.values()].find((r) => r.type === (/slideLayouts\//.test(name) ? 'slideMaster' : 'slideLayout'));
      parts.set(name, $ && { name, $, rels, parent: /slideMasters\//.test(name) ? null : up?.target, colors: /slideMasters\//.test(name) ? themeColors(pkg, rels) : null });
    }
    return parts.get(name);
  }
  const chainOf = (name) => {
    const slide = part(name);
    const layout = part(slide?.parent);
    return [slide, layout, part(layout?.parent)].filter(Boolean);
  };

  function colorOf($, holder, colors) {
    const fill = holder && kid($, holder, 'a:solidFill');
    const value = fill && $(fill).children().first();
    if (!value?.length) return null;
    if (value[0].name === 'a:srgbClr') return `#${value.attr('val')}`;
    const name = value.attr('val');
    return value[0].name === 'a:schemeClr' ? colors[THEME_ALIASES[name] || name] || null : null;
  }

  function placeholderOf($, el) {
    const nv = kids($, el, 'p:nvSpPr')[0] || kids($, el, 'p:nvPicPr')[0];
    const ph = nv && kid($, nv, 'p:nvPr', 'p:ph');
    return ph ? { type: $(ph).attr('type') || 'body', idx: $(ph).attr('idx') || '' } : null;
  }

  /** The same placeholder on the layout or master, nearest first. */
  function inherited(chain, ph) {
    const kind = (type) => ({ ctrTitle: 'title', subTitle: 'body', obj: 'body' }[type] || type);
    return chain.slice(1).flatMap(({ $ }) => {
      const all = $('p\\:cSld > p\\:spTree').first().children('p\\:sp').toArray().map((el) => ({ $, el, ph: placeholderOf($, el) })).filter((x) => x.ph);
      const hit = all.find((x) => ph.idx && x.ph.idx === ph.idx) || all.find((x) => kind(x.ph.type) === kind(ph.type));
      return hit ? [hit] : [];
    });
  }

  const frameOf = ($, xfrm) => {
    const off = xfrm && kid($, xfrm, 'a:off');
    const ext = xfrm && kid($, xfrm, 'a:ext');
    return off && ext ? { x: points($(off).attr('x')), y: points($(off).attr('y')), w: points($(ext).attr('cx')), h: points($(ext).attr('cy')) } : null;
  };

  function textStyle(chain, type, level) {
    const master = chain[chain.length - 1];
    const style = /title/i.test(type || '') ? 'p\\:titleStyle' : type ? 'p\\:bodyStyle' : 'p\\:otherStyle';
    const para = master.$(`p\\:txStyles > ${style} > a\\:lvl${level + 1}pPr`).first();
    const props = para.children('a\\:defRPr');
    return { align: para.attr('algn'), size: Number(props.attr('sz')) / 100 || (type ? 20 : 18), color: props.length ? colorOf(master.$, props[0], master.colors || {}) : null };
  }

  function paragraphs($, body, { chain, colors, type, scale = 1, color = null }) {
    return kids($, body, 'a:p').map((p) => {
      const props = kids($, p, 'a:pPr')[0];
      const level = Math.min(8, Number(props && $(props).attr('lvl')) || 0);
      const base = textStyle(chain, type, level);
      const runs = [];
      for (const run of $(p).children().toArray()) {
        if (run.name === 'a:br') runs.push({ text: '\n' });
        if (run.name !== 'a:r' && run.name !== 'a:fld') continue;
        const r = kids($, run, 'a:rPr')[0];
        const attr = (name) => (r ? $(r).attr(name) : undefined);
        runs.push({
          text: kids($, run, 'a:t').map((t) => $(t).text()).join(''),
          bold: attr('b') === '1',
          italic: attr('i') === '1',
          underline: Boolean(attr('u')) && attr('u') !== 'none',
          size: Math.round((Number(attr('sz')) / 100 || base.size) * scale * 10) / 10,
          color: (r && colorOf($, r, colors)) || color || base.color || colors.dk1 || '#000000',
        });
      }
      const none = props && kids($, props, 'a:buNone').length;
      const marked = props && (kids($, props, 'a:buChar').length || kids($, props, 'a:buAutoNum').length);
      const algn = (props && $(props).attr('algn')) || base.align;
      return {
        runs,
        level,
        bullet: Boolean(runs.length && !none && (marked || ['body', 'obj'].includes(type))),
        align: { ctr: 'center', r: 'right', just: 'justify' }[algn] || (type === 'ctrTitle' || type === 'subTitle' ? 'center' : 'left'),
      };
    });
  }

  function shapesOf(chain, source, { decoration = false } = {}) {
    const { $, rels } = source;
    const colors = chain[chain.length - 1].colors || {};
    const out = [];
    const walk = (parent, move) => {
      for (const el of $(parent).children().toArray()) {
        if (el.name === 'p:grpSp') {
          const xfrm = kid($, el, 'p:grpSpPr', 'a:xfrm');
          const outer = frameOf($, xfrm);
          const chOff = xfrm && kid($, xfrm, 'a:chOff');
          const chExt = xfrm && kid($, xfrm, 'a:chExt');
          if (!outer || !chOff || !chExt) {
            walk(el, move);
            continue;
          }
          const inner = { x: points($(chOff).attr('x')), y: points($(chOff).attr('y')), w: points($(chExt).attr('cx')) || 1, h: points($(chExt).attr('cy')) || 1 };
          const [sx, sy] = [outer.w / inner.w, outer.h / inner.h];
          walk(el, (f) => move({ x: outer.x + (f.x - inner.x) * sx, y: outer.y + (f.y - inner.y) * sy, w: f.w * sx, h: f.h * sy }));
          continue;
        }
        const ph = placeholderOf($, el);
        if (decoration && ph) continue;
        const parents = ph ? inherited(chain, ph) : [];
        const props = kids($, el, 'p:spPr')[0];
        const own = frameOf($, (props && kids($, props, 'a:xfrm')[0]) || kids($, el, 'p:xfrm')[0]);
        const frame = own || parents.map((x) => frameOf(x.$, kid(x.$, x.el, 'p:spPr', 'a:xfrm'))).find(Boolean);
        if (!frame) continue;
        const shape = { ...move(frame) };
        if (el.name === 'p:pic') {
          const blip = $(el).find('a\\:blip').first();
          shape.image = pkg.image(rels.get(blip.attr('r:embed'))?.target);
          if (shape.image) out.push(shape);
          continue;
        }
        if (el.name === 'p:graphicFrame') {
          const table = $(el).find('a\\:tbl').first()[0];
          if (!table) continue;
          shape.table = kids($, table, 'a:tr').map((row) => kids($, row, 'a:tc').map((cell) => {
            const body = kids($, cell, 'a:txBody')[0];
            return body ? paragraphs($, body, { chain, colors }) : [];
          }));
          out.push(shape);
          continue;
        }
        if (el.name !== 'p:sp') continue;
        const fill = props && colorOf($, props, colors);
        if (fill) shape.fill = fill;
        const body = kids($, el, 'p:txBody')[0];
        if (body) {
          const box = kids($, body, 'a:bodyPr')[0];
          const fit = box && kids($, box, 'a:normAutofit')[0];
          const anchor = [box && $(box).attr('anchor'), ...parents.map((x) => x.$(kid(x.$, x.el, 'p:txBody', 'a:bodyPr')).attr('anchor'))].find(Boolean);
          shape.anchor = { ctr: 'center', b: 'end' }[anchor] || 'start';
          const font = kid($, el, 'p:style', 'a:fontRef', 'a:schemeClr');
          const name = font && $(font).attr('val');
          shape.paras = paragraphs($, body, { chain, colors, type: ph?.type, color: colors[THEME_ALIASES[name] || name] || null, scale: (Number(fit && $(fit).attr('fontScale')) || 100000) / 100000 });
        }
        if (fill || shape.paras?.some((p) => p.runs.length)) out.push(shape);
      }
    };
    walk($('p\\:cSld > p\\:spTree').first()[0], (f) => f);
    return out;
  }

  function backgroundOf(chain) {
    const colors = chain[chain.length - 1].colors || {};
    for (const { $, rels } of chain) {
      const props = $('p\\:cSld > p\\:bg > p\\:bgPr').first()[0];
      if (props) {
        const image = pkg.image(rels.get($(props).find('a\\:blip').first().attr('r:embed'))?.target);
        const color = colorOf($, props, colors);
        if (image || color) return { image, color };
      }
      const ref = $('p\\:cSld > p\\:bg > p\\:bgRef > a\\:schemeClr').first().attr('val');
      if (ref) return { color: colors[THEME_ALIASES[ref] || ref] || '#ffffff' };
    }
    return { color: '#ffffff' };
  }

  const slides = $p('p\\:sldIdLst > p\\:sldId').toArray().slice(0, MAX_SLIDES)
    .map((el) => deckRels.get($p(el).attr('r:id'))?.target)
    .filter((name) => part(name))
    .map((name) => {
      const chain = chainOf(name);
      const decoration = [...chain.slice(1)].reverse().flatMap((source) => shapesOf(chain, source, { decoration: true }));
      return { background: backgroundOf(chain), shapes: [...decoration, ...shapesOf(chain, chain[0])] };
    });
  if (!slides.length) throw new Error('This presentation has no slides.');
  return { kind: 'slides', width, height, slides };
}

/* ---------------------------------------------------------------- Word */

function readText(buffer) {
  const pkg = openPackage(buffer);
  const main = 'word/document.xml';
  const $ = pkg.xml(main);
  const body = $?.('w\\:body').first()[0];
  if (!body) throw new Error('This document could not be read.');
  const rels = pkg.rels(main);
  const headings = new Map();
  const $s = pkg.xml('word/styles.xml');
  $s?.('w\\:style').each((_, el) => {
    const name = String($s(el).children('w\\:name').attr('w:val') || '');
    const level = /^title$/i.test(name) ? 1 : Number(/^heading (\d)$/i.exec(name)?.[1]) || 0;
    if (level) headings.set($s(el).attr('w:styleId'), Math.min(6, level));
  });
  const numbered = new Set();
  const $n = pkg.xml('word/numbering.xml');
  if ($n) {
    const ordered = new Set($n('w\\:abstractNum').toArray().filter((el) => {
      const format = $n(el).children('w\\:lvl').first().children('w\\:numFmt').attr('w:val');
      return format && format !== 'bullet';
    }).map((el) => $n(el).attr('w:abstractNumId')));
    $n('w\\:num').each((_, el) => {
      if (ordered.has($n(el).children('w\\:abstractNumId').attr('w:val'))) numbered.add($n(el).attr('w:numId'));
    });
  }

  const on = (props, name) => {
    const el = props && kids($, props, name)[0];
    return Boolean(el) && !['0', 'false', 'none'].includes($(el).attr('w:val'));
  };

  function paragraph(p) {
    const props = kids($, p, 'w:pPr')[0];
    const val = (name) => (props ? $(props).children(name).attr('w:val') : undefined);
    const blocks = [];
    const out = { type: 'p', runs: [], align: { center: 'center', right: 'right', end: 'right', both: 'justify' }[val('w\\:jc')] || null };
    const heading = headings.get(val('w\\:pStyle'));
    const num = props && kids($, props, 'w:numPr')[0];
    if (heading) Object.assign(out, { type: 'h', level: heading });
    else if (num) {
      Object.assign(out, {
        type: 'li',
        level: Number($(num).children('w\\:ilvl').attr('w:val')) || 0,
        ordered: numbered.has($(num).children('w\\:numId').attr('w:val')),
      });
    }
    $(p).find('w\\:r').each((_, r) => {
      const rp = kids($, r, 'w:rPr')[0];
      const style = { bold: on(rp, 'w:b'), italic: on(rp, 'w:i'), underline: on(rp, 'w:u') };
      for (const el of $(r).children().toArray()) {
        if (el.name === 'w:t') out.runs.push({ text: $(el).text(), ...style });
        else if (el.name === 'w:tab') out.runs.push({ text: '\t', ...style });
        else if (el.name === 'w:br' && $(el).attr('w:type') === 'page') blocks.push({ type: 'break' });
        else if (el.name === 'w:br') out.runs.push({ text: '\n' });
        else if (el.name === 'w:drawing') {
          const image = pkg.image(rels.get($(el).find('a\\:blip').first().attr('r:embed'))?.target);
          if (image) blocks.push({ type: 'image', image, width: points($(el).find('wp\\:extent').first().attr('cx')) });
        }
      }
    });
    return [out, ...blocks];
  }

  function blocksOf(parent) {
    const out = [];
    for (const el of $(parent).children().toArray()) {
      if (out.length > MAX_BLOCKS) break;
      if (el.name === 'w:p') out.push(...paragraph(el));
      else if (el.name === 'w:sdt') out.push(...blocksOf(kids($, el, 'w:sdtContent')[0]));
      else if (el.name === 'w:tbl') out.push({ type: 'table', rows: kids($, el, 'w:tr').map((row) => kids($, row, 'w:tc').map((cell) => blocksOf(cell))) });
    }
    return out;
  }
  return { kind: 'text', blocks: blocksOf(body) };
}

/** Plain text and Markdown source, one paragraph a line. */
function readPlain(buffer) {
  const lines = buffer.toString('utf8').replace(/^\ufeff/, '').split(/\r\n?|\n/).slice(0, MAX_BLOCKS);
  return { kind: 'text', blocks: lines.map((text) => ({ type: 'p', runs: [{ text }] })) };
}

const READERS = { pptx: readSlides, docx: readText, txt: readPlain, md: readPlain };

/** Drawing data for a file, or null when PolyKit cannot read this format on its own. */
const readOfficeDocument = (buffer, ext) => (READERS[ext] ? READERS[ext](buffer) : null);

module.exports = { readOfficeDocument };
