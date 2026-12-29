'use strict';

// Turns "what a store had" and "what it is about to write" into journal records, and gives every changed item a new
// `rev` and `updatedAt`. Stores call this from their one save function, so no write path can be missed.

const json = (value) => JSON.stringify(value);

/** Whether two versions of an item say the same, apart from the fields that do not count as a change of content. */
function sameContent(a, b, ignore) {
  for (const key of Object.keys(a)) if (!ignore.includes(key) && a[key] !== b[key] && json(a[key]) !== json(b[key])) return false;
  for (const key of Object.keys(b)) if (!ignore.includes(key) && a[key] === undefined && b[key] !== undefined) return false;
  return true;
}

const CARD_IGNORE = ['rev', 'updatedAt', 'fsrs', 'stats'];
const DECK_IGNORE = ['rev', 'updatedAt', 'cards', 'archivedCards', 'examHistory', 'trashedAt'];
const TASK_IGNORE = ['rev', 'updatedAt'];

/** Carries the revision over when nothing changed, or bumps it. Returns true when the item changed. */
function stamp(next, prev, ignore, at) {
  if (!prev) {
    next.rev = (next.rev || 0) + 1;
    next.updatedAt = next.updatedAt || at;
    return true;
  }
  if (sameContent(next, prev, ignore)) {
    if (prev.rev === undefined) delete next.rev;
    else next.rev = prev.rev;
    if (prev.updatedAt !== undefined && next.updatedAt === undefined) next.updatedAt = prev.updatedAt;
    return false;
  }
  next.rev = (prev.rev || 0) + 1;
  next.updatedAt = at;
  return true;
}

const byId = (list) => new Map((list || []).filter(Boolean).map((item) => [item.id, item]));

function cardRecords(deck, prevDeck, at, records) {
  const before = byId(prevDeck?.cards);
  for (const card of deck.cards || []) {
    const prev = before.get(card.id);
    before.delete(card.id);
    if (stamp(card, prev, CARD_IGNORE, at)) {
      records.push({ entity: 'card', kind: prev ? 'updated' : 'created', id: card.id, deckId: deck.id, type: card.type, revision: card.rev });
    }
  }
  for (const card of before.values()) {
    records.push({ entity: 'card', kind: 'deleted', id: card.id, deckId: deck.id, type: card.type, revision: card.rev || 0, before: card });
  }
}

/** prev/next: { decks, trashedDecks }. Mutates next (rev, updatedAt) and returns the records. */
function diffDecks(prev, next, at) {
  const records = [];
  const live = byId(prev.decks);
  const trashed = byId(prev.trashedDecks);
  const nowTrashed = byId(next.trashedDecks);
  for (const deck of next.decks || []) {
    const old = live.get(deck.id);
    const wasTrashed = trashed.get(deck.id);
    live.delete(deck.id);
    if (!old && wasTrashed) {
      deck.rev = (wasTrashed.rev || 0) + 1;
      records.push({ entity: 'deck', kind: 'restored', id: deck.id, revision: deck.rev });
      continue;
    }
    const changed = stamp(deck, old, DECK_IGNORE, at);
    if (changed) records.push({ entity: 'deck', kind: old ? 'updated' : 'created', id: deck.id, revision: deck.rev });
    cardRecords(deck, old, at, records);
    if ((deck.examHistory || []).length > 0) {
      const seen = byId(old?.examHistory);
      for (const attempt of deck.examHistory) {
        const was = seen.get(attempt.id);
        if (!was || json(was) !== json(attempt)) records.push({ entity: 'exam', kind: was ? 'updated' : 'created', id: attempt.id, deckId: deck.id });
      }
    }
  }
  for (const deck of live.values()) {
    const kept = nowTrashed.get(deck.id);
    records.push(kept
      ? { entity: 'deck', kind: 'trashed', id: deck.id, revision: kept.rev || 0 }
      : { entity: 'deck', kind: 'deleted', id: deck.id, revision: deck.rev || 0, before: deck });
  }
  for (const deck of trashed.values()) {
    if (!nowTrashed.has(deck.id) && !(next.decks || []).some((d) => d.id === deck.id)) {
      records.push({ entity: 'deck', kind: 'deleted', id: deck.id, revision: deck.rev || 0, trashed: true });
    }
  }
  return records;
}

/** prev/next: task lists. */
function diffTasks(prev, next, at) {
  const records = [];
  const before = byId(prev);
  for (const task of next || []) {
    const old = before.get(task.id);
    before.delete(task.id);
    if (stamp(task, old, TASK_IGNORE, at)) {
      records.push({ entity: 'task', kind: old ? 'updated' : 'created', id: task.id, revision: task.rev });
    }
  }
  for (const task of before.values()) {
    records.push({ entity: 'task', kind: 'deleted', id: task.id, revision: task.rev || 0, before: task });
  }
  return records;
}

/** prev/next: whole states of todos.json. Pinned assignments and calendars; when a feed was last fetched is no change. */
function diffPlanner(prev, next) {
  const records = [];
  const had = new Set((prev.pinnedAssignmentIds || []).map(String));
  const has = new Set((next.pinnedAssignmentIds || []).map(String));
  for (const id of has) if (!had.has(id)) records.push({ entity: 'star', kind: 'created', id });
  for (const id of had) if (!has.has(id)) records.push({ entity: 'star', kind: 'deleted', id });
  const says = ({ lastSyncedAt: _fetched, ...calendar }) => json(calendar);
  for (const list of ['importedCalendars', 'icsSubscriptions']) {
    const before = byId(prev[list]);
    for (const calendar of next[list] || []) {
      const old = before.get(calendar.id);
      before.delete(calendar.id);
      if (!old || says(old) !== says(calendar)) records.push({ entity: 'calendar', kind: old ? 'updated' : 'created', id: calendar.id });
    }
    for (const id of before.keys()) records.push({ entity: 'calendar', kind: 'deleted', id });
  }
  return records;
}

const NODE_FIELDS = ['title', 'name', 'parentId', 'order', 'deletedAt', 'courseCode', 'deckId', 'links', 'updatedAt'];

/** prev/next: the `nodes` maps of notes/index.json. Page text changes are recorded separately. */
function diffNodes(prev, next) {
  const records = [];
  const entity = (node) => (node.kind === 'notebook' ? 'notebook' : 'page');
  for (const node of Object.values(next)) {
    const old = prev[node.id];
    const base = { entity: entity(node), id: node.id };
    if (!old) records.push({ ...base, kind: 'created' });
    else if (node.deletedAt && !old.deletedAt) records.push({ ...base, kind: 'trashed' });
    else if (!node.deletedAt && old.deletedAt) records.push({ ...base, kind: 'restored' });
    else if (node.parentId !== old.parentId) records.push({ ...base, kind: 'moved' });
    else if (NODE_FIELDS.some((f) => json(node[f]) !== json(old[f]))) records.push({ ...base, kind: 'updated' });
  }
  for (const old of Object.values(prev)) {
    if (!next[old.id]) records.push({ entity: entity(old), id: old.id, kind: 'deleted', before: old });
  }
  return records;
}

module.exports = { diffDecks, diffTasks, diffPlanner, diffNodes };
