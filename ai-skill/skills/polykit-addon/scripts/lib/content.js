'use strict';

// The content API in the harness: api.notes, decks, cards, tasks, reviews, attachments, calendar and changes, kept in
// memory with PolyKit's rules (revisions, REVISION_CONFLICT, ext per addon, change records, beforeSave). Tasks and
// decks are the same ones h.taskList and h.deckList hold.
const crypto = require('crypto');
const Repeat = require('./shared/repeat');
const { cardProgress } = require('./shared/cardProgress');

const clone = (value) => (value === undefined ? undefined : structuredClone(value));
const id = (prefix, bytes = 6) => `${prefix}_${crypto.randomBytes(bytes).toString('hex')}`;
const sha1 = (value) => crypto.createHash('sha1').update(String(value)).digest('hex');
const ENTITIES = { notes: ['page', 'notebook', 'journal'], decks: ['deck'], cards: ['card'], tasks: ['task'], reviews: ['review', 'exam'] };
const SAVE_KIND = { notes: 'page', decks: 'deck', cards: 'card', tasks: 'task' };

class HarnessContentError extends Error {
  constructor(message, code) {
    super(message);
    if (code) this.code = code;
  }
}
const fail = (message, code) => { throw new HarnessContentError(message, code); };
const need = (condition, message) => { if (!condition) fail(message); };
const stale = (label, expected, actual) => {
  need(expected !== undefined, `${label}: expectedRevision is required (read the item first)`);
  if (String(expected) !== String(actual)) fail(`${label} changed since it was read`, 'REVISION_CONFLICT');
};

/** Shared state, created once per harness. */
function contentState(h) {
  if (h.content) return h.content;
  h.content = {
    notes: new Map([['pg_0000000000000001', { id: 'pg_0000000000000001', kind: 'page', parentId: null, title: 'Sample note', markdown: 'A sample note.', tags: [], ext: {} }]]),
    journals: new Map(),
    reviews: [],
    files: new Map(),
    records: [],
    epoch: 'harness',
    listeners: [],
    hooks: [],
    origin: 'user',
  };
  return h.content;
}

function emit(state, origin, record) {
  const full = { epoch: state.epoch, seq: state.records.length + 1, at: new Date().toISOString(), origin, checked: true, ...record };
  state.records.push(full);
  for (const l of state.listeners) {
    if (l.entities.includes(full.entity)) {
      try { l.fn(clone(full)); } catch (err) { l.onError(err); }
    }
  }
}

async function check(state, kind, item, origin) {
  let current = item;
  for (const hook of state.hooks.filter((x) => x.kind === kind)) {
    if (hook.types && !hook.types.includes(current?.type)) continue;
    const res = await hook.fn(clone(current), { origin });
    if (res?.refuse && origin !== 'user') fail((res.problems || []).join(' ') || 'An addon refused this change.', 'REFUSED');
    if (res?.item) current = { ...res.item, id: current.id };
  }
  return current;
}

function createContent(h, addonId, { guard = () => {}, onError = () => {} } = {}) {
  const state = contentState(h);
  const origin = `addon:${addonId}`;
  const record = (entity, kind, itemId, extra) => emit(state, origin, { entity, kind, id: itemId, ...extra });
  const own = (value) => (value === undefined ? undefined : { [addonId]: clone(value) });
  const read = () => guard('read');

  const notes = {
    tree() { read(); return [...state.notes.values()].filter((n) => !n.trashed).map((n) => ({ id: n.id, kind: n.kind, parentId: n.parentId, title: n.title, courseCode: null, updatedAt: new Date().toISOString() })); },
    read(noteId) {
      read();
      const n = state.notes.get(String(noteId));
      need(n && n.kind === 'page', 'Note not found');
      return clone({ id: n.id, title: n.title, parentId: n.parentId, markdown: n.markdown, revision: sha1(n.markdown), tags: n.tags, ext: n.ext });
    },
    readJournal(date) {
      read();
      const day = date || new Date().toISOString().slice(0, 10);
      const markdown = state.journals.get(day) || '';
      return { date: day, markdown, revision: state.journals.has(day) ? sha1(markdown) : null };
    },
    async create(spec = {}) {
      guard('write');
      need(String(spec.title || '').trim(), 'title is required');
      const draft = await check(state, 'page', { title: spec.title, markdown: String(spec.markdown || '') }, origin);
      const node = { id: id(spec.kind === 'notebook' ? 'nb' : 'pg', 8), kind: spec.kind === 'notebook' ? 'notebook' : 'page', parentId: spec.parentId || null, title: draft.title, markdown: draft.markdown, tags: [], ext: {} };
      state.notes.set(node.id, node);
      record(node.kind, 'created', node.id);
      return clone({ id: node.id, kind: node.kind, parentId: node.parentId, title: node.title });
    },
    async write(noteId, { markdown, expectedRevision } = {}) {
      guard('write');
      need(typeof markdown === 'string', 'markdown is required');
      const n = state.notes.get(String(noteId));
      need(n && n.kind === 'page', 'Note not found');
      const draft = await check(state, 'page', { id: n.id, markdown }, origin);
      stale('This note', expectedRevision, sha1(n.markdown));
      n.markdown = draft.markdown;
      record('page', 'updated', n.id, { revision: sha1(n.markdown) });
      return { revision: sha1(n.markdown), saved: true, markdown: n.markdown };
    },
    async writeJournal(date, { markdown, expectedRevision } = {}) {
      guard('write');
      need(/^\d{4}-\d{2}-\d{2}$/.test(String(date)), 'date must be YYYY-MM-DD');
      need(typeof markdown === 'string', 'markdown is required');
      stale('This day', expectedRevision, state.journals.has(date) ? sha1(state.journals.get(date)) : null);
      state.journals.set(date, markdown);
      record('journal', 'updated', date, { revision: sha1(markdown) });
      return { revision: sha1(markdown), saved: true, markdown };
    },
    async update(noteId, { title, parentId, tags, ext } = {}) {
      guard('write');
      const n = state.notes.get(String(noteId));
      need(n, 'Note not found');
      if (title !== undefined) n.title = title;
      if (parentId !== undefined) n.parentId = parentId || null;
      if (tags !== undefined) n.tags = [...tags];
      if (ext !== undefined) n.ext = { ...n.ext, ...own(ext) };
      record(n.kind, 'updated', n.id);
      return clone({ id: n.id, kind: n.kind, parentId: n.parentId, title: n.title });
    },
    async remove(noteId) {
      guard('remove');
      const n = state.notes.get(String(noteId));
      need(n, 'Note not found');
      n.trashed = true;
      record(n.kind, 'trashed', n.id);
      return { trashed: 1 };
    },
  };

  const deckOf = (deckId) => h.deckList.find((d) => d.id === String(deckId));
  // Progress is kept in h.deckList, where a test can look; reading a card never gives it.
  const withRev = ({ fsrs: _fsrs, ...card }) => ({ ...clone(card), rev: card.rev || 0, ext: card.ext || {} });
  const publicDeck = (deck) => ({ ...clone(deck), rev: deck.rev || 0, ext: deck.ext || {}, cards: (deck.cards || []).map(withRev) });
  const findCard = (deckId, cardId) => {
    const deck = deckOf(deckId);
    need(deck, `Study deck not found: ${deckId}`);
    const card = (deck.cards || []).find((c) => c.id === String(cardId));
    need(card, `Card not found: ${cardId}`);
    return { deck, card };
  };
  const newCard = async (card) => {
    const { fsrs, ...given } = card;
    const progress = cardProgress(fsrs);
    const draft = await check(state, 'card', { ...given, ext: own(given.ext) }, origin);
    need(String(draft.prompt || '').trim(), 'The card needs a prompt');
    return { ...draft, ...(progress ? { fsrs: progress } : {}), id: id('card'), type: draft.type || 'flashcard', rev: 1 };
  };

  const decks = {
    read(deckId) { read(); const d = deckOf(deckId); return d ? publicDeck(d) : null; },
    async create(spec = {}) {
      guard('write');
      need(String(spec.title || '').trim(), 'title is required');
      const draft = await check(state, 'deck', spec, origin);
      const cards = [];
      for (const c of draft.cards || []) cards.push(await newCard(c));
      const deck = { id: id('deck'), title: draft.title, courseCode: draft.courseCode || 'GENERAL', tags: draft.tags || [], priority: draft.priority || 'studying', description: draft.description || '', cards, rev: 1, ext: own(spec.ext) || {} };
      h.deckList.push(deck);
      record('deck', 'created', deck.id, { revision: 1 });
      for (const c of cards) record('card', 'created', c.id, { deckId: deck.id, type: c.type, revision: 1 });
      return publicDeck(deck);
    },
    async importCards(spec = {}) {
      guard('write');
      need(Array.isArray(spec.cards) && spec.cards.length, 'cards are required');
      need(spec.deckId || String(spec.title || '').trim(), 'title is required');
      const code = String(spec.courseCode || 'GENERAL').trim().toUpperCase();
      let deck = spec.deckId ? deckOf(spec.deckId) : null;
      if (spec.deckId) need(deck, `Study deck not found: ${spec.deckId}`);
      else if (!spec.createNew) deck = h.deckList.find((d) => d.courseCode === code && d.title.toLowerCase() === spec.title.trim().toLowerCase()) || null;
      if (!deck) {
        deck = { id: id('deck'), title: String(spec.title).trim(), courseCode: code, tags: spec.tags || ['imported'], priority: 'studying', description: spec.description || `Imported question bank for ${code}`, cards: [], rev: 1, ext: {} };
        h.deckList.push(deck);
        record('deck', 'created', deck.id, { revision: 1 });
      }
      const key = (c) => `${c.type}|${String(c.prompt || '').trim().toLowerCase()}`;
      const seen = new Set(deck.cards.map(key));
      let added = 0;
      let skippedDuplicates = 0;
      for (const input of spec.cards) {
        const card = await newCard(input);
        if (spec.dedupe !== false && seen.has(key(card))) { skippedDuplicates += 1; continue; }
        seen.add(key(card));
        deck.cards.push(card);
        record('card', 'created', card.id, { deckId: deck.id, type: card.type, revision: 1 });
        added += 1;
      }
      return { deck: publicDeck(deck), added, updated: 0, skippedDuplicates, total: deck.cards.length };
    },
    async update(deckId, patch = {}, { expectedRevision } = {}) {
      guard('write');
      const deck = deckOf(deckId);
      need(deck, `Study deck not found: ${deckId}`);
      stale('The deck', expectedRevision, deck.rev || 0);
      for (const f of ['title', 'courseCode', 'tags', 'priority', 'description']) if (patch[f] !== undefined) deck[f] = patch[f];
      if (patch.ext !== undefined) deck.ext = { ...deck.ext, ...own(patch.ext) };
      deck.rev = (deck.rev || 0) + 1;
      record('deck', 'updated', deck.id, { revision: deck.rev });
      return publicDeck(deck);
    },
    async remove(deckId) {
      guard('remove');
      const at = h.deckList.findIndex((d) => d.id === String(deckId));
      need(at >= 0, `Study deck not found: ${deckId}`);
      h.deckList.splice(at, 1);
      record('deck', 'trashed', String(deckId));
      return { trashed: 1 };
    },
  };

  const cards = {
    read(deckId, cardId) { read(); return withRev(findCard(deckId, cardId).card); },
    async create(deckId, card = {}) {
      guard('write');
      const deck = deckOf(deckId);
      need(deck, `Study deck not found: ${deckId}`);
      const made = await newCard(card);
      (deck.cards = deck.cards || []).push(made);
      record('card', 'created', made.id, { deckId: deck.id, type: made.type, revision: 1 });
      return withRev(made);
    },
    async update(deckId, cardId, patch = {}, { expectedRevision } = {}) {
      guard('write');
      const { card } = findCard(deckId, cardId);
      stale('The card', expectedRevision, card.rev || 0);
      const ext = patch.ext === undefined ? card.ext : { ...card.ext, ...own(patch.ext) };
      const draft = await check(state, 'card', { ...card, ...patch, id: card.id, ext }, origin);
      Object.assign(card, draft, { rev: (card.rev || 0) + 1 });
      record('card', 'updated', card.id, { deckId: String(deckId), type: card.type, revision: card.rev });
      return withRev(card);
    },
    async remove(deckId, cardId) {
      guard('remove');
      const { deck, card } = findCard(deckId, cardId);
      deck.cards = deck.cards.filter((c) => c.id !== card.id);
      record('card', 'deleted', card.id, { deckId: deck.id, before: clone(card) });
      return { removed: 1 };
    },
  };

  const findTask = (taskId) => h.taskList.find((t) => t.id === String(taskId));
  const publicTask = (t) => ({ ...clone(t), rev: t.rev || 0, ext: t.ext || {} });
  const checkRepeat = (draft) => {
    if (!draft.repeat) return;
    draft.repeat = Repeat.normalize(draft.repeat, draft.dueDate);
    need(draft.repeat && /^\d{4}-\d{2}-\d{2}$/.test(draft.dueDate || ''), 'A repeating task needs a due date and { every, unit: "day", "week" or "month" }.');
  };
  /** As in PolyKit: the next one of a repeating task is made when this one is done, and takes the rule over. */
  function makeNext(task) {
    const dueDate = Repeat.nextFrom(task.dueDate, task.repeat, new Date().toISOString().slice(0, 10));
    if (!dueDate) return;
    task.seriesId ||= id('series');
    const next = { ...clone(task), id: id('todo'), dueDate, completed: false, rev: 1, ext: {}, ...(task.steps ? { steps: task.steps.map((s) => ({ ...s, done: false })) } : {}) };
    delete task.repeat;
    h.taskList.unshift(next);
    record('task', 'created', next.id, { revision: 1 });
  }
  const tasks = {
    read(taskId) { read(); const t = findTask(taskId); return t ? publicTask(t) : null; },
    async create(spec = {}) {
      guard('write');
      need(String(spec.title || '').trim(), 'Task title is required.');
      const draft = await check(state, 'task', spec, origin);
      checkRepeat(draft);
      const task = { notes: '', dueDate: '', dueTime: '', courseCode: '', priority: 'normal', completed: false, ...draft, id: id('todo'), rev: 1, ext: own(spec.ext) || {} };
      h.taskList.unshift(task);
      record('task', 'created', task.id, { revision: 1 });
      return publicTask(task);
    },
    async update(taskId, patch = {}, { expectedRevision } = {}) {
      guard('write');
      const task = findTask(taskId);
      need(task, 'Task not found.');
      stale('The task', expectedRevision, task.rev || 0);
      const draft = await check(state, 'task', { ...task, ...patch }, origin);
      checkRepeat(draft);
      const finished = draft.completed && !task.completed;
      const ext = patch.ext === undefined ? task.ext : { ...task.ext, ...own(patch.ext) };
      Object.assign(task, draft, { ext, rev: (task.rev || 0) + 1 });
      record('task', 'updated', task.id, { revision: task.rev });
      if (finished && task.repeat) makeNext(task);
      return publicTask(task);
    },
    async remove(taskId) {
      guard('remove');
      const at = h.taskList.findIndex((t) => t.id === String(taskId));
      need(at >= 0, 'Task not found.');
      const [task] = h.taskList.splice(at, 1);
      record('task', 'deleted', task.id, { before: clone(task) });
      return { removed: 1 };
    },
  };

  const reviews = {
    list({ since, deckId, limit = 1000 } = {}) {
      read();
      return clone(state.reviews.filter((r) => (!since || r.reviewedAt > since) && (!deckId || r.deckId === deckId)).slice(-limit));
    },
    async append(entries) {
      guard('write');
      need(Array.isArray(entries) && entries.length <= 500, 'entries must be a list of at most 500');
      for (const e of entries) {
        need(!(new Date(e?.reviewedAt).getTime() > Date.now() + 5 * 60 * 1000), 'reviewedAt is in the future');
        const deck = deckOf(e?.deckId);
        need(deck?.cards?.some((card) => card.id === String(e.cardId)), `There is no card "${e?.cardId}" in deck "${e?.deckId}"`);
      }
      for (const e of entries) {
        need([1, 2, 3, 4].includes(Number(e?.rating)), 'rating must be 1 to 4');
        need(!Number.isNaN(new Date(e.reviewedAt).getTime()), 'reviewedAt must be a date');
        const entry = { ...clone(e), id: id('rev'), source: origin };
        state.reviews.push(entry);
        record('review', 'created', entry.id, { deckId: entry.deckId });
      }
      return { added: entries.length };
    },
  };

  const attachments = {
    read(ref) { read(); return state.files.has(String(ref)) ? { ...state.files.get(String(ref)) } : null; },
    async add({ name, bytes, target = 'notes' } = {}) {
      guard('write');
      need(target === 'notes' || target === 'deck', "target must be 'notes' or 'deck'");
      const buffer = Buffer.from(bytes || []);
      need(buffer.length, 'bytes are required');
      const ext = String(name || '').split('.').pop().toLowerCase();
      const file = `${sha1(buffer.toString('base64'))}.${ext}`;
      const ref = target === 'deck' ? file : `assets/${file}`;
      state.files.set(ref, { name: file, ext, bytes: buffer });
      return { ref, mime: '', bytes: buffer.length };
    },
  };

  const calendar = { events() { read(); return clone(h.opts.calendarEvents || []); } };

  const changes = {
    cursor() { read(); return `${state.epoch}:${state.records.length}`; },
    since(cursor) {
      read();
      if (!cursor) return { changes: [], cursor: `${state.epoch}:${state.records.length}`, more: false };
      const m = /^harness:(\d+)$/.exec(String(cursor));
      if (!m || Number(m[1]) > state.records.length) fail('The change cursor is too old; read everything again', 'CURSOR_EXPIRED');
      return { changes: clone(state.records.slice(Number(m[1]))), cursor: `${state.epoch}:${state.records.length}`, more: false };
    },
  };

  const groups = { notes, decks, cards, tasks, reviews, attachments, calendar, changes };
  const onChange = (name) => (fn) => {
    if (typeof fn !== 'function') fail('onChange needs a function');
    const listener = { entities: ENTITIES[name], fn, onError };
    state.listeners.push(listener);
    return () => { state.listeners = state.listeners.filter((x) => x !== listener); };
  };
  const beforeSave = (name) => (filter, fn) => {
    const run = typeof filter === 'function' ? filter : fn;
    if (typeof run !== 'function') fail('beforeSave needs a function');
    const hook = { kind: SAVE_KIND[name], types: typeof filter === 'object' ? filter?.types || null : null, fn: run };
    state.hooks.push(hook);
    return () => { state.hooks = state.hooks.filter((x) => x !== hook); };
  };
  return { groups, onChange, beforeSave, ENTITIES };
}

/** The content members of one context's api: main has beforeSave, app scripts have onChange, MCP has neither. */
function contentMembers(h, addonId, context, options) {
  const { groups, onChange, beforeSave } = createContent(h, addonId, options);
  const out = {};
  const promised = context === 'app';
  for (const [name, members] of Object.entries(groups)) {
    out[name] = {};
    for (const [method, fn] of Object.entries(members)) {
      // App scripts reach PolyKit over IPC, so every call of theirs returns a promise.
      out[name][method] = promised ? async (...args) => fn(...args) : fn;
    }
    if (context !== 'mcp' && ENTITIES[name]) out[name].onChange = onChange(name);
    if (context === 'main' && SAVE_KIND[name]) out[name].beforeSave = beforeSave(name);
  }
  return out;
}

module.exports = { contentMembers };
