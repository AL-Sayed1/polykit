'use strict';

const context = require('../content/context');

// Keeps note blocks and Study Hub cards together. The note file owns a card's text and the deck owns
// its FSRS history, linked by `pageId + blockId`. A journal day is a source too (`pageId` = date).
// A note is always saved first: a deck problem is reported in `sync.error`, never by losing text.
const { ConflictError } = require('../storage/revisionedFile');
const blocks = require('../../shared/notebookBlocks');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LOOSE_DECKS = { journal: 'Journal', unfiled: 'Unfiled notes' };

// Cards made from note text were not checked as cards, and are PolyKit's doing when the person was only typing.
const fromNote = (fn) => context.run({ checked: false, ...(context.current().origin === 'user' ? { origin: 'notes-sync' } : {}) }, fn);

function createNotebookCardSync({ notebookStore, studyDeckStore }) {
  const isJournal = (pageId) => DATE_RE.test(String(pageId));

  const read = (pageId) =>
    isJournal(pageId) ? notebookStore.readJournal({ date: pageId }) : notebookStore.readPage({ id: pageId });

  const write = (pageId, markdown, expectedRevision) =>
    isJournal(pageId)
      ? notebookStore.writeJournal({ date: pageId, markdown, expectedRevision })
      : notebookStore.writePage({ id: pageId, markdown, expectedRevision });

  /** Where a note's new cards go: the deck of its top-level notebook. */
  function targetOf(pageId) {
    const loose = (key) => ({
      notebookId: key,
      notebookKey: key,
      deckId: studyDeckStore.findNotebookDeck(key),
      deckTitle: LOOSE_DECKS[key],
      courseCode: 'GENERAL',
    });
    if (isJournal(pageId)) return loose('journal');
    const { root } = notebookStore.context({ id: pageId });
    if (!root) return loose('unfiled');
    return { notebookId: root.id, deckId: root.deckId || null, deckTitle: root.title, courseCode: root.courseCode || 'GENERAL' };
  }

  function run(pageId, list, { partial = false } = {}) {
    const target = targetOf(pageId);
    const result = fromNote(() => studyDeckStore.syncNotebookCards({ ...target, pageId, blocks: list, partial }));
    if (!target.notebookKey && result.deckId && result.deckId !== target.deckId) {
      notebookStore.updateNode({ id: target.notebookId, deckId: result.deckId });
    }
    return { ...result, deckTitle: target.deckTitle };
  }

  const blockList = (markdown) =>
    blocks.parse(markdown).blocks.map((b) => ({ id: b.id, kind: b.kind, text: b.text, fields: blocks.toCard(b) }));

  function safely(fn) {
    try {
      return fn();
    } catch (err) {
      return { error: err.message || String(err) };
    }
  }

  /** Ids on this note that another note still uses: this copy needs its own card. */
  function copiedIds(pageId, markdown) {
    const known = studyDeckStore.notebookCardSources();
    const copied = new Set();
    const others = new Map();
    for (const { id } of blocks.parse(markdown).blocks) {
      const source = id && known.get(id);
      if (!source || source.archived || source.pageId === pageId) continue;
      if (!others.has(source.pageId)) {
        others.set(source.pageId, safely(() => new Set(blocks.parse(read(source.pageId).markdown).blocks.map((b) => b.id))));
      }
      if (others.get(source.pageId).has?.(id)) copied.add(id);
    }
    return copied;
  }

  /** Anchors added, then the note written with `expectedRevision`, then its cards updated. */
  function save({ pageId, markdown, expectedRevision, activeLine = null }) {
    const text = String(markdown ?? '').replace(/\r\n?/g, '\n');
    const taken = safely(() => copiedIds(pageId, text));
    const prepared = blocks.ensureIds(text, { skipLine: activeLine, taken: taken instanceof Set ? taken : null });
    const written = write(pageId, prepared, expectedRevision);
    return { ...written, markdown: prepared, sync: safely(() => run(pageId, blockList(prepared))) };
  }

  /** Brings a note's cards up to date after it was changed outside `save` (capture, promotion, move). */
  function sync(pageId) {
    return safely(() => {
      const note = read(pageId);
      const prepared = blocks.ensureIds(note.markdown, { taken: copiedIds(pageId, note.markdown) });
      if (prepared !== note.markdown) write(pageId, prepared, note.revision);
      return run(pageId, blockList(prepared));
    });
  }

  const syncSubtree = (id) => safely(() => notebookStore.context({ id }).pageIds.map(sync));

  /** Called before trashing: the cards leave the queues until the note is restored. */
  const archiveSubtree = (id, preloadedPageIds = null) =>
    safely(() => (Array.isArray(preloadedPageIds) ? preloadedPageIds : notebookStore.context({ id }).pageIds).map((pageId) => run(pageId, [])));

  /** The new page first, so its blocks are re-pointed rather than archived with the journal's. */
  function afterPromote(date, pageId) {
    const page = sync(pageId);
    return { page, journal: sync(date) };
  }

  /**
   * After blocks were sent to a page. The page goes first, so moved cards are re-pointed to it and
   * copied lines get their own. `questions` are copied embeds: each gets a copy of its card.
   */
  function afterTransfer(sourceId, pageId, questions = []) {
    const copies = safely(() => {
      const cards = new Map(studyDeckStore.notebookCardsForPage(sourceId).map((c) => [c.blockId, c.card]));
      const list = questions.filter((q) => cards.has(q.from)).map((q) => ({ id: q.to, card: cards.get(q.from) }));
      return list.length ? restore(pageId, list) : 0;
    });
    return { copies, page: sync(pageId), journal: sync(sourceId) };
  }

  function renameNotebook(id) {
    return safely(() => {
      const { node } = notebookStore.context({ id });
      if (node.kind !== 'notebook' || !node.deckId || !studyDeckStore.getDeck(node.deckId)) return null;
      return studyDeckStore.editDeck(node.deckId, { action: 'rename', title: node.title });
    });
  }

  /**
   * A Study Hub edit of a note card: its block is rewritten and the card follows. Throws
   * `REVISION_CONFLICT` when the note no longer says what the card was built from.
   */
  function writeBack({ deckId, cardId, card }) {
    const current = studyDeckStore.getDeck(deckId)?.cards.find((c) => c.id === String(cardId));
    if (!current) throw new Error('Card not found');
    const { source } = current;
    if (source?.kind !== 'notebook' || source.blockKind === 'question') {
      return studyDeckStore.editDeck(deckId, { action: 'update_card', cardId, card: { ...card, source } });
    }
    const note = read(source.pageId);
    const block = blocks.parse(note.markdown).blocks.find((b) => b.id === source.blockId);
    if (!block || block.text !== source.text) {
      throw new ConflictError('The note changed since this card was synced. Open the note to edit it.', {
        pageId: source.pageId,
        actualRevision: note.revision,
      });
    }
    const edited = {
      ...current,
      ...card,
      prompt: card.prompt ?? card.front ?? current.prompt,
      answerText: card.answerText ?? card.answer_text ?? card.back ?? current.answerText,
    };
    const content = blocks.contentFromCard(edited, block.kind);
    const markdown = blocks.rewriteBlock(note.markdown, source.blockId, content);
    write(source.pageId, markdown, note.revision);
    // Fields the note cannot hold (explanation, image) stay on the card.
    studyDeckStore.editDeck(deckId, { action: 'update_card', cardId, card: { ...edited, source } });
    run(source.pageId, blockList(markdown));
    return studyDeckStore.getDeck(deckId);
  }

  /** A `???` question: the deck holds the card and the note only gets its anchor line. */
  function createEmbed({ pageId, card }) {
    const id = blocks.makeId();
    const result = run(pageId, [{ id, kind: 'question', fields: null, card }], { partial: true });
    if (!result.created) throw new Error('The question needs a prompt');
    return { blockId: id, line: blocks.embedLine(id), deckId: result.deckId };
  }

  /** Puts imported cards behind their blocks; `sync` then brings the written ones up to date. */
  function restore(pageId, list) {
    return run(pageId, list.map(({ id, card }) => ({ id, kind: 'question', fields: null, card })), { partial: true }).created;
  }

  function deckFor(pageId) {
    const { deckId } = targetOf(pageId);
    return deckId && studyDeckStore.getDeck(deckId) ? deckId : null;
  }

  return { save, sync, restore, syncSubtree, archiveSubtree, afterPromote, afterTransfer, renameNotebook, writeBack, createEmbed, deckFor };
}

module.exports = { createNotebookCardSync };
