'use strict';

// Sticky-note contents: one Markdown file per widget instance under <userData>/dashboard/notes/.
const path = require('path');
const revisioned = require('./storage/revisionedFile');
const { createChangeJournal } = require('./content/journal');

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const MAX_BYTES = 20 * 1024;

class DashboardNoteStore {
  constructor({ dataDir } = {}) {
    if (!dataDir) throw new Error('DashboardNoteStore: dataDir required');
    this.dir = path.join(dataDir, 'dashboard', 'notes');
    this.changes = createChangeJournal({ dataDir });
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
    const file = this._file(instanceId);
    const before = revisioned.revisionOf(file);
    const saved = revisioned.writeText(file, text, { expectedRevision });
    if (saved.revision !== before) this.changes.append([{ entity: 'today', kind: before === null ? 'created' : 'updated', id: instanceId, type: 'note', revision: saved.revision }]);
    return saved;
  }

  remove(instanceId) {
    const removed = revisioned.remove(this._file(instanceId));
    if (removed) this.changes.append([{ entity: 'today', kind: 'deleted', id: instanceId, type: 'note' }]);
    return removed;
  }
}

module.exports = { DashboardNoteStore, MAX_BYTES };
