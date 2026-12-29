'use strict';

// Documents read beside notes. Each has one record, notes/.sources/<source id>.json: which linked material it is,
// its highlights and where reading stopped. The PDF it was read from is kept as notes/.sources/files/<sha1>.pdf once
// it has a highlight or had to be converted, because highlights are places on that exact PDF and must survive the
// course closing. Documents nobody marked, cited or linked are dropped a month after they were last read.
// These are NotebookStore methods (mixed into its prototype).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeJsonAtomic, readJsonStrict, renameWithRetry } = require('../storage/atomicJson');
const { ConflictError } = require('../storage/revisionedFile');
const noteMaterials = require('../../shared/noteMaterials');
const sourceDocs = require('../../shared/sourceDocs');

const VERSION = 1;
const KEEP_DAYS = 30;
const FILE_RE = /^[a-f0-9]{40}\.pdf$/;
const sha1 = (data) => crypto.createHash('sha1').update(data).digest('hex');
const isPdf = (buffer) => Buffer.isBuffer(buffer) && buffer.subarray(0, 1024).includes('%PDF-');

/** The same linked file always has the same id, on every computer. */
const sourceIdOf = (material) => `src_${sha1(noteMaterials.keyOf(noteMaterials.normalize(material))).slice(0, 16)}`;

module.exports = {
  sourceIdOf,

  _sourceDir() {
    return path.join(this.root, '.sources');
  },

  _sourceFile(id) {
    if (!sourceDocs.SOURCE_ID_RE.test(String(id))) throw new Error('Unknown document');
    return path.join(this._sourceDir(), `${id}.json`);
  },

  /** A document's record, or null when it was never opened. */
  readSource(id) {
    const data = readJsonStrict(this._sourceFile(id));
    if (!data) return null;
    return {
      id,
      name: String(data.name || 'Document'),
      material: noteMaterials.normalize(data.material),
      file: FILE_RE.test(String(data.file)) ? data.file : null,
      page: Number.isInteger(data.page) && data.page > 0 ? data.page : 1,
      pages: Number.isInteger(data.pages) && data.pages > 0 ? data.pages : null,
      highlights: sourceDocs.parseHighlights(data.highlights),
      openedAt: typeof data.openedAt === 'string' ? data.openedAt : null,
    };
  },

  _editSource(id, change) {
    return this._locked(() => {
      const before = this.readSource(id);
      if (!before) throw new Error('This document is no longer in your notes.');
      const next = change(before) || before;
      const { id: _id, ...data } = next;
      writeJsonAtomic(this._sourceFile(id), { version: VERSION, ...data });
      // Turning a page is no change worth telling others about.
      if (next.file !== before.file || JSON.stringify(next.highlights) !== JSON.stringify(before.highlights)) this._sourceChanged(id);
      return next;
    });
  },

  _sourceChanged(id) {
    this.changes.append([{ entity: 'document', kind: 'updated', id }]);
  },

  /** What tells two versions of a record apart: its content without when it was last opened or on which page. */
  _sourceRevision(source) {
    return source && sha1(JSON.stringify([source.name, source.file, source.highlights]));
  },

  readSourceWithRevision(id) {
    const source = this.readSource(id);
    return source && { ...source, revision: this._sourceRevision(source) };
  },

  /** [{ id, revision, highlights, openedAt }] of every document; a record is only read again when its file changed. */
  listSourceStamps() {
    this._sourceStamps ||= new Map();
    let names = [];
    try {
      names = fs.readdirSync(this._sourceDir()).filter((n) => n.endsWith('.json') && sourceDocs.SOURCE_ID_RE.test(n.slice(0, -5)));
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
    }
    const seen = new Map();
    for (const name of names) {
      const id = name.slice(0, -5);
      const st = fs.statSync(path.join(this._sourceDir(), name), { throwIfNoEntry: false });
      if (!st) continue;
      const stamp = `${st.mtimeMs}:${st.size}:${st.ino}`;
      const old = this._sourceStamps.get(id);
      if (old?.stamp === stamp) { seen.set(id, old); continue; }
      try {
        const source = this.readSource(id);
        seen.set(id, { stamp, entry: { id, revision: sha1(JSON.stringify(source)), highlights: source.highlights.length, openedAt: source.openedAt } });
      } catch {
        // damaged: left out, as in listSources()
      }
    }
    this._sourceStamps = seen;
    return [...seen.values()].map(({ entry }) => ({ ...entry }));
  },

  /** A document as another copy of PolyKit has it. The same material has the same id there. */
  writeSource(id, value, { expectedRevision }) {
    const material = noteMaterials.normalize(value.material);
    if (sourceIdOf(material) !== id) throw new Error('This document has another id.');
    return this._locked(() => {
      const before = this.readSource(id);
      const actualRevision = this._sourceRevision(before);
      if (expectedRevision !== actualRevision) throw new ConflictError('The document changed since it was read', { expectedRevision, actualRevision });
      const has = (name) => Boolean(name && this.sourceFilePath(name));
      const opened = Date.parse(value.openedAt);
      const data = {
        name: String(value.name || material.name).slice(0, 200),
        material,
        file: value.file === null ? null : has(value.file) ? value.file : before?.file || null,
        page: Number.isInteger(value.page) && value.page > 0 ? value.page : before?.page || 1,
        pages: Number.isInteger(value.pages) && value.pages > 0 ? value.pages : before?.pages || null,
        highlights: sourceDocs.parseHighlights(value.highlights),
        openedAt: Number.isNaN(opened) ? before?.openedAt || this._timestamp() : new Date(opened).toISOString(),
      };
      writeJsonAtomic(this._sourceFile(id), { version: VERSION, ...data });
      this._sourceChanged(id);
      return this._sourceRevision(this.readSource(id));
    });
  },

  readSourceFile(name) {
    const file = this.sourceFilePath(name);
    return file ? fs.readFileSync(file) : null;
  },

  /** Makes sure a linked material has a record; returns it. `patch` replaces parts of an existing one. */
  ensureSource(material, patch = {}) {
    const clean = noteMaterials.normalize(material);
    const id = sourceIdOf(clean);
    this._locked(() => {
      const before = this.readSource(id);
      const { id: _id, ...data } = before || { name: clean.name, material: clean, file: null, page: 1, pages: null, highlights: [] };
      writeJsonAtomic(this._sourceFile(id), { version: VERSION, ...data, ...patch, openedAt: this._timestamp() });
    });
    return this.readSource(id);
  },

  /** Every readable record, the last opened first. */
  listSources() {
    let names;
    try {
      names = fs.readdirSync(this._sourceDir());
    } catch (err) {
      if (err?.code === 'ENOENT') return [];
      throw err;
    }
    const out = [];
    for (const name of names) {
      const id = name.slice(0, -5);
      if (!name.endsWith('.json') || !sourceDocs.SOURCE_ID_RE.test(id)) continue;
      try {
        out.push(this.readSource(id));
      } catch {
        // A damaged record is left on disk for the person to recover; it is only missing from the list.
      }
    }
    return out.sort((a, b) => String(b.openedAt || '').localeCompare(String(a.openedAt || '')));
  },

  /** Drops the records and PDFs of documents that were only looked at. */
  pruneSources({ olderThanDays = KEEP_DAYS } = {}) {
    const all = this.listSources();
    if (!all.length) return { removed: 0 };
    const used = new Set();
    for (const { doc } of this._allDocs()) {
      if (!doc) continue;
      for (const { sourceId } of sourceDocs.citationsIn(doc.body)) used.add(sourceId);
      for (const entry of noteMaterials.parseList(doc.data.materials)) used.add(sourceIdOf(entry));
    }
    const before = this.now() - olderThanDays * 24 * 60 * 60 * 1000;
    return this._locked(() => {
      const stale = all.filter((s) => !s.highlights.length && !used.has(s.id) && !(Date.parse(s.openedAt) > before));
      for (const { id } of stale) fs.rmSync(this._sourceFile(id), { force: true });
      if (!stale.length) return { removed: 0 };
      const kept = new Set(this.listSources().map((s) => s.file).filter(Boolean));
      for (const { file } of stale) if (file && !kept.has(file)) fs.rmSync(path.join(this._sourceDir(), 'files', file), { force: true });
      return { removed: stale.length };
    });
  },

  /** Keeps a PDF beside the records; returns its name. */
  keepSourceFile(buffer) {
    if (!isPdf(buffer)) throw new Error('This file is not a PDF.');
    const name = `${sha1(buffer)}.pdf`;
    const target = path.join(this._sourceDir(), 'files', name);
    if (!fs.existsSync(target)) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const part = `${target}.part-${process.pid}`;
      fs.writeFileSync(part, buffer, { mode: 0o600 });
      renameWithRetry(part, target);
    }
    return name;
  },

  sourceFilePath(name) {
    if (!FILE_RE.test(String(name))) return null;
    const target = path.join(this._sourceDir(), 'files', name);
    return fs.existsSync(target) ? target : null;
  },

  setSourceFile(id, file) {
    return this._editSource(id, (source) => ({ ...source, file: FILE_RE.test(String(file)) ? file : null }));
  },

  /** Puts a changed PDF in the place of a document's kept one, which goes unless another document shares it. */
  replaceSourceFile(id, buffer) {
    const before = this.readSource(id)?.file;
    const source = this.setSourceFile(id, this.keepSourceFile(buffer));
    if (before && before !== source.file && !this.listSources().some((s) => s.file === before)) {
      fs.rmSync(path.join(this._sourceDir(), 'files', before), { force: true });
    }
    return source;
  },

  /** Where reading stopped. */
  setSourcePosition(id, { page, pages } = {}) {
    return this._editSource(id, (source) => ({
      ...source,
      page: Number.isInteger(page) && page > 0 ? page : source.page,
      pages: Number.isInteger(pages) && pages > 0 ? pages : source.pages,
    }));
  },

  /** Adds a highlight, or replaces the one with its id. */
  saveHighlight(id, value) {
    const highlight = sourceDocs.normalizeHighlight(value);
    return this._editSource(id, (source) => {
      const others = source.highlights.filter((h) => h.id !== highlight.id);
      if (others.length >= sourceDocs.MAX_HIGHLIGHTS) throw new Error(`A document holds at most ${sourceDocs.MAX_HIGHLIGHTS} highlights.`);
      return { ...source, highlights: sourceDocs.sortHighlights([...others, highlight]) };
    });
  },

  removeHighlight(id, highlightId) {
    return this._editSource(id, (source) => ({ ...source, highlights: source.highlights.filter((h) => h.id !== highlightId) }));
  },

  /** Adds a bundle's highlights to a document without touching the ones already there. */
  mergeHighlights(id, list) {
    return this._editSource(id, (source) => {
      const own = new Set(source.highlights.map((h) => h.id));
      const added = sourceDocs.parseHighlights(list).filter((h) => !own.has(h.id));
      return { ...source, highlights: sourceDocs.sortHighlights([...source.highlights, ...added]).slice(0, sourceDocs.MAX_HIGHLIGHTS) };
    });
  },

  /** The notes citing a document: [{ kind, id, title, highlights: [ids] }]. */
  sourceCitations(id) {
    if (!sourceDocs.SOURCE_ID_RE.test(String(id))) throw new Error('Unknown document');
    const out = [];
    for (const { kind, id: noteId, title, doc } of this._allDocs()) {
      if (!doc || !doc.body.includes(id)) continue;
      const cited = sourceDocs.citationsIn(doc.body).filter((c) => c.sourceId === id);
      if (cited.length) out.push({ kind, id: noteId, title, highlights: [...new Set(cited.map((c) => c.highlightId).filter(Boolean))] });
    }
    return out;
  },
};
