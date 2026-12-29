// The content API in app scripts: api.notes, api.decks, api.cards, api.tasks, api.progress, api.reviews,
// api.attachments, api.documents, api.calendar, api.exams, api.stars, api.calendars, api.today, api.timetable and
// api.changes. Each call goes to the main process (src/main/addonContent.js), which checks and
// records it as this addon's. Loaded before core/addons.js.
(function (root) {
  'use strict';

  // Kept in step with RENDERER_METHODS in src/main/addonContent.js (tests/node/m115_addon_content.test.js).
  const METHODS = {
    notes: ['tree', 'journalDays', 'read', 'readJournal', 'create', 'createAs', 'write', 'writeJournal', 'update', 'place', 'materials', 'setMaterials', 'remove', 'restore'],
    decks: ['read', 'create', 'createAs', 'importCards', 'update', 'remove', 'restore'],
    cards: ['read', 'create', 'createAs', 'update', 'remove'],
    tasks: ['read', 'create', 'createAs', 'update', 'remove'],
    progress: ['read', 'write'],
    reviews: ['list', 'append'],
    attachments: ['read', 'add'],
    documents: ['list', 'read', 'write', 'readFile', 'hasFile', 'addFile'],
    calendar: ['events'],
    exams: ['read', 'write'],
    stars: ['list', 'set'],
    calendars: ['list', 'write', 'remove'],
    today: ['read', 'write', 'readNote', 'writeNote', 'removeNote', 'widgets', 'writeWidget', 'removeWidget'],
    timetable: ['read', 'write'],
    changes: ['cursor', 'since'],
  };
  const ENTITIES = {
    notes: ['page', 'notebook', 'journal'],
    decks: ['deck'],
    cards: ['card'],
    progress: ['progress', 'review'],
    tasks: ['task'],
    reviews: ['review', 'exam'],
    documents: ['document'],
    exams: ['exam'],
    stars: ['star'],
    calendars: ['calendar'],
    today: ['today'],
    timetable: ['timetable'],
  };

  function create(addonId, { polykit, cleanups }) {
    const call = async (group, method, args) => {
      const res = await polykit.addons.content(addonId, group, method, args);
      if (!res?.success) {
        const err = new Error(res?.message || `api.${group}.${method} failed`);
        if (res?.code) err.code = res.code;
        throw err;
      }
      return res.result;
    };
    const out = {};
    for (const [group, methods] of Object.entries(METHODS)) {
      out[group] = {};
      for (const method of methods) out[group][method] = (...args) => call(group, method, args);
    }
    for (const [group, entities] of Object.entries(ENTITIES)) {
      /** Runs fn with each change record of this kind, from any process. Returns a function that stops it. */
      out[group].onChange = (fn) => {
        if (typeof fn !== 'function') throw new Error('onChange needs a function');
        const off = polykit.addons.onChange((records) => {
          for (const record of records || []) {
            if (!entities.includes(record.entity)) continue;
            try { fn({ ...record }); } catch (err) { console.warn(`[addons] ${addonId}: onChange failed`, err); }
          }
        });
        cleanups.push(off);
        return off;
      };
    }
    return out;
  }

  root.PolyKitAddonContent = { create, METHODS, ENTITIES };
})(typeof window !== 'undefined' ? window : globalThis);
