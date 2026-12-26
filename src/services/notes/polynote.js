'use strict';

// `.polynote`: one page or notebook as a ZIP that works on another computer with no network.
//   manifest.json            the tree, titles, tags, linked materials, and the highlights made in them (`sources`)
//   pages/<ref>.md           page text
//   attachments/<sha1>.<ext> pictures and files the text links to
//   materials/<n>.<ext>      every linked course material and file, and the PDFs highlights were made on
//   cards.json               the questions and flashcards behind the pages (no review history)
// No tokens, settings or local paths are written. Import checks the whole archive before writing.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeZip, readZip } = require('../storage/zip');
const noteMaterials = require('../../shared/noteMaterials');
const sourceDocs = require('../../shared/sourceDocs');
const { sourceIdOf } = require('./sources');
const blocks = require('../../shared/notebookBlocks');
const { cleanExt } = require('../content/ext');
const { renameMediaIds } = require('../study/portableMedia');

const FORMAT = 'polynote';
const VERSION = 1;
const LIMITS = Object.freeze({ entries: 3000, entry: 50 * 1024 * 1024, total: 200 * 1024 * 1024, nodes: 500, sources: 1000 });
const ENTRY_RE = /^(?:manifest\.json|cards\.json|pages\/[a-z0-9]{1,12}\.md|attachments\/[a-f0-9]{40}\.[a-z0-9]{1,8}|materials\/\d{1,5}\.[a-z0-9]{1,8})$/;
const INLINE_ASSET_RE = /\]\(assets\/([a-f0-9]{40}\.[a-z0-9]{1,8})/g;

const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');
const extOf = (name) => (/\.([a-z0-9]{1,8})$/i.exec(String(name || ''))?.[1] || '').toLowerCase();
const json = (value) => Buffer.from(JSON.stringify(value, null, 2), 'utf8');
const invalid = (why) => new Error(`Not a usable .polynote file: ${why}.`);

/** The node and everything under it, parents before children. */
function membersOf(notebookStore, id) {
  const { nodes } = notebookStore.getTree();
  const root = nodes.find((n) => n.id === id);
  if (!root) throw new Error('Note not found');
  const out = [root];
  for (let i = 0; i < out.length; i += 1) out.push(...nodes.filter((n) => n.parentId === out[i].id));
  return out;
}

/**
 * `materialFile(entry)` resolves a Moodle material to a local file (downloading it if needed).
 * Returns `{ buffer, title, pages, materials, linkedOnly }`; a material that cannot be read stops the export.
 */
async function exportBundle({ notebookStore, studyDeckStore, id, materialFile }) {
  const members = membersOf(notebookStore, id);
  if (members.length > LIMITS.nodes) throw new Error(`A bundle holds at most ${LIMITS.nodes} notes.`);
  const refs = new Map(members.map((node, i) => [node.id, `n${i}`]));
  const files = new Map();
  const missing = [];
  const linkedOnly = [];
  const cards = [];
  let materialCount = 0;
  let total = 0;

  const add = (name, data, label) => {
    if (files.has(name)) return;
    total += data.length;
    if (data.length > LIMITS.entry) throw new Error(`"${label}" is larger than 50 MB and cannot be bundled.`);
    if (total > LIMITS.total) throw new Error('This notebook is larger than 200 MB. Export smaller parts.');
    files.set(name, data);
  };

  const packedFiles = new Map();
  /** Adds a file under materials/, once however many notes link it. Returns its name in the bundle. */
  function packFile(data, ext, label) {
    const key = `${sha1(data)}.${ext}`;
    if (!packedFiles.has(key)) {
      const file = `materials/${(materialCount += 1)}.${ext}`;
      add(file, data, label);
      packedFiles.set(key, file);
    }
    return packedFiles.get(key);
  }

  /** The PDF a document's highlights were made on, when the notes keep one. */
  const keptPdf = (source) => {
    const file = source?.file && notebookStore.sourceFilePath(source.file);
    return file ? fs.readFileSync(file) : null;
  };

  async function packMaterial(entry) {
    if (!noteMaterials.isBundleable(entry.kind === 'attachment' ? entry.ref : entry.name)) {
      linkedOnly.push(entry.name);
      return entry.kind === 'remote' ? { name: entry.name, link: entry } : null;
    }
    try {
      const source = entry.kind === 'attachment'
        ? notebookStore.attachmentPath(entry.ref.slice('assets/'.length))
        : await materialFile(entry);
      if (!source) throw new Error('missing');
      const ext = extOf(entry.kind === 'attachment' ? entry.ref : entry.name);
      return { name: entry.name, file: packFile(fs.readFileSync(source), ext, entry.name) };
    } catch (err) {
      if (/larger than/.test(err.message)) throw err;
      // The course may be gone; the copy that was read is still here.
      const kept = keptPdf(notebookStore.readSource(sourceIdOf(entry)));
      if (kept) return { name: `${entry.name.replace(/\.[a-z0-9]{1,8}$/i, '')}.pdf`, file: packFile(kept, 'pdf', entry.name) };
      missing.push(entry.name);
      return null;
    }
  }

  // source id -> the document's entry in the bundle, for every document these notes link or cite.
  const sources = new Map();
  async function packSource(id, packed = null) {
    const source = sources.has(id) ? null : notebookStore.readSource(id);
    if (!source) return;
    const material = packed || (await packMaterial(source.material));
    if (!material) return;
    const kept = keptPdf(source);
    const pdf = kept && packFile(kept, 'pdf', source.name);
    sources.set(id, {
      id,
      ...material,
      ...(pdf && pdf !== material.file ? { pdf } : {}),
      page: source.page,
      pages: source.pages,
      highlights: source.highlights,
    });
    for (const { image } of source.highlights) {
      const file = image && notebookStore.attachmentPath(image.slice('assets/'.length));
      if (file) add(`attachments/${image.slice('assets/'.length)}`, fs.readFileSync(file), source.name);
    }
  }

  const nodes = [];
  for (const node of members) {
    const out = { ref: refs.get(node.id), kind: node.kind, parent: refs.get(node.parentId) || null, title: node.title };
    if (node.courseCode) out.courseCode = node.courseCode;
    if (node.kind === 'page') {
      const page = notebookStore.readPage({ id: node.id });
      out.tags = page.tags;
      if (cleanExt(page.ext)) out.ext = page.ext;
      out.file = `pages/${out.ref}.md`;
      add(out.file, Buffer.from(page.markdown, 'utf8'), node.title);
      for (const [, assetId] of page.markdown.matchAll(INLINE_ASSET_RE)) {
        const source = notebookStore.attachmentPath(assetId);
        if (source) add(`attachments/${assetId}`, fs.readFileSync(source), assetId);
        else missing.push(`a picture in "${node.title}"`);
      }
      out.materials = [];
      for (const entry of notebookStore.materials({ pageId: node.id })) {
        const packed = await packMaterial(entry);
        if (!packed) continue;
        out.materials.push(packed);
        await packSource(sourceIdOf(entry), packed);
      }
      for (const { sourceId } of sourceDocs.citationsIn(page.markdown)) await packSource(sourceId);
      for (const { blockId, card } of studyDeckStore.notebookCardsForPage(node.id)) cards.push({ page: out.ref, blockId, card });
    }
    nodes.push(out);
  }
  if (missing.length) {
    throw new Error(`Nothing was exported because these could not be included: ${missing.join(', ')}.`);
  }

  const portable = studyDeckStore.portableCards(cards.map((c) => c.card));
  add('cards.json', json({ cards: cards.map((c, i) => ({ page: c.page, blockId: c.blockId, card: portable.cards[i] })), media: portable.media }), 'cards');
  add('manifest.json', json({ format: FORMAT, version: VERSION, kind: members[0].kind, nodes, sources: [...sources.values()] }), 'manifest');
  return {
    buffer: writeZip(files),
    title: members[0].title,
    pages: nodes.filter((n) => n.kind === 'page').length,
    materials: materialCount,
    linkedOnly,
  };
}

/** Everything an archive claims, checked. Throws before the caller writes anything. */
function readBundle(buffer) {
  const files = readZip(buffer, LIMITS);
  for (const [name, data] of files) {
    if (!ENTRY_RE.test(name)) throw invalid('it holds an unexpected file');
    if (name.startsWith('attachments/') && sha1(data) !== name.slice(12, 52)) throw invalid('a picture does not match its name');
    if (/^(attachments|materials)\//.test(name) && !noteMaterials.isBundleable(name)) {
      throw invalid('it holds a file type that is not allowed');
    }
  }
  const parse = (name) => {
    try {
      return JSON.parse(files.get(name).toString('utf8'));
    } catch {
      throw invalid(`${name} is unreadable`);
    }
  };
  const manifest = parse('manifest.json');
  if (manifest?.format !== FORMAT) throw invalid('it is not a PolyNotebooks bundle');
  if (manifest.version !== VERSION) throw invalid('it was made by a newer PolyKit');
  const nodes = manifest.nodes;
  if (!Array.isArray(nodes) || !nodes.length || nodes.length > LIMITS.nodes) throw invalid('its note list is invalid');

  const materialOf = (m) => {
    if (m?.link) return { link: noteMaterials.normalize({ ...m.link, kind: 'remote' }) };
    if (!/^materials\//.test(String(m?.file)) || !files.has(m.file)) throw invalid('a linked file is missing');
    return { file: m.file, name: String(m.name || 'file') };
  };
  const kinds = new Map();
  const clean = nodes.map((node, i) => {
    const ref = String(node?.ref || '');
    if (!/^[a-z0-9]{1,12}$/.test(ref) || kinds.has(ref)) throw invalid('its note list is invalid');
    if (node.kind !== 'notebook' && node.kind !== 'page') throw invalid('its note list is invalid');
    if (i === 0 ? node.parent !== null : kinds.get(node.parent) !== 'notebook') throw invalid('its note tree is invalid');
    kinds.set(ref, node.kind);
    const out = { ref, kind: node.kind, parent: node.parent, title: String(node.title || 'Untitled').slice(0, 200) };
    if (typeof node.courseCode === 'string') out.courseCode = node.courseCode.slice(0, 40);
    if (node.kind !== 'page') return out;
    if (node.file !== `pages/${ref}.md` || !files.has(node.file)) throw invalid('a page is missing');
    out.markdown = files.get(node.file).toString('utf8');
    out.tags = (Array.isArray(node.tags) ? node.tags : []).filter((t) => typeof t === 'string' && t.length <= 200).slice(0, 50);
    out.ext = cleanExt(node.ext);
    out.materials = (Array.isArray(node.materials) ? node.materials : []).slice(0, noteMaterials.MAX_MATERIALS).map(materialOf);
    return out;
  });
  const sources = (Array.isArray(manifest.sources) ? manifest.sources : []).slice(0, LIMITS.sources).map((source) => {
    if (!sourceDocs.SOURCE_ID_RE.test(String(source?.id))) throw invalid('a highlighted document is invalid');
    if (source.pdf !== undefined && !(/^materials\/\d+\.pdf$/.test(String(source.pdf)) && files.get(source.pdf)?.subarray(0, 1024).includes('%PDF-'))) {
      throw invalid('a highlighted document is missing');
    }
    return {
      id: source.id,
      material: materialOf(source),
      pdf: source.pdf || null,
      position: { page: source.page, pages: source.pages },
      highlights: sourceDocs.parseHighlights(source.highlights),
    };
  });

  const deck = files.has('cards.json') ? parse('cards.json') : { cards: [] };
  return { files, kind: clean[0].kind, nodes: clean, sources, cards: Array.isArray(deck.cards) ? deck.cards : [], media: deck.media || {} };
}

/** A bundled card, whose pictures may only be ones the bundle itself carries. */
function importedCard(raw, media, adopted) {
  const card = { ...raw };
  if (card.data) card.data = renameMediaIds(card.data, adopted);
  if (card.ext) card.ext = renameMediaIds(card.ext, adopted);
  delete card.source;
  delete card.id;
  const picture = (value) => (typeof media[value] === 'string' && /^data:image\//i.test(media[value]) ? media[value] : undefined);
  // A path or URL here would make the deck read a file from this computer.
  for (const key of ['promptImage', 'answerImage', 'backgroundImage']) card[key] = picture(card[key]);
  for (const key of ['prompt_image', 'answer_image', 'background_image', 'drag_items']) delete card[key];
  if (Array.isArray(card.dragItems)) card.dragItems = card.dragItems.map((item) => ({ ...item, image: picture(item?.image) }));
  return card;
}

/** Block ids this computer already uses get new ones, so the copy keeps its own cards. */
function freshIds(markdown, known) {
  const renamed = new Map();
  let text = markdown;
  for (const { id } of blocks.parse(markdown).blocks) {
    if (!id || !known.has(id) || renamed.has(id)) continue;
    const next = blocks.makeId();
    renamed.set(id, next);
    text = text.replace(new RegExp(`(\\^|id=)${id}(?![0-9a-z])`, 'g'), `$1${next}`);
  }
  return { text, renamed };
}

/** How many notebooks deep the bundle goes. Its nodes list a parent before its children. */
function notebookLevels(nodes) {
  const level = new Map();
  for (const node of nodes) level.set(node.ref, (level.get(node.parent) || 0) + Number(node.kind === 'notebook'));
  return Math.max(0, ...level.values());
}

/**
 * Adds the bundle's documents and highlights. A bundled course file becomes an attachment here, which gives the
 * document a new id: returns the notes' text with its citations pointing at it.
 */
function importSources(notebookStore, bundle, entryOf) {
  const renamed = new Map();
  for (const source of bundle.sources) {
    const material = entryOf(source.material);
    const id = sourceIdOf(material);
    renamed.set(source.id, id);
    if (!notebookStore.readSource(id)) {
      notebookStore.ensureSource(material, source.pdf ? { file: notebookStore.keepSourceFile(bundle.files.get(source.pdf)) } : {});
      notebookStore.setSourcePosition(id, source.position);
    }
    notebookStore.mergeHighlights(id, source.highlights);
  }
  return (markdown) => markdown.replace(/(polykit:\/\/open\/source\/)(src_[a-f0-9]{16})/g, (all, start, id) => (renamed.has(id) ? start + renamed.get(id) : all));
}

/** Adds the bundle under `parentId` (null: the top level). Nothing existing is changed. */
function importBundle({ notebookStore, studyDeckStore, notebookCardSync, buffer, parentId = null }) {
  const bundle = readBundle(buffer);
  // Checked before anything is written, so a bundle that is too deep leaves nothing behind.
  notebookStore.assertRoom(parentId, notebookLevels(bundle.nodes));
  const store = (name, file) => notebookStore.media.saveFile({ buffer: bundle.files.get(file), ext: extOf(file), filename: name });
  for (const file of bundle.files.keys()) if (file.startsWith('attachments/')) store(file, file);

  const entryOf = (m) => m.link || { kind: 'attachment', ref: `assets/${store(m.name, m.file).mediaId}`, name: m.name };
  const cited = importSources(notebookStore, bundle, entryOf);

  const known = studyDeckStore.notebookCardSources();
  const adopted = studyDeckStore.adoptMedia(bundle.media);
  const ids = new Map();
  let cards = 0;
  for (const node of bundle.nodes) {
    const parent = node.parent ? ids.get(node.parent) : parentId;
    const { text, renamed } = node.kind === 'page' ? freshIds(cited(node.markdown), known) : { text: '', renamed: new Map() };
    const created = notebookStore.createNode({
      kind: node.kind,
      parentId: parent,
      title: node.title,
      courseCode: node.courseCode || null,
      markdown: text,
    });
    ids.set(node.ref, created.id);
    if (node.kind !== 'page') continue;

    if (node.tags.length || node.ext) notebookStore.updateNode({ id: created.id, tags: node.tags.length ? node.tags : undefined, ext: node.ext });
    const materials = node.materials.map(entryOf);
    if (materials.length) notebookStore.addMaterials({ pageId: created.id }, materials);

    const own = bundle.cards
      .filter((c) => c?.page === node.ref && c.card && typeof c.blockId === 'string' && /^b-[0-9a-z]{6,12}$/.test(c.blockId))
      .map((c) => ({ id: renamed.get(c.blockId) || c.blockId, card: importedCard(c.card, bundle.media, adopted) }));
    if (own.length) cards += notebookCardSync.restore(created.id, own);
    notebookCardSync.sync(created.id);
  }
  return {
    id: ids.get(bundle.nodes[0].ref),
    kind: bundle.kind,
    pages: bundle.nodes.filter((n) => n.kind === 'page').length,
    cards,
  };
}

module.exports = { exportBundle, importBundle, readBundle, LIMITS };
