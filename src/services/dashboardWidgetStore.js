'use strict';

// AI-built dashboard widgets: one revision-checked file per widget under <userData>/dashboard/widgets/.
// Written by both the desktop app and the stdio MCP process. Approval is only ever granted by the app.
const fs = require('fs');
const path = require('path');
const revisioned = require('./storage/revisionedFile');
const { runMigrations } = require('./storage/migrations');
const widgetPackage = require('../shared/widgetPackage');
const { createChangeJournal } = require('./content/journal');

const VERSION = 1;
const MAX_WIDGETS = 50;

class WidgetValidationError extends Error {
  constructor(message, errors = []) {
    super(message);
    this.name = 'WidgetValidationError';
    this.errors = errors;
  }
}

function slugify(title) {
  const slug = String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return slug || 'widget';
}

class DashboardWidgetStore {
  constructor({ dataDir } = {}) {
    if (!dataDir) throw new Error('DashboardWidgetStore: dataDir required');
    this.dir = path.join(dataDir, 'dashboard', 'widgets');
    this.changes = createChangeJournal({ dataDir });
  }

  _file(id) {
    if (!widgetPackage.ID_RE.test(String(id))) throw new WidgetValidationError(`Invalid widget id "${String(id).slice(0, 60)}"`);
    return path.join(this.dir, `${id}.json`);
  }

  _ids() {
    try {
      return fs.readdirSync(this.dir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.slice(0, -5))
        .filter((id) => widgetPackage.ID_RE.test(id))
        .sort();
    } catch (err) {
      if (err && err.code === 'ENOENT') return [];
      throw err;
    }
  }

  /** null when missing. */
  get(id) {
    const { data, revision } = revisioned.read(this._file(id));
    if (revision === null) return null;
    const record = runMigrations({ name: `widgets/${id}.json`, data, currentVersion: VERSION, steps: { 0: (d) => d } }).data;
    const state = widgetPackage.approvalState(record);
    return { ...record, id, revision, ...state };
  }

  /** Summaries without code. Unreadable files are skipped (a backup copy is kept). */
  list() {
    const out = [];
    for (const id of this._ids()) {
      try {
        const rec = this.get(id);
        if (!rec) continue;
        const { html, ...summary } = rec;
        out.push({ ...summary, htmlBytes: Buffer.byteLength(String(html || ''), 'utf8') });
      } catch {
        // corrupt entry: leave it for the user, do not hide the others
      }
    }
    return out;
  }

  /** Creates or replaces a widget. New or newly requested access always needs approval again. */
  upsert(pkg, { id, source = 'mcp', expectedRevision } = {}) {
    const checked = widgetPackage.validatePackage(pkg);
    if (!checked.ok) {
      throw new WidgetValidationError(
        `Invalid widget package: ${checked.errors.map((e) => `${e.path}: ${e.problem}`).join('; ')}`,
        checked.errors
      );
    }
    const ids = this._ids();
    let widgetId = id;
    if (!widgetId) {
      const base = slugify(checked.value.title);
      widgetId = base;
      for (let n = 2; ids.includes(widgetId); n += 1) widgetId = `${base}-${n}`;
    }
    const file = this._file(widgetId);
    const existing = this.get(widgetId);
    if (!existing && ids.length >= MAX_WIDGETS) throw new WidgetValidationError(`Widget limit reached (${MAX_WIDGETS}); remove one first`);

    const now = new Date().toISOString();
    const keptScopes = (existing?.approvedScopes || []).filter((s) => checked.value.scopes.includes(s));
    const keptActions = (existing?.approvedActions || []).filter((a) => checked.value.actions.includes(a));
    const keptDomains = (existing?.approvedDomains || []).filter((d) => checked.value.allowedDomains.includes(d));
    // Personal data plus network: the user agreed to this exact code, so new code is asked about again.
    const sharing = checked.value.shareDataWithDomains;
    const sameCode = existing?.html === checked.value.html;
    const record = {
      ...checked.value,
      version: VERSION,
      source,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      approvedAt: existing?.approvedAt || null,
      approvedScopes: keptScopes,
      approvedActions: keptActions,
      approvedDomains: keptDomains,
      approvedDataSharing: sharing && sameCode && existing?.approvedDataSharing === true,
      confirmedActions: (existing?.confirmedActions || []).filter((a) => keptActions.includes(a)),
    };
    // An update that asks for more resets approval completely.
    if (!widgetPackage.approvalState(record).approved) record.approvedAt = null;
    revisioned.write(file, record, { expectedRevision: expectedRevision === undefined ? existing?.revision ?? null : expectedRevision });
    const saved = this.get(widgetId);
    this.changes.append([{ entity: 'today', kind: existing ? 'updated' : 'created', id: widgetId, type: 'widget', revision: saved.revision }]);
    return saved;
  }

  _patch(id, expectedRevision, mutate) {
    const current = this.get(id);
    if (!current) throw new WidgetValidationError(`Widget "${id}" not found`);
    const { revision, approved, newScopes, newActions, newDomains, id: ignoredId, ...record } = current;
    mutate(record);
    revisioned.write(this._file(id), record, { expectedRevision: expectedRevision || revision });
    return this.get(id);
  }

  /**
   * The user approved what is currently requested. `expectedRevision` = the version they looked at;
   * `shareData` = they ticked that personal data may be sent to the widget's domains.
   */
  approve(id, { expectedRevision, shareData = false } = {}) {
    return this._patch(id, expectedRevision, (rec) => {
      const sharing = widgetPackage.sharedScopes(rec).length > 0;
      if (sharing && shareData !== true) throw new WidgetValidationError('Confirm that this widget may send your data to its domains');
      rec.approvedAt = new Date().toISOString();
      rec.approvedScopes = [...rec.scopes];
      rec.approvedActions = [...rec.actions];
      rec.approvedDomains = [...(rec.allowedDomains || [])];
      rec.approvedDataSharing = sharing;
    });
  }

  confirmAction(id, action) {
    return this._patch(id, undefined, (rec) => {
      if (!rec.approvedActions.includes(action)) throw new WidgetValidationError(`Action "${action}" is not approved`);
      rec.confirmedActions = [...new Set([...(rec.confirmedActions || []), action])];
    });
  }

  remove(id) {
    const removed = revisioned.remove(this._file(id));
    if (removed) this.changes.append([{ entity: 'today', kind: 'deleted', id, type: 'widget' }]);
    return removed;
  }
}

module.exports = { DashboardWidgetStore, WidgetValidationError, MAX_WIDGETS };
