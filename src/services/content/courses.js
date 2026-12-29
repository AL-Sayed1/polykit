'use strict';

// The content API's `exams`, `stars` and `calendars`: results of practice exams, pinned assignments, and the calendars
// a person imported or subscribed to. Part of createContentApi (api.js), with the same rules.
const need = (condition, message) => {
  if (!condition) throw new Error(message);
};

function createCoursesApi({ stores, prepare, read, write }) {
  const exams = {
    /** The latest attempts at a deck's practice exam, newest first: PolyKit keeps three. */
    read(deckId) {
      read();
      const deck = stores.study().getDeck(String(deckId));
      need(deck, `Study deck not found: ${deckId}`);
      return structuredClone(deck.examHistory.map(({ deckId: _deck, deckTitle: _title, ...attempt }) => attempt));
    },
    /** Replaces them. The newest three stay. */
    async write(deckId, attempts) {
      await prepare('write');
      need(Array.isArray(attempts), 'attempts must be a list');
      return write(() => ({ kept: stores.study().writeExamHistory(String(deckId), attempts) }));
    },
  };

  const stars = {
    /** Pinned assignments, newest first: "<platform>:<id>", with "@<account>" when it is known whose it is. */
    list() {
      read();
      return stores.tasks().getPinnedIds().map(String);
    },
    /** Pins or unpins one, by the same text. */
    async set(pin, on) {
      await prepare('write');
      return write(() => ({ pinned: stores.tasks().setPin(String(pin), on !== false) }));
    },
  };

  const calendars = {
    /** [{ id, kind: 'file', name, color, enabled, events } | { id, kind: 'feed', name, color, enabled, url }] */
    list() {
      read();
      return stores.tasks().listCalendars();
    },
    /** Adds or replaces one, under the id it is given. */
    async write(calendar) {
      await prepare('write');
      return write(() => stores.tasks().writeCalendar(calendar));
    },
    async remove(id) {
      await prepare('remove');
      return write(() => ({ removed: stores.tasks().removeCalendar(String(id)) ? 1 : 0 }));
    },
  };

  return { exams, stars, calendars };
}

module.exports = { createCoursesApi };
