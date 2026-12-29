'use strict';

// The content API addons use for notes, decks, cards, tasks, review history, attachments and imported calendars.
// The desktop app gives it to main modules and, over one IPC channel, to app scripts; the MCP server gives it to
// addon MCP modules. Writes go through PolyKit's own stores (never files), are recorded in the change journal with
// origin "addon:<id>", run beforeSave checks, and refuse a stale `expectedRevision` with REVISION_CONFLICT.
const fs = require('fs');
const path = require('path');
const context = require('./context');
const { setExt } = require('./ext');
const { checkedPatch } = require('./gateway');
const { cachedFeedEvents } = require('../outlookCalendar');
const { ConflictError } = require('../storage/revisionedFile');
const { ContentAddressedMedia, IMAGE_EXTS } = require('../contentAddressedMedia');
const { givenId, idTaken, keptDate, CARD_ID_RE } = require('./keep');
const { createTodayApi } = require('./today');
const { createCoursesApi } = require('./courses');
const { createDocumentsApi } = require('./documents');
const { createKipApi } = require('./kip');
const { cardProgress } = require('../../shared/cardProgress');

const MAX_REVIEW_APPEND = 500;
const MAX_PROGRESS = 5000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const need = (condition, message) => {
  if (!condition) throw new Error(message);
};
const text = (value, label) => {
  need(typeof value === 'string' && value.trim(), `${label} is required`);
  return value.trim();
};
const object = (value, label) => {
  need(value && typeof value === 'object' && !Array.isArray(value), `${label} must be an object`);
  return value;
};

/** Numeric revisions of decks, cards and tasks. */
function checkRevision(item, expectedRevision, label) {
  need(expectedRevision !== undefined, `${label}: expectedRevision is required (read the item first)`);
  const actual = item.rev || 0;
  if (Number(expectedRevision) !== actual) {
    throw new ConflictError(`${label} changed since it was read`, { expectedRevision, actualRevision: actual });
  }
}

/** A card without scheduling data, with its revision. */
function publicCard(card) {
  const { fsrs: _fsrs, stats: _stats, ...rest } = card;
  return structuredClone({ ...rest, rev: card.rev || 0, ext: card.ext || {} });
}
function publicDeck(deck) {
  const { cards, archivedCards: _archived, examHistory: _history, ...rest } = deck;
  return structuredClone({ ...rest, rev: deck.rev || 0, ext: deck.ext || {}, cards: (cards || []).map(publicCard) });
}
const publicTask = (task) => structuredClone({ ...task, rev: task.rev || 0, ext: task.ext || {} });

/**
 * stores: { study(), tasks(), notebook(), cardSync(), today(), timetable() }, and in the desktop app companion().
 * guard(op): throws when 'read', 'write' or 'remove' is not allowed here (MCP tool annotations).
 * snapshot: { beforeWrite(addonId) } keeps a copy of the content before an addon changes it.
 * gateway: beforeSave checks (desktop app only).
 */
function createContentApi({ addonId, stores, gateway = null, journal, guard = () => {}, snapshot = null }) {
  const origin = `addon:${addonId}`;
  // Before the first change of the day a copy of the content is kept (content/snapshot.js).
  const prepare = async (op) => {
    guard(op);
    await snapshot?.beforeWrite(addonId);
  };
  const study = () => stores.study();
  const tasks = () => stores.tasks();
  const notebook = () => stores.notebook();
  const cardSync = () => stores.cardSync();
  const read = () => guard('read');
  // The stores are synchronous, so the origin covers exactly the write.
  const write = (fn) => context.run({ origin, checked: false }, fn);
  /** A write whose item went through the beforeSave checks just before. */
  const writeChecked = (fn) => context.run({ origin, checked: Boolean(gateway) }, fn);
  /** This addon's ext for a new item. A value that does not fit throws before anything is written. */
  const ownExt = (value) => (value === undefined ? undefined : setExt(undefined, addonId, value));
  const check = async (kind, item) => {
    if (!gateway) return item;
    return (await gateway.run(kind, item, { origin })).item;
  };

  /* ------------------------------------------------------------ notes */

  const targetOf = (id) => (DATE_RE.test(String(id)) ? { date: String(id) } : { pageId: String(id) });

  async function createNote(spec, keep = {}) {
    await prepare('write');
    object(spec, 'spec');
    const kind = spec.kind === 'notebook' ? 'notebook' : 'page';
    const draft = await check('page', { title: text(spec.title, 'title'), markdown: String(spec.markdown || '') });
    return writeChecked(() => {
      const node = notebook().createNode({ kind, parentId: spec.parentId || null, title: draft.title, courseCode: spec.courseCode || null, markdown: kind === 'page' ? draft.markdown : '', keep });
      if (kind === 'page' && draft.markdown) cardSync().sync(node.id);
      return structuredClone(node);
    });
  }

  const notes = {
    tree() {
      read();
      return notebook().getTree().nodes.map((n) => ({
        id: n.id, kind: n.kind, parentId: n.parentId || null, title: n.title, courseCode: n.courseCode || null, updatedAt: n.updatedAt, order: n.order, deckId: n.deckId || null,
      }));
    },
    /** The dates of the journal days that exist, newest first. */
    journalDays() {
      read();
      return [...notebook().listJournals()].sort().reverse();
    },
    read(id) {
      read();
      return notebook().readPage({ id: String(id) });
    },
    readJournal(date) {
      read();
      return notebook().readJournal({ date: date || undefined });
    },
    /** The documents linked to a note or a journal day (YYYY-MM-DD), as its Materials show them. */
    materials(id) {
      read();
      return structuredClone(notebook().materials(targetOf(id)));
    },
    /** Replaces that list. Neither the text nor its revision changes. */
    async setMaterials(id, list) {
      await prepare('write');
      need(Array.isArray(list), 'the materials must be a list');
      return write(() => structuredClone(notebook().setMaterials(targetOf(id), list)));
    },
    create: (spec) => createNote(spec),
    /** One from another copy of PolyKit, with the id, place and date of creation it has there. */
    async createAs(id, spec) {
      return createNote(spec, { id: givenId(id, 'note'), order: spec?.order, createdAt: keptDate(spec?.createdAt) });
    },
    async write(id, { markdown, expectedRevision } = {}) {
      await prepare('write');
      need(typeof markdown === 'string', 'markdown is required');
      need(expectedRevision !== undefined, 'expectedRevision is required (read the note first)');
      const pageId = String(id);
      need(!DATE_RE.test(pageId), 'Use writeJournal for a journal day');
      const draft = await check('page', { id: pageId, markdown });
      return writeChecked(() => {
        const res = cardSync().save({ pageId, markdown: draft.markdown, expectedRevision });
        return { revision: res.revision, saved: res.saved, markdown: res.markdown };
      });
    },
    async writeJournal(date, { markdown, expectedRevision } = {}) {
      await prepare('write');
      need(DATE_RE.test(String(date)), 'date must be YYYY-MM-DD');
      need(typeof markdown === 'string', 'markdown is required');
      need(expectedRevision !== undefined, 'expectedRevision is required (read the day first)');
      const draft = await check('page', { id: date, markdown });
      return writeChecked(() => {
        const res = cardSync().save({ pageId: date, markdown: draft.markdown, expectedRevision });
        return { revision: res.revision, saved: res.saved, markdown: res.markdown };
      });
    },
    /** Title, place, tags and ext. None of these changes the page text or its revision. */
    async update(id, { title, parentId, tags, ext } = {}) {
      await prepare('write');
      return write(() => {
        const nodeId = String(id);
        if (title !== undefined) {
          const node = notebook().renameNode({ id: nodeId, title: text(title, 'title') });
          if (node.kind === 'notebook') cardSync().renameNotebook(node.id);
        }
        if (parentId !== undefined) {
          const before = notebook().context({ id: nodeId }).node.parentId;
          const node = notebook().moveNode({ id: nodeId, parentId: parentId || null });
          if (node.parentId !== before) cardSync().syncSubtree(nodeId);
        }
        if (tags !== undefined || ext !== undefined) {
          notebook().updateNode({ id: nodeId, tags, ext: ext === undefined ? undefined : { [addonId]: ext } });
        }
        return structuredClone(notebook().context({ id: nodeId }).node);
      });
    },
    /** Where it comes among its siblings, its course, and for a notebook the deck its cards go to. */
    async place(id, { order, courseCode, deckId } = {}) {
      await prepare('write');
      if (deckId) need(study().getDeck(String(deckId)), `Study deck not found: ${deckId}`);
      return write(() => structuredClone(notebook().updateNode({ id: String(id), order, courseCode, deckId })));
    },
    /** To the notebook trash, where the person can restore it for 30 days. */
    async remove(id) {
      await prepare('remove');
      return write(() => {
        const nodeId = String(id);
        const { pageIds } = notebook().context({ id: nodeId });
        const res = notebook().trashNode({ id: nodeId });
        cardSync().archiveSubtree(nodeId, pageIds);
        return { trashed: res.trashed };
      });
    },
    /** Out of the notebook trash, with what was trashed along with it and the cards made from it. */
    async restore(id) {
      await prepare('write');
      return write(() => {
        const node = notebook().restoreNode({ id: String(id) });
        cardSync().syncSubtree(node.id);
        return structuredClone(node);
      });
    },
  };

  /* ------------------------------------------------------------ decks and cards */

  /** A card to add, checked. Progress is not part of what beforeSave checks see. */
  async function newCard(card, id = undefined) {
    const { fsrs, ...given } = object(card, 'card');
    const progress = cardProgress(fsrs);
    const draft = await check('card', { ...given, id, ext: ownExt(given.ext) });
    return { ...draft, fsrs: progress };
  }

  const findDeck = (store, deckId) => {
    const deck = store.decks.find((d) => d.id === String(deckId));
    need(deck, `Study deck not found: ${deckId}`);
    return deck;
  };

  async function createDeck(spec, keep = {}) {
    await prepare('write');
    object(spec, 'spec');
    const draft = await check('deck', { ...spec, title: text(spec.title, 'title') });
    const cards = [];
    for (const card of Array.isArray(draft.cards) ? draft.cards : []) cards.push(await newCard(card, card?.id));
    const ext = ownExt(spec.ext);
    return writeChecked(() => {
      const s = study();
      return s._withLock(() => {
        const { decks: live, trashedDecks } = s._loadRaw();
        if (live.some((d) => d.id === keep.id)) throw idTaken('deck', keep.id);
        if (trashedDecks.some((d) => d.id === keep.id)) throw idTaken('deck', keep.id, true);
        if (keep.notebookKey && s.findNotebookDeck(keep.notebookKey)) throw idTaken('deck', keep.notebookKey);
        return publicDeck(s.createDeck({ ...draft, cards, ext }, keep));
      });
    });
  }

  const decks = {
    read(id) {
      read();
      const deck = study().getDeck(String(id));
      return deck ? publicDeck(deck) : null;
    },
    create: (spec) => createDeck(spec),
    /** One from another copy of PolyKit, with the id and date of creation it has there. */
    async createAs(id, spec) {
      const notebookKey = ['journal', 'unfiled'].includes(spec?.notebookKey) ? spec.notebookKey : undefined;
      return createDeck(spec, { id: givenId(id, 'deck'), createdAt: keptDate(spec?.createdAt), notebookKey });
    },
    /** Adds cards to a deck, leaving out questions it already has. Never removes a card. */
    async importCards(spec) {
      await prepare('write');
      object(spec, 'spec');
      need(Array.isArray(spec.cards) && spec.cards.length, 'cards are required');
      const title = spec.deckId ? null : text(spec.title, 'title');
      const cards = [];
      for (const card of spec.cards) cards.push(await newCard(card));
      return writeChecked(() => {
        const s = study();
        return s._withLock(() => {
          const res = s.mergeImportedQuestions({
            targetDeckId: spec.deckId ? String(spec.deckId) : null,
            createNew: Boolean(spec.createNew),
            courseCode: spec.courseCode || 'GENERAL',
            title,
            cards,
            dedupe: spec.dedupe !== false,
            tags: spec.tags,
            description: spec.description || null,
            compactExisting: false,
          });
          return { deck: publicDeck(s.getDeck(res.deck.id)), added: res.added, updated: res.updated, skippedDuplicates: res.skippedDuplicates, total: res.total };
        });
      });
    },
    async update(id, patch, { expectedRevision } = {}) {
      await prepare('write');
      object(patch, 'patch');
      const current = study().getDeck(String(id));
      need(current, `Study deck not found: ${id}`);
      const draft = await check('deck', { ...current, cards: undefined, ...patch });
      return writeChecked(() => {
        const s = study();
        return s._withLock(() => {
          const store = s._loadRaw();
          const deck = findDeck(store, id);
          checkRevision(deck, expectedRevision, 'The deck');
          const changes = checkedPatch(current, patch, draft);
          if (changes.title !== undefined) need(String(changes.title || '').trim(), 'title is required');
          const ext = patch.ext === undefined ? undefined : setExt(deck.ext, addonId, patch.ext);
          const meta = {};
          for (const field of ['title', 'courseCode', 'tags', 'priority', 'description']) {
            if (changes[field] !== undefined) meta[field] = changes[field];
          }
          // Through the store, which tidies tags, priority and course code the way the app's own editor does.
          s.editDeck(String(id), { action: 'update_meta', ...meta });
          if (patch.ext !== undefined) {
            const fresh = s._loadRaw();
            findDeck(fresh, id).ext = ext;
            s._saveRaw(fresh);
          }
          return publicDeck(s.getDeck(String(id)));
        });
      });
    },
    /** To the deck trash, where the person can restore it for 30 days. */
    async remove(id) {
      await prepare('remove');
      return write(() => ({ trashed: study().trashDecks([String(id)]).trashedCount }));
    },
    /** Out of the deck trash. */
    async restore(id) {
      await prepare('write');
      return write(() => {
        const s = study();
        s.restoreDeck(String(id));
        return publicDeck(s.getDeck(String(id)));
      });
    },
  };

  const findCard = (deckId, cardId) => {
    const deck = study().getDeck(String(deckId));
    need(deck, `Study deck not found: ${deckId}`);
    const card = deck.cards.find((c) => c.id === String(cardId));
    need(card, `Card not found: ${cardId}`);
    return card;
  };

  async function createCard(deckId, card, id = undefined) {
    await prepare('write');
    const draft = await newCard(card);
    return writeChecked(() => {
      const s = study();
      return s._withLock(() => {
        const before = new Set((s.getDeck(String(deckId))?.cards || []).map((c) => c.id));
        if (before.has(id)) throw idTaken('card', id);
        const deck = s.editDeck(String(deckId), { action: 'add_cards', cards: [{ ...draft, id }] });
        const made = deck.cards.find((c) => !before.has(c.id));
        need(made, 'The card needs a prompt');
        return publicCard(s.getDeck(String(deckId)).cards.find((c) => c.id === made.id));
      });
    });
  }

  const cards = {
    read(deckId, cardId) {
      read();
      return publicCard(findCard(deckId, cardId));
    },
    create: (deckId, card) => createCard(deckId, card),
    /** One from another copy of PolyKit, with the id it has there. */
    async createAs(deckId, id, card) {
      return createCard(deckId, card, givenId(id, 'card', CARD_ID_RE));
    },
    async update(deckId, cardId, patch, { expectedRevision } = {}) {
      await prepare('write');
      object(patch, 'patch');
      const current = findCard(deckId, cardId);
      const draft = await check('card', { ...current, ...patch, id: current.id, ext: setExt(current.ext, addonId, patch.ext === undefined ? current.ext?.[addonId] : patch.ext) });
      return writeChecked(() => {
        const s = study();
        return s._withLock(() => {
          checkRevision(findCard(deckId, cardId), expectedRevision, 'The card');
          // A note card's text lives in its note: the change is written there and the card follows.
          if (current.source?.kind === 'notebook') cardSync().writeBack({ deckId: String(deckId), cardId: current.id, card: draft });
          else s.editDeck(String(deckId), { action: 'update_card', cardId: current.id, card: draft });
          // Removing this addon's ext: editDeck keeps the other addons' entries, so clear ours explicitly.
          if (patch.ext === null) {
            const store = s._loadRaw();
            const card = findDeck(store, deckId).cards.find((c) => c.id === current.id);
            card.ext = setExt(card.ext, addonId, null);
            s._saveRaw(store);
          }
          return publicCard(findCard(deckId, cardId));
        });
      });
    },
    async remove(deckId, cardId) {
      await prepare('remove');
      return write(() => {
        const card = findCard(deckId, cardId);
        need(card.source?.kind !== 'notebook', 'This card comes from a note: change the note to remove it');
        study().editDeck(String(deckId), { action: 'remove_cards', cardIds: [card.id] });
        return { removed: 1 };
      });
    },
  };

  /* ------------------------------------------------------------ tasks */

  const findTask = (id) => {
    const task = tasks().listTodos().find((t) => t.id === String(id));
    need(task, 'Task not found.');
    return task;
  };

  async function createTask(spec, keep = {}) {
    await prepare('write');
    object(spec, 'spec');
    const draft = await check('task', { ...spec, title: text(spec.title, 'title') });
    const ext = ownExt(spec.ext);
    return writeChecked(() => {
      if (tasks().listTodos().some((t) => t.id === keep.id)) throw idTaken('task', keep.id);
      return publicTask(tasks().createTodo({ ...draft, ext }, keep).todo);
    });
  }

  const taskApi = {
    read(id) {
      read();
      const task = tasks().listTodos().find((t) => t.id === String(id));
      return task ? publicTask(task) : null;
    },
    create: (spec) => createTask(spec),
    /** One from another copy of PolyKit: its id, date of creation, whether it is done, and the series it repeats in. */
    async createAs(id, spec) {
      const link = (value) => (typeof value === 'string' && /^\w{1,60}$/.test(value) ? value : undefined);
      return createTask(spec, { id: givenId(id, 'task'), createdAt: keptDate(spec?.createdAt), completed: spec?.completed === true, seriesId: link(spec?.seriesId), nextId: link(spec?.nextId) });
    },
    async update(id, patch, { expectedRevision } = {}) {
      await prepare('write');
      object(patch, 'patch');
      const current = findTask(id);
      const draft = await check('task', { ...current, ...patch });
      const wanted = checkedPatch(current, patch, draft);
      const changes = {};
      for (const key of ['title', 'notes', 'dueDate', 'dueTime', 'courseCode', 'priority', 'isExam', 'linkedDeckIds', 'repeat', 'steps', 'planDate', 'reminders', 'links', 'coursework', 'completed', 'completedAt', 'reminded', 'seriesId', 'nextId']) {
        if (wanted[key] !== undefined) changes[key] = wanted[key];
      }
      if (patch.ext !== undefined) changes.ext = { [addonId]: patch.ext };
      return writeChecked(() => publicTask(tasks().updateTodo(String(id), changes, { expectedRevision, requireRevision: true }).todo));
    },
    async remove(id) {
      await prepare('remove');
      return write(() => {
        findTask(id);
        tasks().deleteTodo(String(id));
        return { removed: 1 };
      });
    },
  };

  /* ------------------------------------------------------------ study progress */

  // How far each card is (its FSRS schedule), apart from what the card says and from the history of reviews.
  const progress = {
    read(deckId) {
      read();
      return structuredClone(study().readProgress(String(deckId)));
    },
    /** Sets where cards are: [{ cardId, fsrs, stats? }]. `fsrs: null` starts a card over. Cards left out stay as they are. */
    async write(deckId, entries) {
      await prepare('write');
      need(Array.isArray(entries) && entries.length <= MAX_PROGRESS, `entries must be a list of at most ${MAX_PROGRESS}`);
      return write(() => study().writeProgress(String(deckId), entries));
    },
  };

  /* ------------------------------------------------------------ review history */

  const reviews = {
    list({ since, deckId, limit = 1000 } = {}) {
      read();
      let logs = study()._loadLogs().logs;
      if (since) logs = logs.filter((l) => String(l.reviewedAt || '') > String(since));
      if (deckId) logs = logs.filter((l) => l.deckId === String(deckId));
      return structuredClone(logs.slice(-Math.max(1, Math.min(10000, Number(limit) || 1000))));
    },
    /** History from elsewhere (another computer, another app). It does not reschedule any card. */
    async append(entries) {
      await prepare('write');
      need(Array.isArray(entries) && entries.length <= MAX_REVIEW_APPEND, `entries must be a list of at most ${MAX_REVIEW_APPEND}`);
      const known = new Map((study()._loadRaw().decks || []).map((d) => [d.id, new Set((d.cards || []).map((c) => c.id))]));
      const clean = entries.map((e) => {
        const rating = Number(e?.rating);
        need([1, 2, 3, 4].includes(rating), 'rating must be 1 to 4');
        const at = new Date(e.reviewedAt);
        need(!Number.isNaN(at.getTime()), 'reviewedAt must be a date');
        need(at.getTime() <= Date.now() + 5 * 60 * 1000, 'reviewedAt is in the future');
        need(known.get(String(e.deckId))?.has(String(e.cardId)), `There is no card "${e.cardId}" in deck "${e.deckId}"`);
        return {
          id: `rev_${require('crypto').randomBytes(6).toString('hex')}`,
          deckId: text(e.deckId, 'deckId'),
          cardId: text(e.cardId, 'cardId'),
          courseCode: String(e.courseCode || 'GENERAL').toUpperCase(),
          reviewedAt: at.toISOString(),
          wasNew: Boolean(e.wasNew),
          rating,
          source: origin,
        };
      });
      return write(() => ({ added: study()._appendLogs(clean) }));
    },
  };

  /* ------------------------------------------------------------ attachments */

  // Notes take pictures, documents and audio; decks take pictures.
  const noteMedia = () => notebook().media;
  const deckMedia = () => new ContentAddressedMedia({ dir: study().mediaDir, exts: IMAGE_EXTS });

  const attachments = {
    /** ref: "assets/<id>" (as a note links it) or "<id>" of a deck picture. Returns { name, mime, bytes } or null. */
    read(ref) {
      read();
      const value = String(ref || '');
      const inNotes = value.startsWith('assets/');
      const id = inNotes ? value.slice('assets/'.length) : value;
      const media = inNotes ? noteMedia() : deckMedia();
      const file = media.pathFor(id);
      return file ? { name: path.basename(file), ext: path.extname(file).slice(1).toLowerCase(), bytes: fs.readFileSync(file) } : null;
    },
    async add({ name, bytes, target = 'notes' } = {}) {
      await prepare('write');
      need(target === 'notes' || target === 'deck', "target must be 'notes' or 'deck'");
      const buffer = Buffer.from(bytes || []);
      need(buffer.length, 'bytes are required');
      const media = target === 'deck' ? deckMedia() : noteMedia();
      const saved = media.save({ buffer, filename: path.basename(String(name || 'file')) });
      return { ref: target === 'deck' ? saved.mediaId : `assets/${saved.mediaId}`, mime: saved.mime, bytes: saved.bytes };
    },
  };

  /* ------------------------------------------------------------ calendar events (read only) */

  const calendar = {
    events({ start, end } = {}) {
      read();
      const from = start ? String(start) : '';
      const to = end ? String(end) : '';
      const out = [];
      const { importedCalendars, icsSubscriptions = [] } = tasks().getState();
      // Imported files, and subscribed feeds as last fetched by this process: this never goes to the network.
      const calendars = [
        ...importedCalendars,
        ...icsSubscriptions.map((sub) => ({ ...sub, events: cachedFeedEvents(sub.url) })),
      ];
      for (const cal of calendars) {
        if (cal.enabled === false) continue;
        for (const event of cal.events || []) {
          const at = String(event.startIso || '');
          if ((from && at < from) || (to && at > to)) continue;
          out.push({ ...event, calendar: cal.name });
        }
      }
      return structuredClone(out);
    },
  };

  const changes = {
    cursor() {
      read();
      return journal.cursor();
    },
    since(cursor, options) {
      read();
      return journal.since(cursor, options);
    },
  };

  const { today, timetable } = createTodayApi({ stores, prepare, read, write });

  const { exams, stars, calendars } = createCoursesApi({ stores, prepare, read, write });
  const documents = createDocumentsApi({ stores, prepare, read, write });
  const kip = stores.companion ? { kip: createKipApi({ stores, prepare, read, write }) } : {};

  return { notes, decks, cards, tasks: taskApi, progress, reviews, attachments, documents, calendar, exams, stars, calendars, today, timetable, ...kip, changes };
}

module.exports = { createContentApi };
