'use strict';

// The content API's `documents`: what the document reader keeps about each document (highlights, the page it is open
// at) and the PDF it reads. Part of createContentApi (api.js), with the same rules.
const need = (condition, message) => {
  if (!condition) throw new Error(message);
};

function createDocumentsApi({ stores, prepare, read, write }) {
  const store = () => stores.notebook();
  return {
    /** Every document that was opened: [{ id, revision, highlights: how many, openedAt }]. */
    list() {
      read();
      return store().listSourceStamps();
    },
    /** { id, name, material, file, page, pages, openedAt, highlights, revision }, or null. `file` names the PDF kept here. */
    read(id) {
      read();
      return store().readSourceWithRevision(String(id));
    },
    /** Adds or replaces one. `highlights` is the whole list. `file` names a PDF that is kept here already (addFile). */
    async write(id, value, { expectedRevision } = {}) {
      await prepare('write');
      need(value && typeof value === 'object', 'value must be an object');
      need(expectedRevision !== undefined, 'expectedRevision is required (read the document first; null when there is none yet)');
      return write(() => ({ revision: store().writeSource(String(id), value, { expectedRevision }) }));
    },
    /** The bytes of a kept PDF, or null. */
    readFile(name) {
      read();
      return store().readSourceFile(String(name));
    },
    hasFile(name) {
      read();
      return Boolean(store().sourceFilePath(String(name)));
    },
    /** Keeps a PDF beside the documents, named by what it holds. It stays as long as a document names it. */
    async addFile(bytes) {
      await prepare('write');
      const buffer = Buffer.from(bytes || []);
      need(buffer.length && buffer.length <= 200 * 1024 * 1024, 'bytes of a PDF of at most 200 MB are required');
      return write(() => ({ name: store().keepSourceFile(buffer) }));
    },
  };
}

module.exports = { createDocumentsApi };
