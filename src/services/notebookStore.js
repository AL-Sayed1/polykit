'use strict';

// PolyNotebooks on disk, under <dataDir>/notes:
//   <Notebook>/<Sub notebook>/<Page>.md   one Markdown file per page, with frontmatter
//   journals/YYYY-MM-DD.md                daily journal (quick capture appends here)
//   assets/<sha1>.<ext>                   shared attachments
//   .trash/<pageId>.md                    trashed pages, purged after 30 days
//   .sources/<source id>.json, files/     documents read beside notes and their highlights (notes/sources.js)
//   .history/<page id or date>/           earlier versions of a note (notes/history.js)
//   index.json                            order, notebook details and trash state
// The files hold the content; index.json is repaired from them when the two disagree.
// Every write runs under one lock, so the desktop app and the MCP process cannot interleave.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const revisioned = require('./storage/revisionedFile');
const { renameWithRetry } = require('./storage/atomicJson');
const { runMigrations } = require('./storage/migrations');
const frontmatter = require('../shared/frontmatter');
const noteRefs = require('../shared/noteRefs');
const { MAX_DEPTH } = require('../shared/notebookTreeModel');
const noteMaterials = require('../shared/noteMaterials');
const sourceDocs = require('../shared/sourceDocs');
const { keyBetween } = require('../shared/fractionalIndex');
const { ContentAddressedMedia, IMAGE_EXTS, DOCUMENT_EXTS, AUDIO_EXTS } = require('./contentAddressedMedia');
const files = require('./notes/files');
const { createChangeJournal } = require('./content/journal');
const { diffNodes } = require('./content/diff');
const { setExt, cleanExt } = require('./content/ext');
const { idTaken } = require('./content/keep');

const INDEX_VERSION = 1;
const MAX_NODES = 5000;
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const MAX_LINKS = 50;
const LINK_KINDS = new Set(['material', 'vault', 'url']);
const TRASH_DAYS = 30;
const ID_RE = /^(nb|pg)_[a-f0-9]{16}$/;
const ORDER_RE = /^[0-9A-Za-z]{0,99}[1-9A-Za-z]$/; // shared/fractionalIndex.js

const bodyRevision = (body) => crypto.createHash('sha1').update(body, 'utf8').digest('hex');
const makeId = (kind) => `${kind === 'notebook' ? 'nb' : 'pg'}_${crypto.randomBytes(8).toString('hex')}`;
const normalizeBody = (markdown) => files.toCanonicalAssets(String(markdown ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, ''));

function optionalText(value, max, label) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || value.length > max) throw new Error(`Invalid ${label}`);
  return value.trim() || null;
}

function stringList(value, label) {
  if (!Array.isArray(value) || value.length > MAX_LINKS || value.some((v) => typeof v !== 'string' || v.length > 200)) {
    throw new Error(`Invalid ${label}`);
  }
  return [...new Set(value.map((v) => v.trim()).filter(Boolean))];
}

function validLinks(links) {
  if (!Array.isArray(links) || links.length > MAX_LINKS) throw new Error('Invalid links');
  return links.map((link) => {
    if (!link || !LINK_KINDS.has(link.kind) || typeof link.ref !== 'string' || !link.ref || link.ref.length > 2000) {
      throw new Error('Invalid links: each needs kind (material, vault or url) and ref');
    }
    return { kind: link.kind, ref: link.ref };
  });
}

/** A place among its siblings, as notes.tree() gives it: strings that sort the way the notes do. */
function orderKey(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !ORDER_RE.test(value)) throw new Error('Invalid order');
  return value;
}

// Frontmatter keeps `ext` as one line of JSON.
function parseExt(value) {
  if (typeof value !== 'string') return cleanExt(value);
  try {
    return cleanExt(JSON.parse(value));
  } catch {
    return undefined;
  }
}

class NotebookStore {
  constructor({ dataDir, now = Date.now } = {}) {
    if (!dataDir) throw new Error('NotebookStore: dataDir required');
    this.root = path.join(dataDir, 'notes');
    this.indexFile = path.join(this.root, 'index.json');
    this.journalDir = path.join(this.root, 'journals');
    this.trashDir = path.join(this.root, '.trash');
    this.media = new ContentAddressedMedia({
      dir: path.join(this.root, 'assets'),
      exts: [...IMAGE_EXTS, ...DOCUMENT_EXTS, ...AUDIO_EXTS],
      fileExts: noteMaterials.BUNDLE_EXTS,
    });
    this.now = now;
    this._docs = new Map();
    this.changes = createChangeJournal({ dataDir, now });
  }

  /* ---------------------------------------------------------------- index */

  _timestamp() {
    return new Date(this.now()).toISOString();
  }

  _loadIndex() {
    const { data, revision } = revisioned.read(this.indexFile, { fallback: { version: INDEX_VERSION, nodes: {} } });
    const { data: index } = runMigrations({ name: 'notes index', data, currentVersion: INDEX_VERSION, steps: {} });
    if (!index || typeof index.nodes !== 'object' || !index.nodes) throw new Error('notes index is not readable');
    return { index, revision };
  }

  /** Runs `fn` with the notes lock held. */
  _locked(fn) {
    return revisioned.withLock(path.join(this.root, '.store'), fn);
  }

  /** Locked read-modify-write of index.json. A passed `expectedRevision` makes the edit strict. */
  _transaction(fn, { expectedRevision } = {}) {
    return this._locked(() => {
      const { index, revision } = this._loadIndex();
      if (expectedRevision !== undefined && expectedRevision !== revision) {
        throw new revisioned.ConflictError('The notes tree changed since it was read', { expectedRevision, actualRevision: revision });
      }
      const before = JSON.stringify(index);
      const result = fn(index);
      if (JSON.stringify(index) !== before) {
        revisioned.write(this.indexFile, index, { pretty: true });
        this.changes.append(diffNodes(JSON.parse(before).nodes, index.nodes));
      }
      return result;
    });
  }

  _node(index, id, { live = true } = {}) {
    const node = ID_RE.test(String(id)) && Object.hasOwn(index.nodes, id) ? index.nodes[id] : null;
    if (!node || (live && node.deletedAt)) throw new Error('Note not found');
    return node;
  }

  _ancestors(index, node) {
    const chain = [];
    for (let id = node.parentId; id && index.nodes[id] && chain.length <= MAX_DEPTH; id = index.nodes[id].parentId) {
      chain.unshift(index.nodes[id]);
    }
    return chain;
  }

  _dirOf(index, parentId) {
    if (!parentId) return this.root;
    const parent = index.nodes[parentId];
    return path.join(this.root, ...this._ancestors(index, parent).map((n) => n.name), parent.name);
  }

  _pathOf(index, node) {
    if (node.deletedAt && node.kind === 'page') return path.join(this.trashDir, `${node.id}.md`);
    return path.join(this._dirOf(index, node.parentId), node.name);
  }

  _courseOf(index, node) {
    return [node, ...this._ancestors(index, node).reverse()].find((n) => n.courseCode)?.courseCode || null;
  }

  _children(index, parentId) {
    return Object.values(index.nodes)
      .filter((n) => !n.deletedAt && n.parentId === parentId)
      .sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : 1));
  }

  _childrenMap(index) {
    const byParent = new Map();
    for (const n of Object.values(index.nodes)) {
      const k = n.parentId || null;
      let list = byParent.get(k);
      if (!list) {
        list = [];
        byParent.set(k, list);
      }
      list.push(n);
    }
    return byParent;
  }

  _subtree(index, id, byParent = null) {
    const root = index.nodes[id];
    if (!root) return [];
    const map = byParent || this._childrenMap(index);
    const out = [root];
    for (let i = 0; i < out.length; i += 1) {
      const kids = map.get(out[i].id);
      if (kids) out.push(...kids);
    }
    return out;
  }

  _takenNames(index, parentId, exceptId = null) {
    const dir = this._dirOf(index, parentId);
    const except = exceptId && index.nodes[exceptId];
    const taken = new Set(files.listDir(dir).map((e) => e.name.toLowerCase()));
    if (except && !except.deletedAt && except.parentId === parentId) taken.delete(except.name.toLowerCase());
    for (const node of this._children(index, parentId)) if (node.id !== exceptId) taken.add(node.name.toLowerCase());
    if (!parentId) for (const name of files.RESERVED_ROOT_NAMES) taken.add(name);
    return taken;
  }

  /** Throws unless `levels` notebooks, one inside another, fit under `parentId` (null: the top level). */
  assertRoom(parentId, levels) {
    const { index } = this._loadIndex();
    const used = parentId ? this._ancestors(index, this._node(index, parentId)).length + 1 : 0;
    if (used + levels > MAX_DEPTH) throw new Error(`Notebooks can be nested ${MAX_DEPTH} deep`);
  }

  _assertParent(index, parentId, kind, movingId = null) {
    if (parentId === null) return;
    const parent = this._node(index, parentId);
    if (parent.kind !== 'notebook') throw new Error('Only a notebook can contain notes');
    const chain = [...this._ancestors(index, parent), parent];
    if (movingId && chain.some((n) => n.id === movingId)) throw new Error('A notebook cannot move into itself');
    const height = movingId && kind === 'notebook'
      ? Math.max(...this._subtree(index, movingId).filter((n) => n.kind === 'notebook').map((n) => this._ancestors(index, n).length - this._ancestors(index, index.nodes[movingId]).length)) + 1
      : Number(kind === 'notebook');
    if (chain.length + height > MAX_DEPTH) throw new Error(`Notebooks can be nested ${MAX_DEPTH} deep`);
  }

  /* ---------------------------------------------------------------- page files */

  /** Parsed page or journal file, cached until its size or time changes. Null when missing. */
  _doc(file) {
    let stat;
    try {
      stat = fs.statSync(file);
    } catch (err) {
      if (err && err.code === 'ENOENT') return null;
      throw err;
    }
    const stamp = `${stat.mtimeMs}:${stat.size}`;
    const cached = this._docs.get(file);
    if (cached && cached.stamp === stamp) return cached;
    const parsed = frontmatter.parse(fs.readFileSync(file, 'utf8'));
    const body = files.toCanonicalAssets(parsed.body);
    const doc = { stamp, data: parsed.data, entries: parsed.entries, body, mtimeMs: stat.mtimeMs, refs: noteRefs.extract(body), folded: noteRefs.fold(body) };
    this._docs.set(file, doc);
    return doc;
  }

  _writeFile(file, patch, body, entries) {
    const depth = path.relative(this.root, path.dirname(file)).split(path.sep).filter(Boolean).length;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    revisioned.replaceText(file, frontmatter.stringify(patch, files.toDiskAssets(body, depth), entries));
    this._docs.delete(file);
  }

  _pageMeta(index, node) {
    return {
      id: node.id,
      title: node.title,
      notebook: node.parentId,
      course: this._courseOf(index, node),
      decks: node.deckId ? [node.deckId] : [],
    };
  }

  /** Rewrites a page's frontmatter (and asset links, which depend on its folder). */
  _refreshPage(index, node, patch = {}) {
    const file = this._pathOf(index, node);
    const doc = this._doc(file);
    if (!doc) return;
    this._writeFile(file, { ...this._pageMeta(index, node), ...patch }, doc.body, doc.entries);
  }

  /* ---------------------------------------------------------------- repair */

  // Adopts folders and pages that are on disk but not in the index (copied in by hand, or left by
  // an interrupted move). Entries whose file is missing are kept.
  _reconcile(index) {
    const claimed = new Set(Object.values(index.nodes).filter((n) => !n.deletedAt).map((n) => this._pathOf(index, n)));
    const lost = (node) => node && !node.deletedAt && !fs.existsSync(this._pathOf(index, node));
    const append = (parentId) => keyBetween(this._children(index, parentId).at(-1)?.order ?? null, null);
    const adopt = (node) => {
      const stamp = this._timestamp();
      index.nodes[node.id] = { order: append(node.parentId), createdAt: stamp, updatedAt: stamp, ...node };
    };
    // A trash or restore that stopped halfway leaves a listed page's file in .trash.
    for (const node of Object.values(index.nodes)) {
      if (node.kind === 'page' && lost(node)) this._relocate(path.join(this.trashDir, `${node.id}.md`), this._pathOf(index, node));
    }
    const walk = (dir, parentId, depth) => {
      for (const entry of files.listDir(dir)) {
        const full = path.join(dir, entry.name);
        if (entry.name.startsWith('.') || (!parentId && files.RESERVED_ROOT_NAMES.has(entry.name.toLowerCase()))) continue;
        if (Object.keys(index.nodes).length >= MAX_NODES) return;
        if (entry.isDirectory() && depth < MAX_DEPTH) {
          let node = Object.values(index.nodes).find((n) => !n.deletedAt && n.kind === 'notebook' && n.parentId === parentId && n.name === entry.name);
          // Folders without notes (attachments, leftovers) are not notebooks.
          if (!node && !files.hasNotes(full)) continue;
          if (!node) {
            const owner = files.listDir(full)
              .filter((e) => e.isFile() && e.name.endsWith('.md'))
              .map((e) => index.nodes[this._doc(path.join(full, e.name))?.data.notebook])
              .find((n) => n && n.kind === 'notebook' && lost(n));
            if (owner) {
              Object.assign(owner, { parentId, name: entry.name });
              node = owner;
            } else {
              const id = makeId('notebook');
              adopt({ id, parentId, kind: 'notebook', name: entry.name, title: files.cleanTitle(entry.name) || 'Untitled' });
              node = index.nodes[id];
            }
          }
          walk(full, node.id, depth + 1);
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md') && !claimed.has(full)) {
          const doc = this._doc(full);
          const known = index.nodes[doc.data.id];
          // Already listed here: its notebook folder was just matched above.
          if (known && !known.deletedAt && this._pathOf(index, known) === full) continue;
          if (known && known.kind === 'page' && lost(known)) {
            Object.assign(known, { parentId, name: entry.name });
          } else {
            const id = ID_RE.test(String(doc.data.id)) && !known && String(doc.data.id).startsWith('pg_') ? doc.data.id : makeId('page');
            const title = files.cleanTitle(doc.data.title || entry.name.slice(0, -3)) || 'Untitled';
            adopt({ id, parentId, kind: 'page', name: entry.name, title });
            this._writeFile(full, this._pageMeta(index, index.nodes[id]), doc.body, doc.entries);
          }
          claimed.add(full);
        }
      }
    };
    walk(this.root, null, 0);
  }

  /* ---------------------------------------------------------------- tree */

  /** When a page's text last changed (a body save does not touch index.json). */
  _modifiedAt(index, node) {
    try {
      return fs.statSync(this._pathOf(index, node)).mtime.toISOString();
    } catch {
      return node.updatedAt;
    }
  }

  getTree({ includeTrashed = false } = {}) {
    const nodes = this._transaction((index) => {
      this._reconcile(index);
      return Object.values(index.nodes)
        .filter((n) => includeTrashed || !n.deletedAt)
        .map((n) => ({ ...n, links: n.links || [], ...(n.kind === 'page' ? { updatedAt: this._modifiedAt(index, n) } : {}) }));
    });
    nodes.sort((a, b) => String(a.parentId || '').localeCompare(String(b.parentId || '')) || (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
    return { revision: revisioned.revisionOf(this.indexFile), nodes };
  }

  /** `keep` ({ id, order, createdAt }): the note is one from another copy of PolyKit and keeps those. */
  createNode({ kind = 'page', parentId = null, title, courseCode = null, markdown = '', keep = {} } = {}, options) {
    if (kind !== 'notebook' && kind !== 'page') throw new Error('Invalid kind');
    return this._transaction((index) => this._create(index, { kind, parentId, title, courseCode, markdown, keep }), options);
  }

  _create(index, { kind, parentId, title, courseCode, markdown = '', extra = {}, keep = {} }) {
    this._assertParent(index, parentId, kind);
    if (keep.id) {
      if (!ID_RE.test(keep.id) || keep.id.startsWith('nb_') !== (kind === 'notebook')) throw new Error(`Not the id of a ${kind}: ${keep.id}`);
      if (Object.hasOwn(index.nodes, keep.id)) throw idTaken(kind, keep.id, Boolean(index.nodes[keep.id].deletedAt));
    }
    if (Object.keys(index.nodes).length >= MAX_NODES) throw new Error(`PolyNotebooks holds at most ${MAX_NODES} notes`);
    const clean = files.cleanTitle(title) || 'Untitled';
    const body = normalizeBody(markdown);
    if (Buffer.byteLength(body) > MAX_PAGE_BYTES) throw new Error('Page is larger than 2 MB');
    const stamp = this._timestamp();
    const node = {
      id: keep.id || makeId(kind),
      parentId,
      kind,
      name: files.uniqueName(clean, kind === 'page' ? '.md' : '', this._takenNames(index, parentId)),
      title: clean,
      order: orderKey(keep.order) || keyBetween(this._children(index, parentId).at(-1)?.order ?? null, null),
      createdAt: keep.createdAt || stamp,
      updatedAt: stamp,
    };
    const course = optionalText(courseCode, 40, 'courseCode');
    if (course) node.courseCode = course;
    index.nodes[node.id] = node;
    if (kind === 'notebook') fs.mkdirSync(this._pathOf(index, node), { recursive: true });
    else this._writeFile(this._pathOf(index, node), { ...this._pageMeta(index, node), ...extra, created: node.createdAt, updated: stamp }, body, []);
    return { ...node };
  }

  /** Renames the file too. A page keeps its old title as an alias, so existing links still resolve. */
  renameNode({ id, title, courseCode } = {}, options) {
    const clean = title !== undefined ? files.cleanTitle(title) : null;
    if (title !== undefined && !clean) throw new Error('A title is required');
    return this._transaction((index) => {
      const node = this._node(index, id);
      const nextCode = courseCode !== undefined
        ? (String(courseCode || '').trim().toUpperCase().slice(0, 40) || null)
        : undefined;
      const titleChanged = Boolean(clean && clean !== node.title);
      const codeChanged = node.kind === 'notebook' && nextCode !== undefined && nextCode !== (node.courseCode || null);
      if (!titleChanged && !codeChanged) return { ...node };
      if (titleChanged) {
        const from = this._pathOf(index, node);
        const oldTitle = node.title;
        node.name = files.uniqueName(clean, node.kind === 'page' ? '.md' : '', this._takenNames(index, node.parentId, id));
        node.title = clean;
        node.updatedAt = this._timestamp();
        this._relocate(from, this._pathOf(index, node));
        if (node.kind === 'page') {
          const aliases = [].concat(this._doc(this._pathOf(index, node))?.data.aliases || [], oldTitle);
          this._refreshPage(index, node, { aliases: [...new Set(aliases)].filter((a) => a !== clean).slice(-20), updated: node.updatedAt });
        }
      }
      if (codeChanged) {
        node.courseCode = nextCode;
        node.updatedAt = this._timestamp();
      }
      return { ...node };
    }, options);
  }

  _relocate(from, to) {
    if (from === to || !fs.existsSync(from)) return;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    renameWithRetry(from, to);
    this._docs.clear();
  }

  /** Moves and/or reorders. With neither `beforeId` nor `afterId` the node goes last. */
  moveNode({ id, parentId = null, beforeId = null, afterId = null } = {}, options) {
    return this._transaction((index) => {
      const node = this._node(index, id);
      this._assertParent(index, parentId, node.kind, id);
      const siblings = this._children(index, parentId).filter((n) => n.id !== id);
      let at = siblings.length;
      const anchor = beforeId || afterId;
      if (anchor) {
        const position = siblings.findIndex((n) => n.id === anchor);
        if (position < 0) throw new Error('Reorder target is not in that notebook');
        at = beforeId ? position : position + 1;
      }
      // Two notes can share a place (added on two computers): then all of them get places of their own first.
      if (siblings.some((n, i) => i && !(siblings[i - 1].order < n.order))) siblings.forEach((n, i) => { n.order = keyBetween(siblings[i - 1]?.order ?? null, null); });
      const order = keyBetween(siblings[at - 1]?.order ?? null, siblings[at]?.order ?? null);
      const from = this._pathOf(index, node);
      if (parentId !== node.parentId) {
        node.name = files.uniqueName(node.title, node.kind === 'page' ? '.md' : '', this._takenNames(index, parentId));
      }
      const moved = parentId !== node.parentId;
      Object.assign(node, { parentId, order, updatedAt: this._timestamp() });
      if (moved) {
        this._relocate(from, this._pathOf(index, node));
        for (const item of this._subtree(index, id)) if (item.kind === 'page' && !item.deletedAt) this._refreshPage(index, item);
      }
      return { ...node };
    }, options);
  }

  updateNode({ id, courseCode, deckId, links, tags, ext, order } = {}, options) {
    return this._transaction((index) => {
      const node = this._node(index, id);
      if (order !== undefined) node.order = orderKey(order) || node.order;
      if (courseCode !== undefined) node.courseCode = optionalText(courseCode, 40, 'courseCode') || undefined;
      if (deckId !== undefined) node.deckId = optionalText(deckId, 80, 'deckId') || undefined;
      if (links !== undefined) node.links = validLinks(links);
      node.updatedAt = this._timestamp();
      if (tags !== undefined && node.kind !== 'page') throw new Error('Only a page can keep tags');
      const patch = tags === undefined ? {} : { tags: stringList(tags, 'tags') };
      if (ext !== undefined) {
        if (node.kind !== 'page') throw new Error('Only a page can keep ext');
        const doc = this._doc(this._pathOf(index, node));
        let next = parseExt(doc?.data.ext);
        for (const [addonId, value] of Object.entries(ext || {})) next = setExt(next, addonId, value);
        patch.ext = next || null;
      }
      for (const item of this._subtree(index, id)) {
        if (item.kind === 'page' && !item.deletedAt) this._refreshPage(index, item, item.id === id ? patch : {});
      }
      return { ...node };
    }, options);
  }

  /* ---------------------------------------------------------------- trash */

  trashNode({ id } = {}, options) {
    return this._transaction((index) => {
      this._node(index, id);
      const subtree = this._subtree(index, id).filter((n) => !n.deletedAt);
      const folders = subtree.filter((n) => n.kind === 'notebook').map((n) => this._pathOf(index, n));
      const pages = subtree.filter((n) => n.kind === 'page').map((n) => [n, this._pathOf(index, n)]);
      const deletedAt = this._timestamp();
      for (const node of subtree) Object.assign(node, { deletedAt, trashRoot: id });
      for (const [node, from] of pages) this._relocate(from, this._pathOf(index, node));
      for (const folder of folders.reverse()) files.removeIfEmpty(folder);
      return { trashed: subtree.length };
    }, options);
  }

  /** Restores a node with everything trashed along with it, plus any notebooks it needs above it. */
  restoreNode({ id } = {}, options) {
    return this._transaction((index) => {
      const node = this._node(index, id, { live: false });
      if (!node.deletedAt) return { ...node };
      const group = this._subtree(index, id).filter((n) => n.deletedAt && n.trashRoot === node.trashRoot);
      const needed = this._ancestors(index, node).filter((n) => n.deletedAt);
      // Parents first, so every path resolves when its turn comes.
      for (const item of [...needed, ...group]) {
        const from = item.kind === 'page' ? this._pathOf(index, item) : null;
        const name = files.uniqueName(item.title, item.kind === 'page' ? '.md' : '', this._takenNames(index, item.parentId, item.id));
        delete item.deletedAt;
        delete item.trashRoot;
        item.name = name;
        if (from) {
          this._relocate(from, this._pathOf(index, item));
          this._refreshPage(index, item);
        } else {
          fs.mkdirSync(this._pathOf(index, item), { recursive: true });
        }
      }
      return { ...node };
    }, options);
  }

  purgeTrash({ olderThanDays = TRASH_DAYS } = {}) {
    const cutoff = this.now() - olderThanDays * 86400000;
    const removed = this._purge((n) => Date.parse(n.deletedAt) <= cutoff);
    return { purged: removed.length, pageIds: removed.filter((n) => n.kind === 'page').map((n) => n.id) };
  }

  /** Permanent: everything in Trash. `pageIds` are the pages that went. */
  emptyTrash() {
    const removed = this._purge(() => true);
    return { purged: removed.length, pageIds: removed.filter((n) => n.kind === 'page').map((n) => n.id) };
  }

  /** Permanent: one trashed node with everything inside it. */
  deleteForever({ id } = {}) {
    const removed = this._transaction((index) => {
      const node = this._node(index, id, { live: false });
      if (!node.deletedAt) throw new Error('Only items in Trash can be deleted permanently');
      const inside = new Set(this._subtree(index, id).map((n) => n.id));
      const old = Object.values(index.nodes).filter((n) => n.deletedAt && inside.has(n.id));
      const gone = old.filter((n) => this._subtree(index, n.id).every((child) => inside.has(child.id) && child.deletedAt));
      for (const item of gone) delete index.nodes[item.id];
      return gone;
    });
    for (const node of removed) if (node.kind === 'page') this._removeTrashed(node.id);
    return { purged: removed.length, pageIds: removed.filter((n) => n.kind === 'page').map((n) => n.id) };
  }

  /** Clears or remaps `node.deckId` references when linked Study Hub decks are permanently deleted or merged. */
  unlinkDeckIds(deckIds = [], remapToId = null) {
    const idSet = new Set((Array.isArray(deckIds) ? deckIds : []).map((x) => String(x || '').trim()).filter(Boolean));
    if (!idSet.size) return { updated: 0 };
    const replacement = remapToId ? String(remapToId).trim() : null;
    const updated = this._transaction((index) => {
      let count = 0;
      for (const node of Object.values(index.nodes || {})) {
        if (node.deckId && idSet.has(String(node.deckId))) {
          if (replacement) node.deckId = replacement;
          else delete node.deckId;
          count += 1;
        }
      }
      return count;
    });
    return { updated };
  }

  _removeTrashed(id) {
    fs.rmSync(path.join(this.trashDir, `${id}.md`), { force: true });
    this._dropHistory(id);
  }

  /** Removes the trashed nodes `wanted` picks, with their files. */
  _purge(wanted) {
    const removed = this._transaction((index) => {
      const byParent = this._childrenMap(index);
      const old = Object.values(index.nodes).filter((n) => n.deletedAt && wanted(n));
      const oldSet = new Set(old);
      // A notebook stays while anything inside it is still restorable.
      const gone = old.filter((n) => this._subtree(index, n.id, byParent).every((child) => oldSet.has(child)));
      for (const node of gone) delete index.nodes[node.id];
      return gone;
    });
    // Index first: an interruption here leaves only unlisted files in .trash.
    for (const node of removed) if (node.kind === 'page') this._removeTrashed(node.id);
    return removed;
  }

  /* ---------------------------------------------------------------- pages */

  /** A node with its top-level notebook (null when unfiled) and the live pages under it. */
  context({ id } = {}) {
    const { index } = this._loadIndex();
    const node = this._node(index, id, { live: false });
    const top = this._ancestors(index, node)[0] || (node.kind === 'notebook' ? node : null);
    return {
      node: { ...node },
      root: top ? { ...top } : null,
      courseCode: this._courseOf(index, node),
      pageIds: this._subtree(index, id).filter((n) => n.kind === 'page' && !n.deletedAt).map((n) => n.id),
    };
  }

  readPage({ id } = {}) {
    const { index } = this._loadIndex();
    const node = this._node(index, id, { live: false });
    if (node.kind !== 'page') throw new Error('Not a page');
    const doc = this._doc(this._pathOf(index, node));
    return {
      id,
      title: node.title,
      parentId: node.parentId,
      markdown: doc ? doc.body : '',
      revision: doc ? bodyRevision(doc.body) : null,
      tags: [].concat(doc?.data.tags || []),
      ext: parseExt(doc?.data.ext) || {},
      updatedAt: doc ? new Date(doc.mtimeMs).toISOString() : node.updatedAt,
    };
  }

  /**
   * Saves a page body; only that page's file is written. `expectedRevision` is the revision last
   * read (null: the file did not exist). Renames and moves do not change it.
   */
  writePage({ id, markdown, expectedRevision } = {}) {
    return this._locked(() => {
      const { index } = this._loadIndex();
      // A trashed page still accepts its editor's last save.
      const node = this._node(index, id, { live: false });
      if (node.kind !== 'page') throw new Error('Not a page');
      return this._saveBody(this._pathOf(index, node), markdown, expectedRevision, this._pageMeta(index, node));
    });
  }

  _saveBody(file, markdown, expectedRevision, meta) {
    const body = normalizeBody(markdown);
    if (Buffer.byteLength(body) > MAX_PAGE_BYTES) throw new Error('Page is larger than 2 MB');
    const doc = this._doc(file);
    const current = doc ? bodyRevision(doc.body) : null;
    if (doc && doc.body === body) return { revision: current, saved: false };
    if (expectedRevision !== undefined && expectedRevision !== current) {
      throw new revisioned.ConflictError('This note changed since it was opened', { file, expectedRevision, actualRevision: current });
    }
    // The new text matters more than the old: a version that cannot be kept is reported, and the note is saved.
    let historyError = null;
    try {
      if (doc) this._beforeEdit(meta.journal || meta.id, doc, body);
    } catch (err) {
      historyError = err.message || String(err);
    }
    const stamp = this._timestamp();
    this._writeFile(file, { ...meta, created: doc?.data.created || stamp, updated: stamp }, body, doc?.entries);
    const revision = bodyRevision(body);
    const entity = meta.journal ? 'journal' : 'page';
    this.changes.append([{ entity, kind: doc ? 'updated' : 'created', id: meta.journal || meta.id, revision }]);
    return { revision, saved: true, ...(historyError ? { historyError } : {}) };
  }

  /* ---------------------------------------------------------------- search and attachments */

  /** Every live page and journal day with its parsed file. */
  _allDocs() {
    const { index } = this._loadIndex();
    const out = [];
    for (const node of Object.values(index.nodes)) {
      if (node.deletedAt || node.kind !== 'page') continue;
      const doc = this._doc(this._pathOf(index, node));
      out.push({ kind: 'page', id: node.id, title: node.title, doc });
    }
    for (const date of this.listJournals()) {
      out.push({ kind: 'journal', id: date, title: date, doc: this._doc(path.join(this.journalDir, `${date}.md`)) });
    }
    return out;
  }

  search(query, { limit = 50 } = {}) {
    const needle = noteRefs.fold(String(query || '').slice(0, 200));
    if (!needle) return [];
    const byTitle = [];
    const byContent = [];
    for (const { kind, id, title, doc } of this._allDocs()) {
      const inTitle = noteRefs.fold(title).includes(needle);
      const at = doc ? doc.folded.indexOf(needle) : -1;
      if (!inTitle && at < 0) continue;
      // Folding can change lengths slightly; the snippet only needs to be near the match.
      const snippet = at < 0 ? '' : doc.body.slice(Math.max(0, at - 60), at + needle.length + 60).replace(/\s+/g, ' ').trim();
      (inTitle ? byTitle : byContent).push({ kind, id, title, matchIn: inTitle ? 'title' : 'content', snippet });
    }
    return [...byTitle, ...byContent].slice(0, Math.min(Math.max(1, limit), 200));
  }

  /** Stores an attachment. Link it from a note as `ref` (`assets/<id>`). */
  attach(payload) {
    const { mediaId, ...saved } = this.media.save(payload);
    return { attachmentId: mediaId, ref: `assets/${mediaId}`, ...saved };
  }

  /** Stores a file a person picked or dropped, also of the types the reader converts (.doc, .odt, .txt, …). */
  attachFile({ buffer, filename }) {
    const ext = path.extname(String(filename || '')).slice(1).toLowerCase();
    if (!sourceDocs.DOCUMENT_EXTS.includes(ext) || DOCUMENT_EXTS.includes(ext)) return this.attach({ buffer, filename });
    const saved = this.media.saveFile({ buffer, ext, filename });
    return { attachmentId: saved.mediaId, ref: `assets/${saved.mediaId}`, ...saved };
  }

  attachmentPath(attachmentId) {
    return this.media.pathFor(attachmentId);
  }
}

Object.assign(NotebookStore.prototype, require('./notes/journal'), require('./notes/materials'), require('./notes/sources'), require('./notes/crops'), require('./notes/history'), require('./notes/transfer'));

module.exports = { NotebookStore };
