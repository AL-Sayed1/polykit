// The content API in app scripts: api.notes, api.decks, api.cards, api.tasks, api.reviews, api.attachments,
// api.calendar and api.changes. Each call goes to the main process (src/main/addonContent.js), which checks and
// records it as this addon's. Loaded before core/addons.js.
(function (root) {
  'use strict';

  // Kept in step with RENDERER_METHODS in src/main/addonContent.js (tests/node/m115_addon_content.test.js).
  const METHODS = {
    notes: ['tree', 'read', 'readJournal', 'create', 'write', 'writeJournal', 'update', 'remove'],
    decks: ['read', 'create', 'importCards', 'update', 'remove'],
    cards: ['read', 'create', 'update', 'remove'],
    tasks: ['read', 'create', 'update', 'remove'],
    reviews: ['list', 'append'],
    attachments: ['read', 'add'],
    calendar: ['events'],
    changes: ['cursor', 'since'],
  };
  const ENTITIES = {
    notes: ['page', 'notebook', 'journal'],
    decks: ['deck'],
    cards: ['card'],
    tasks: ['task'],
    reviews: ['review', 'exam'],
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
