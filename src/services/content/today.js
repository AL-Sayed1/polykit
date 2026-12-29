'use strict';

// The content API's `today` and `timetable`: how the Today page is arranged, what its sticky notes say, the AI widgets
// on it, and the class timetable the person typed. Part of createContentApi (api.js), with the same rules: PolyKit's
// own stores do the writing, and a stale `expectedRevision` is refused.
const crypto = require('crypto');
const { FIELDS } = require('../../shared/widgetPackage');
const { normalizeClassSchedule } = require('../../shared/classSchedule');
const { ConflictError } = require('../storage/revisionedFile');
const { DashboardLayoutStore } = require('../dashboardLayoutStore');
const { DashboardNoteStore } = require('../dashboardNoteStore');
const { DashboardWidgetStore } = require('../dashboardWidgetStore');

/** The Today stores of one data folder, for a process that has none of its own. */
function todayStores(dataDir) {
  let stores = null;
  return () => (stores = stores || {
    layout: new DashboardLayoutStore({ dataDir }),
    notes: new DashboardNoteStore({ dataDir }),
    widgets: new DashboardWidgetStore({ dataDir }),
  });
}

const needRevision = (options, what) => {
  if (options?.expectedRevision === undefined) throw new Error(`expectedRevision is required (read ${what} first; null when there is none yet)`);
  return options.expectedRevision;
};

// `cachedAt` is when it was saved, not what it says.
const timetableRevision = (schedule) => {
  if (!schedule) return null;
  const { cachedAt: _savedAt, ...rest } = schedule;
  return crypto.createHash('sha1').update(JSON.stringify(rest)).digest('hex');
};

function createTodayApi({ stores, prepare, read, write }) {
  const today = {
    /** { layout, revision, isDefault }: the cards on Today and where they are. */
    read() {
      read();
      const { layout, ...rest } = stores.today().layout.get();
      const { version, breakpoints, customWidgets } = layout;
      return structuredClone({ layout: { version, breakpoints, customWidgets }, ...rest });
    },
    async write(layout, options) {
      await prepare('write');
      const expectedRevision = needRevision(options, 'the layout');
      return write(() => {
        const store = stores.today().layout;
        // What a layout says about itself is this computer's own (shared/bentoGrid.js): cards put away here stay so.
        const { exact, before, away } = store.get().layout;
        const still = (away || []).filter((id) => layout?.breakpoints?.lg?.some?.((it) => it?.i === id));
        const { base: _base, ...given } = layout || {};
        return { revision: store.save({ ...given, exact, before, away: away ? still : undefined }, { expectedRevision }).revision };
      });
    },
    /** A sticky note by the `i` of its card: { text, revision }. An empty one has revision null. */
    readNote(id) {
      read();
      return stores.today().notes.read(String(id));
    },
    async writeNote(id, text, options) {
      await prepare('write');
      const expectedRevision = needRevision(options, 'the sticky note');
      return write(() => ({ revision: stores.today().notes.write(String(id), text, { expectedRevision }).revision }));
    },
    async removeNote(id) {
      await prepare('remove');
      return write(() => ({ removed: stores.today().notes.remove(String(id)) ? 1 : 0 }));
    },
    /** AI widgets as packages: [{ id, revision, package }]. What the person approved on this computer is not part of one. */
    widgets() {
      read();
      const store = stores.today().widgets;
      return store.list().map(({ id }) => store.get(id)).filter(Boolean).map((record) => ({
        id: record.id,
        revision: record.revision,
        package: Object.fromEntries(FIELDS.filter((field) => record[field] !== undefined).map((field) => [field, structuredClone(record[field])])),
      }));
    },
    /** Adds or replaces an AI widget. It runs only once the person has looked at it and approved it on this computer. */
    async writeWidget(id, pkg, options) {
      await prepare('write');
      const expectedRevision = needRevision(options, 'the widgets');
      return write(() => {
        const saved = stores.today().widgets.upsert(pkg, { id: String(id), source: 'shared', expectedRevision });
        return { id: saved.id, revision: saved.revision, approved: saved.approved };
      });
    },
    async removeWidget(id) {
      await prepare('remove');
      return write(() => ({ removed: stores.today().widgets.remove(String(id)) ? 1 : 0 }));
    },
  };

  const timetable = {
    /** { schedule, revision, shown }: `shown` is false while an addon's timetable is on show in its place. */
    read() {
      read();
      const { schedule, shown } = stores.timetable().readTyped();
      return { schedule: schedule ? structuredClone(schedule) : null, revision: timetableRevision(schedule), shown };
    },
    /** Replaces the typed timetable (null clears it). An addon's timetable on show stays where it is. */
    async write(schedule, options) {
      await prepare('write');
      const expectedRevision = needRevision(options, 'the timetable');
      return write(() => {
        const store = stores.timetable();
        const actualRevision = timetableRevision(store.readTyped().schedule);
        if (expectedRevision !== actualRevision) throw new ConflictError('The timetable changed since it was read', { expectedRevision, actualRevision });
        const clean = schedule === null ? null : normalizeClassSchedule(schedule);
        const next = clean?.courses.length ? clean : null;
        if (!store.writeTyped(next)) throw new Error('Could not save the timetable');
        return { revision: timetableRevision(store.readTyped().schedule) };
      });
    },
  };

  return { today, timetable };
}

module.exports = { createTodayApi, todayStores };
