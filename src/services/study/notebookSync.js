'use strict';

// StudyDeckStore methods for cards whose text lives in a PolyNotebooks block (mixed into the prototype).
// The note owns the text; the deck owns the FSRS history. A card whose block is gone moves to
// `deck.archivedCards`, so no queue, count or export sees it, and comes back with its history.

const isNoteCard = (card) => card?.source?.kind === 'notebook' && card.source.blockId;

const sameText = (card, fields) =>
  card.type === fields.type &&
  card.prompt === String(fields.prompt || '').trim() &&
  String(card.answerText || '') === String(fields.answerText || '').trim() &&
  String(card.template || '') === String(fields.template || '').trim();

module.exports = ({ normalizeCard }) => ({
  /** Map of blockId → { deckId, cardId, pageId, notebookId, archived } for every note card. */
  notebookCardSources() {
    const out = new Map();
    for (const deck of this._loadRaw().decks) {
      for (const [list, archived] of [[deck.archivedCards || [], true], [deck.cards || [], false]]) {
        for (const card of list) {
          if (!isNoteCard(card)) continue;
          const { blockId, pageId, notebookId } = card.source;
          out.set(blockId, { deckId: deck.id, cardId: card.id, pageId, notebookId, archived });
        }
      }
    }
    return out;
  },

  /** One note's live cards, with the deck each is in. */
  notebookCardsForPage(pageId) {
    const out = [];
    for (const deck of this._loadRaw().decks) {
      for (const card of deck.cards || []) {
        if (isNoteCard(card) && card.source.pageId === pageId) {
          out.push({ blockId: card.source.blockId, deckId: deck.id, deckTitle: deck.title, card });
        }
      }
    }
    return out;
  },

  /** Forgets the archived cards of notes that were deleted for good. */
  dropArchivedNotebookCards(pageIds = []) {
    const gone = new Set(pageIds);
    const store = this._loadRaw();
    let dropped = 0;
    for (const deck of store.decks) {
      const kept = (deck.archivedCards || []).filter((c) => !(isNoteCard(c) && gone.has(c.source.pageId)));
      if (kept.length === (deck.archivedCards || []).length) continue;
      dropped += deck.archivedCards.length - kept.length;
      deck.archivedCards = kept;
    }
    if (dropped) this._saveRaw(store);
    return { dropped };
  },

  /** The deck kept for a notes folder that has no index entry (`journal`, `unfiled`). */
  findNotebookDeck(notebookKey) {
    return this._loadRaw().decks.find((d) => d.notebookKey === notebookKey)?.id || null;
  },

  /**
   * Upserts one note's cards. `blocks`: [{ id, kind, text, fields }]; `fields` is null for an embedded
   * question, whose content belongs to the deck. Cards of this note with no block left are archived,
   * unless `partial`. The deck is created only when a first card needs it.
   */
  syncNotebookCards({ deckId = null, notebookKey = null, deckTitle, courseCode, notebookId, pageId, blocks = [], partial = false } = {}) {
    const store = this._loadRaw();
    const nowIso = new Date().toISOString();
    const result = { deckId: store.decks.some((d) => d.id === deckId) ? deckId : null, created: 0, updated: 0, archived: 0, restored: 0 };
    const found = new Map();
    for (const deck of store.decks) {
      deck.cards = deck.cards || [];
      for (const [list, archived] of [[deck.archivedCards || [], true], [deck.cards, false]]) {
        for (const card of list) if (isNoteCard(card)) found.set(card.source.blockId, { deck, card, archived });
      }
    }
    const touched = new Set();
    const target = () => {
      let deck = store.decks.find((d) => d.id === result.deckId);
      if (!deck) {
        deck = {
          id: `deck_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
          title: String(deckTitle || 'Notes').trim() || 'Notes',
          courseCode: String(courseCode || 'GENERAL').trim().toUpperCase(),
          tags: ['notes'],
          priority: 'studying',
          description: 'Cards from your notebooks',
          cards: [],
          createdAt: nowIso,
          updatedAt: nowIso,
          ...(notebookKey ? { notebookKey } : {}),
        };
        store.decks.push(deck);
        result.deckId = deck.id;
      }
      return deck;
    };
    const take = (deck, card) => {
      deck.cards = deck.cards.filter((c) => c !== card);
      if (deck.archivedCards) deck.archivedCards = deck.archivedCards.filter((c) => c !== card);
      touched.add(deck);
    };

    const present = new Set();
    for (const block of blocks) {
      if (!block.id || present.has(block.id)) continue;
      present.add(block.id);
      const source = { kind: 'notebook', notebookId, pageId, blockId: block.id, blockKind: block.kind, ...(block.fields ? { text: block.text } : {}) };
      const hit = found.get(block.id);
      if (!hit) {
        if (!block.card && !block.fields) continue;
        const card = normalizeCard({ ...(block.card ? this.ingestCardMedia(block.card) : block.fields), id: undefined, source, fsrs: undefined, stats: undefined });
        if (!card.prompt) continue;
        const deck = target();
        deck.cards.push(card);
        touched.add(deck);
        result.created += 1;
        continue;
      }
      const textChanged = block.fields && !sameText(hit.card, normalizeCard(block.fields));
      const moved = hit.card.source.notebookId !== notebookId;
      const sourceChanged = hit.card.source.pageId !== pageId || hit.card.source.text !== source.text;
      if (!textChanged && !moved && !sourceChanged && !hit.archived) continue;
      const next = textChanged
        ? normalizeCard({ ...hit.card, promptHtml: '', templateHtml: '', blanks: [], ...block.fields, id: hit.card.id, source, stats: hit.card.stats, fsrs: hit.card.fsrs })
        : { ...hit.card, source };
      delete next.archivedAt;
      // A card follows its block to another notebook; otherwise it stays where the user keeps it.
      const deck = moved ? target() : hit.deck;
      const at = hit.archived || deck !== hit.deck ? -1 : deck.cards.indexOf(hit.card);
      if (at >= 0) deck.cards[at] = next;
      else {
        take(hit.deck, hit.card);
        deck.cards.push(next);
      }
      touched.add(deck);
      if (hit.archived) result.restored += 1;
      else result.updated += 1;
    }

    if (!partial) {
      for (const [blockId, { deck, card, archived }] of found) {
        if (archived || present.has(blockId) || card.source.pageId !== pageId) continue;
        take(deck, card);
        deck.archivedCards = [...(deck.archivedCards || []), { ...card, archivedAt: nowIso }];
        result.archived += 1;
      }
    }

    if (touched.size) {
      for (const deck of touched) deck.updatedAt = nowIso;
      this._saveRaw(store);
    }
    return result;
  },
});
