'use strict';

// Sending blocks from one note to the bottom of a page, and finding a page by its name.
// These are NotebookStore methods (mixed into its prototype). The page is written before the source
// changes: an interruption can leave a copy, never a loss.
const noteRefs = require('../../shared/noteRefs');
const noteSections = require('../../shared/noteSections');
const blocks = require('../../shared/notebookBlocks');
const files = require('./files');

const QUESTION_RE = /<!--[ \t]*pk:q[ \t]+id=(b-[0-9a-z]{6,12})[ \t]*-->/g;
const TIME_RE = /^((?:(?:[-*+]|\d{1,9}[.)]) )?(?:\[[ xX]\] )?)\d{2}:\d{2}(?: |$)/gm;
const ITEM_RE = /^((?:[-*+]|\d{1,9}[.)]) )(?:\[[ xX]\] )?(\d{2}:\d{2} )?/;
const LISTED_RE = /^(?:(?:[-*+]|\d{1,9}[.)])[ \t]|[ \t]+\S)/;
const CHANGED = 'This note changed; reload it and try again';

/** A quick note's capture time stays in the journal. */
const untimed = (text) => text.replace(TIME_RE, '$1');

/** `addition` at the bottom of `body`: lists join up, everything else gets a blank line. */
function appendBlock(body, addition) {
  let base = String(body || '').replace(/\n+$/, '');
  const fence = files.openFence(base);
  if (fence) base = `${base}\n${fence}`;
  if (!base) return addition;
  const joined = LISTED_RE.test(base.split('\n').pop()) && /^(?:[-*+]|\d{1,9}[.)])[ \t]/.test(addition);
  return `${base}${joined ? '\n' : '\n\n'}${addition}`;
}

/** Replaces lines `start`–`end` (1-based) without leaving two blank lines behind. */
function splice(lines, start, end, replacement) {
  const out = [...lines];
  out.splice(start - 1, end - start + 1, ...replacement);
  const at = start - 1;
  if (!replacement.length && !out[at]?.trim() && at < out.length && (at === 0 || !out[at - 1].trim())) out.splice(at, 1);
  return out.join('\n').replace(/\n+$/, '');
}

module.exports = {
  /** The live page a `[[name]]` points at, by title and then by an old title (alias), or null. */
  findPage(name) {
    const wanted = noteRefs.fold(name);
    if (!wanted) return null;
    const { index } = this._loadIndex();
    const pages = Object.values(index.nodes).filter((n) => n.kind === 'page' && !n.deletedAt);
    const hit = pages.find((n) => noteRefs.fold(n.title) === wanted)
      || pages.find((n) => [].concat(this._doc(this._pathOf(index, n))?.data.aliases || []).some((a) => noteRefs.fold(a) === wanted));
    return hit ? { id: hit.id, title: hit.title, parentId: hit.parentId } : null;
  },

  /** The file, body and page of both ends of a transfer. */
  _transferEnds(index, from, toPageId) {
    const target = this._node(index, toPageId);
    if (target.kind !== 'page') throw new Error('Blocks can only be sent to a page');
    if (from.kind === 'page' && from.id === toPageId) throw new Error('That block is already on this page');
    const sourceFile = from.kind === 'journal' ? this._journalFile(from.id) : this._pathOf(index, this._node(index, from.id, { live: false }));
    const sourceDoc = this._doc(sourceFile);
    const targetFile = this._pathOf(index, target);
    return {
      target,
      targetFile,
      targetBody: this._doc(targetFile)?.body || '',
      sourceFile,
      sourceMeta: from.kind === 'journal' ? { title: from.id, journal: from.id } : this._pageMeta(index, index.nodes[from.id]),
      lines: (sourceDoc?.body || '').split('\n'),
    };
  },

  /**
   * Sends lines `start`–`end` of a page or journal day to the bottom of a page. `expected` is what
   * the caller saw there: a note that changed since is left alone. A move leaves `Moved to [[Page]]` behind
   * unless `breadcrumb` is false. A copied embedded question gets a new id, listed in `questions`.
   */
  transferBlocks({ from, start, end, expected, toPageId, mode = 'move', breadcrumb = true } = {}) {
    return this._transaction((index) => {
      const ends = this._transferEnds(index, from, toPageId);
      const picked = ends.lines.slice(start - 1, end);
      if (start < 1 || end > ends.lines.length || picked.join('\n').trim() !== String(expected).trim()) throw new Error(CHANGED);
      let moved = untimed(picked.join('\n').replace(/\n+$/, ''));
      if (!moved.trim()) throw new Error('Nothing to send');
      const questions = [];
      if (mode === 'copy') {
        moved = moved.replace(QUESTION_RE, (line, id) => {
          const next = blocks.makeId();
          questions.push({ from: id, to: next });
          return blocks.embedLine(next);
        });
      }
      this._saveBody(ends.targetFile, appendBlock(ends.targetBody, moved), undefined, this._pageMeta(index, ends.target));
      if (mode === 'move') {
        const item = ITEM_RE.exec(picked[0]);
        const link = `${item ? `${item[1]}${item[2] || ''}` : ''}Moved to [[${ends.target.title}]]`;
        this._saveBody(ends.sourceFile, splice(ends.lines, start, end, breadcrumb ? [link] : []), undefined, ends.sourceMeta);
      }
      return { page: { id: ends.target.id, title: ends.target.title }, questions };
    });
  },

  /** Moves what a journal day wrote under `[[Page]]` (the section starting at `line`) into that page. */
  promoteSection({ date, line, pageId } = {}) {
    return this._transaction((index) => {
      const ends = this._transferEnds(index, { kind: 'journal', id: date }, pageId);
      const aliases = [].concat(this._doc(ends.targetFile)?.data.aliases || []);
      const names = new Set([ends.target.title, ...aliases].map(noteRefs.fold));
      const section = noteSections.sections(ends.lines.join('\n')).find((s) => s.line === line && names.has(noteRefs.fold(s.target)));
      if (!section) throw new Error(CHANGED);
      if (!section.blocks.length) throw new Error('Nothing is written under that link');
      const content = section.blocks.map((b) => untimed(b.markdown))
        .reduce((all, next) => (all ? appendBlock(all, next) : next), '');
      this._saveBody(ends.targetFile, appendBlock(ends.targetBody, content), undefined, this._pageMeta(index, ends.target));
      const lines = [...ends.lines];
      // The link stays as a plain note, so later captures do not gather under it.
      if (!section.heading) lines[line - 1] = lines[line - 1].replace(/(?<!Moved to )(\\?\[\\?\[)/, 'Moved to $1');
      const rest = splice(lines, section.blocks[0].start, section.blocks[section.blocks.length - 1].end, []);
      this._saveBody(ends.sourceFile, rest, undefined, ends.sourceMeta);
      return { page: { id: ends.target.id, title: ends.target.title } };
    });
  },
};
