'use strict';

// Soft-delete Trash helpers for Study Decks (30-day retention, matching PolyNotebooks).
const TRASH_DAYS = 30;
const DAY_MS = 86400000;

function listTrashed(store) {
  return (store.trashedDecks || [])
    .map((d) => ({
      id: d.id,
      title: d.title || 'Untitled Deck',
      courseCode: d.courseCode || 'GENERAL',
      cardCount: Array.isArray(d.cards) ? d.cards.length : 0,
      trashedAt: d.trashedAt || '',
      hasNoteCards: (d.cards || []).some((c) => c?.source?.kind === 'notebook'),
    }))
    .sort((a, b) => String(b.trashedAt || '').localeCompare(String(a.trashedAt || '')));
}

function trashDecks(store, deckIds = [], now = new Date()) {
  const idSet = new Set((Array.isArray(deckIds) ? deckIds : []).map((x) => String(x || '').trim()).filter(Boolean));
  if (!idSet.size) throw new Error('Select at least one deck to move to Trash.');
  const nowIso = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const trashed = [];
  store.trashedDecks = Array.isArray(store.trashedDecks) ? store.trashedDecks : [];
  store.decks = (store.decks || []).filter((d) => {
    if (idSet.has(d.id)) {
      const entry = { ...d, trashedAt: nowIso };
      store.trashedDecks.unshift(entry);
      trashed.push(d.id);
      return false;
    }
    return true;
  });
  return { trashedIds: trashed, trashedCount: trashed.length, remainingCount: store.decks.length };
}

function restoreDeck(store, deckId, now = new Date()) {
  const id = String(deckId || '').trim();
  const list = Array.isArray(store.trashedDecks) ? store.trashedDecks : [];
  const idx = list.findIndex((d) => d.id === id);
  if (idx === -1) throw new Error('Trashed study deck not found.');
  const [deck] = list.splice(idx, 1);
  delete deck.trashedAt;
  deck.updatedAt = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  store.trashedDecks = list;
  store.decks = Array.isArray(store.decks) ? store.decks : [];
  store.decks.push(deck);
  return { restored: true, deck };
}

function deleteTrashedForever(store, deckId) {
  const id = String(deckId || '').trim();
  const list = Array.isArray(store.trashedDecks) ? store.trashedDecks : [];
  const idx = list.findIndex((d) => d.id === id);
  if (idx === -1) throw new Error('Trashed study deck not found.');
  list.splice(idx, 1);
  store.trashedDecks = list;
  return { deletedIds: [id], deletedCount: 1, remainingTrash: list.length };
}

function emptyTrash(store) {
  const list = Array.isArray(store.trashedDecks) ? store.trashedDecks : [];
  const deletedIds = list.map((d) => d.id);
  store.trashedDecks = [];
  return { deletedIds, deletedCount: deletedIds.length, remainingTrash: 0 };
}

function purgeExpired(store, nowMs = Date.now(), olderThanDays = TRASH_DAYS) {
  const cutoff = nowMs - olderThanDays * DAY_MS;
  const list = Array.isArray(store.trashedDecks) ? store.trashedDecks : [];
  const deletedIds = [];
  store.trashedDecks = list.filter((d) => {
    const ts = Date.parse(d.trashedAt || '');
    if (Number.isFinite(ts) && ts <= cutoff) {
      deletedIds.push(d.id);
      return false;
    }
    return true;
  });
  return { purged: deletedIds.length, deletedIds };
}

module.exports = {
  TRASH_DAYS,
  listTrashed,
  trashDecks,
  restoreDeck,
  deleteTrashedForever,
  emptyTrash,
  purgeExpired,
};
