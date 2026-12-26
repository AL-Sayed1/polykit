'use strict';

// Earlier versions of pages and journal days: notes/.history/<note>/<saved>.<kept>[.<reason>].md, each the plain text the
// note had. `saved` is when that text was written and `kept` when something replaced it (both ms). Every write of a
// note goes through NotebookStore._saveBody, so edits by AI tools and addons are covered like typing.
// These are NotebookStore methods (mixed into its prototype).
const fs = require('fs');
const path = require('path');
const revisioned = require('../storage/revisionedFile');
const context = require('../content/context');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const EVERY = 10 * MINUTE; // while somebody is writing
const ALL_FOR = DAY; // then one an hour,
const HOURLY_FOR = 7 * DAY; // then one a day,
const KEEP_FOR = 90 * DAY; // then none
const MAX_VERSIONS = 250;
const NOTE_RE = /^(?:pg_[a-f0-9]{16}|\d{4}-\d{2}-\d{2})$/;
const FILE_RE = /^(\d{12,14})\.(\d{12,14})(?:\.(ai|addon|cut|restore|saved))?\.md$/;
const ANCHOR_RE = /[ \t]\^b-[0-9a-z]{6,12}[ \t]*$/gm;

const words = (text) => (text.replace(ANCHOR_RE, '').match(/[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu) || []).length;

/** Whether an edit takes away so much that the text before it is worth keeping at once. */
function isCut(before, after) {
  const lost = before.length - after.length;
  return lost >= 1000 || (lost >= 200 && lost >= before.length * 0.3);
}

/** The versions that have had their time. `list` is newest first. One the person saved does not make way for others. */
function expired(list, now) {
  const seen = new Set();
  return list.filter(({ saved, kept, reason }, i) => {
    const age = now - kept;
    if (age > KEEP_FOR || i >= MAX_VERSIONS) return true;
    if (age <= ALL_FOR || reason === 'saved') return false;
    const day = new Date(saved);
    const slot = `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}${age <= HOURLY_FOR ? ` ${day.getHours()}` : ''}`;
    if (seen.has(slot)) return true;
    seen.add(slot);
    return false;
  });
}

module.exports = {
  _historyDir(noteId) {
    if (!NOTE_RE.test(String(noteId))) throw new Error('Note not found');
    return path.join(this.root, '.history', noteId);
  },

  /** The kept versions of a note, newest first: [{ version, saved, kept, reason }]. */
  _versions(noteId) {
    let names;
    try {
      names = fs.readdirSync(this._historyDir(noteId));
    } catch (err) {
      if (err?.code === 'ENOENT') return [];
      throw err;
    }
    return names.flatMap((version) => {
      const [, saved, kept, reason = null] = FILE_RE.exec(version) || [];
      return saved ? [{ version, saved: Number(saved), kept: Number(kept), reason }] : [];
    }).sort((a, b) => b.kept - a.kept || b.saved - a.saved);
  },

  _versionText(noteId, version) {
    if (!FILE_RE.test(String(version))) throw new Error('This version is no longer here.');
    return fs.readFileSync(path.join(this._historyDir(noteId), version), 'utf8');
  },

  /** Keeps the text of `doc` (a parsed note file) unless the newest version already says the same. */
  _keepVersion(noteId, doc, reason = null) {
    let list = this._versions(noteId);
    if (!doc.body.trim()) return false;
    if (list.length && this._versionText(noteId, list[0].version) === doc.body) {
      // Saving a text that was kept on its own turns that version into a saved one.
      if (reason !== 'saved' || list[0].reason === 'saved') return false;
      fs.rmSync(path.join(this._historyDir(noteId), list[0].version), { force: true });
      list = list.slice(1);
    }
    const now = this.now();
    const saved = Math.round(Date.parse(doc.data.updated) || doc.mtimeMs);
    const dir = this._historyDir(noteId);
    const version = `${saved}.${now}${reason ? `.${reason}` : ''}.md`;
    fs.mkdirSync(dir, { recursive: true });
    revisioned.replaceText(path.join(dir, version), doc.body);
    for (const old of expired([{ version, saved, kept: now, reason }, ...list], now)) fs.rmSync(path.join(dir, old.version), { force: true });
    return true;
  },

  /** Before `body` replaces what a note says: keeps the old text when this edit starts something new. */
  _beforeEdit(noteId, doc, body) {
    const { origin } = context.current();
    const writer = origin === 'mcp' ? 'ai' : origin.startsWith('addon:') ? 'addon' : null;
    const [last] = this._versions(noteId);
    const now = this.now();
    const saved = Date.parse(doc.data.updated) || doc.mtimeMs;
    // A tool often writes several times in a row; the text before the first of them is the one that matters.
    if (writer) return !(last?.reason === writer && now - last.kept < MINUTE) && this._keepVersion(noteId, doc, writer);
    if (isCut(doc.body, body)) return this._keepVersion(noteId, doc, 'cut');
    const since = last?.kept || Date.parse(doc.data.created) || saved;
    return (now - saved >= EVERY || now - since >= EVERY) && this._keepVersion(noteId, doc);
  },

  /** A page (`id`) or journal day (`date`): { file, noteId }. */
  _historyNote({ id = null, date = null } = {}) {
    if (date) return { noteId: date, file: this._journalFile(date) };
    const { index } = this._loadIndex();
    return { noteId: id, file: this._pathOf(index, this._node(index, id)) };
  },

  /**
   * { current: { saved, words, change }, versions: [{ version, saved, reason, words, change }] }, newest first.
   * `change` is how many words that version has more (or fewer) than the one before it; null for the oldest.
   */
  noteHistory(target) {
    const { noteId, file } = this._historyNote(target);
    const doc = this._doc(file);
    // A version saved by hand is known by when that was, not by when its last word was written.
    const list = this._versions(noteId).map(({ version, saved, kept, reason }) => ({ version, saved: reason === 'saved' ? kept : saved, reason, words: words(this._versionText(noteId, version)) }));
    const current = { saved: doc ? Date.parse(doc.data.updated) || doc.mtimeMs : null, words: doc ? words(doc.body) : 0 };
    const all = [current, ...list];
    const versions = all.map((item, i) => ({ ...item, change: all[i + 1] ? item.words - all[i + 1].words : null }));
    return { current: versions[0], versions: versions.slice(1) };
  },

  readVersion({ version, ...target } = {}) {
    return { markdown: this._versionText(this._historyNote(target).noteId, version) };
  },

  /** Keeps the note as it is on disk now: before an earlier version takes its place, or because the person `saved` it. */
  keepVersion({ saved = false, ...target }) {
    return this._locked(() => {
      const { noteId, file } = this._historyNote(target);
      const doc = this._doc(file);
      return { kept: Boolean(doc) && this._keepVersion(noteId, doc, saved ? 'saved' : 'restore') };
    });
  },

  clearHistory(target) {
    return this._locked(() => {
      const { noteId } = this._historyNote(target);
      const removed = this._versions(noteId).length;
      this._dropHistory(noteId);
      return { removed };
    });
  },

  _dropHistory(noteId) {
    fs.rmSync(this._historyDir(noteId), { recursive: true, force: true });
  },
};

module.exports.expired = expired;
module.exports.isCut = isCut;
