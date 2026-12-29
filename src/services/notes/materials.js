'use strict';

// Linked course materials, kept in the note file's frontmatter so they travel with the note.
// These are NotebookStore methods (mixed into its prototype). A target is { pageId } or { date }.
const noteMaterials = require('../../shared/noteMaterials');

module.exports = {
  /** The file behind a target and the frontmatter a new file would get. */
  _materialFile({ pageId, date } = {}) {
    if (date) return { file: this._journalFile(date), meta: { title: date, journal: date } };
    const { index } = this._loadIndex();
    const node = this._node(index, pageId, { live: false });
    if (node.kind !== 'page') throw new Error('Not a page');
    return { file: this._pathOf(index, node), meta: this._pageMeta(index, node) };
  },

  materials(target) {
    return noteMaterials.parseList(this._doc(this._materialFile(target).file)?.data.materials);
  },

  /** Rewrites one note's list. The body, and so the editor's revision, does not change. */
  _editMaterials(target, change) {
    return this._locked(() => {
      const { file, meta } = this._materialFile(target);
      const doc = this._doc(file);
      const list = change(noteMaterials.parseList(doc?.data.materials));
      if (list.length > noteMaterials.MAX_MATERIALS) throw new Error(`A note holds at most ${noteMaterials.MAX_MATERIALS} materials`);
      this._writeFile(file, { ...(doc ? {} : meta), materials: list }, doc?.body || '', doc?.entries);
      this.changes.append([{ entity: target.date ? 'journal' : 'page', kind: 'updated', type: 'materials', id: target.date || target.pageId }]);
      return list;
    });
  },

  addMaterials(target, entries) {
    const added = [].concat(entries).map(noteMaterials.normalize);
    return this._editMaterials(target, (list) => {
      const seen = new Set(list.map(noteMaterials.keyOf));
      for (const entry of added) {
        if (!seen.has(noteMaterials.keyOf(entry))) list.push(entry);
        seen.add(noteMaterials.keyOf(entry));
      }
      return list;
    });
  },

  /** The whole list as another copy of PolyKit has it. */
  setMaterials(target, entries) {
    const list = entries.map(noteMaterials.normalize);
    return this._editMaterials(target, () => noteMaterials.parseList(list));
  },

  removeMaterial(target, key) {
    return this._editMaterials(target, (list) => list.filter((entry) => noteMaterials.keyOf(entry) !== key));
  },
};
