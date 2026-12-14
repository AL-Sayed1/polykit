'use strict';

// Sticky-note contents: one Markdown file per widget instance under <userData>/dashboard/notes/.
const path = require('path');
const revisioned = require('./storage/revisionedFile');

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const MAX_BYTES = 20 * 1024;

class DashboardNoteStore {
  constructor({ dataDir } = {}) {
    if (!dataDir) throw new Error('DashboardNoteStore: dataDir required');
    this.dir = path.join(dataDir, 'dashboard', 'notes');
  }

  _file(instanceId) {
    if (!ID_RE.test(String(instanceId))) throw new Error('Invalid note id');
    return path.join(this.dir, `${instanceId}.md`);
  }

  read(instanceId) {
    return revisioned.readText(this._file(instanceId));
  }

  write(instanceId, text, { expectedRevision } = {}) {
    if (typeof text !== 'string') throw new Error('Note text must be a string');
    if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) throw new Error(`Note is too long (${MAX_BYTES / 1024} KB limit)`);
    return revisioned.writeText(this._file(instanceId), text, { expectedRevision });
  }

  remove(instanceId) {
    return revisioned.remove(this._file(instanceId));
  }
}

module.exports = { DashboardNoteStore, MAX_BYTES };
