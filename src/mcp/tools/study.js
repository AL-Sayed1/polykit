'use strict';

const { z } = require('zod');
const { DESTRUCTIVE_WRITE_ANNOTATIONS } = require('../annotations');
const { VALID_TYPES, } = require('../../shared/questionTypes');
const { registerTool, describeActions } = require('../lib/actionTool');
const {
  buildCardInputSchema,
  parseStrictCardsOrThrow,
  parseStrictSingleCardOrThrow,
  buildCardTypeReferenceText,
  formatAddonTypeOneLiner,
} = require('../schemas/studyCards');

const TOOL_NAMES = Object.freeze(['polykit_study_decks']);

// Create freely, read and edit by id: there is no action that lists or searches decks.
const ACTIONS = {
  get: { required: ['deck_id'], optional: ['offset', 'limit'], note: 'one deck with its cards' },
  create: { required: ['title', 'cards'], optional: ['course_code', 'description'], note: 'a new deck; returns its id' },
  add_cards: { required: ['deck_id', 'cards'] },
  update_card: { required: ['deck_id', 'card_id', 'card'], note: '`card` is the complete replacement' },
  remove_cards: { required: ['deck_id', 'card_ids'] },
  rename: { required: ['deck_id'], atLeastOneOf: ['title', 'course_code', 'description'] },
  deduplicate: { required: ['deck_id'] },
  delete_deck: { required: ['deck_id'], note: '(destructive)' },
};

const HOW_TO_GET_ID = 'Ask the user to open the deck in PolyKit and press Copy ID in the Decks ribbon.';

const DESCRIPTION = [
  `Create, read and change the local PolyKit Study Hub flashcard and question decks (local data only). Supports all ${VALID_TYPES.size} question types.`,
  `\`create\` needs no id and returns \`deck.id\` for follow-up calls. Every other action needs the \`deck_id\` of that deck (one the user copied, or one \`create\` returned); there is no way to list or search decks. ${HOW_TO_GET_ID}`,
  'Inputs (snake_case): `action` (required), `deck_id` (`deck_...`), `title`, `course_code` (e.g. "IT6011"; create defaults to "GENERAL"), `description`, `cards` (non-empty array), `card_id`, `card`, `card_ids` (array), `offset` / `limit` (card paging for get, limit max 100).',
  `Actions (anything else is rejected with the expected parameters): ${describeActions(ACTIONS)}.`,
  'Results use camelCase: `{ success, deck }` or `{ success, result }`.',
  'STRICT CARD SCHEMA: every card field is exact snake_case; unknown or camelCase keys (e.g. `template_text`, `answerText`, `correctIndices`, `dropZones`) are rejected with the expected fields and a did_you_mean hint, never silently dropped.',
  'Per-type card reference (all types also accept optional prompt_html, prompt_image, prompt_image_alt, answer_image, answer_image_alt, explanation): ' + buildCardTypeReferenceText(),
  '`cloze` uses `blanks[]` ({ index, kind, answer, options?, accepted_answers?, tolerance? }); `gapselect` and `ddwtos` use `gaps[]` ({ index, group?, answer }) + `choices[]` (never `blanks`). Placeholder types put 1-based {{1}}, {{2}} markers in `template` (or `template_html`) matching those indexes.',
].join(' ');

const { checkSave } = require('../addonContent');

/** A stored card without its scheduling history. */
function publicCard(card) {
  const { fsrs, srs, history, stats, source, ...rest } = card;
  return rest;
}

const fromAi = (card) => ({ ...card, source: { kind: 'ai_mcp' } });

function register(server, ctx) {
  const { deps, stores } = ctx;
  const addonTypes = Array.isArray(ctx.addonQuestionTypes) ? ctx.addonQuestionTypes : [];
  const cardSchema = buildCardInputSchema(addonTypes);
  const toolDescription = addonTypes.length
    ? `${DESCRIPTION} Installed addon question types (pass their declared fields inside \`data\`): ${addonTypes.map(formatAddonTypeOneLiner).join('. ')}. Call polykit_schema_guide with topic "study_cards" for full field descriptions and examples.`
    : DESCRIPTION;

  // Desktop-only hook (R3): lets the embedded server tell the renderer that an MCP write changed the shared deck store.
  const notifyStudyChanged = (payload) => {
    try {
      deps.onStudyChanged?.(payload);
    } catch {
      // best-effort push; never fail the tool call
    }
  };

  /** Cards after addons' beforeSave checks (desktop app). */
  async function checked(cards, warnings) {
    const out = [];
    for (const card of cards) out.push(await checkSave(deps, 'card', card, warnings));
    return out;
  }

  async function run(args) {
    const warnings = [];
    const reply = (payload) => (warnings.length ? { ...payload, warnings } : payload);
    const { action, deck_id: deckId } = args;
    const store = stores.studyDeckStore();
    // One message for every id that is not a deck, whatever the action.
    const found = action === 'create' ? null : store.getDeck(deckId);
    if (action !== 'create' && !found) throw new Error(`Deck not found. ${HOW_TO_GET_ID}`);
    if (action === 'get') {
      const deck = found;
      const start = args.offset || 0;
      const cards = (deck.cards || []).slice(start, start + (args.limit || 50)).map(publicCard);
      const total = (deck.cards || []).length;
      return {
        success: true,
        deck: {
          id: deck.id,
          title: deck.title,
          courseCode: deck.courseCode,
          description: deck.description || '',
          cardCount: total,
          offset: start,
          nextOffset: start + cards.length < total ? start + cards.length : null,
          cards,
        },
      };
    }
    if (action === 'create') {
      const draft = await checkSave(deps, 'deck', { title: args.title, courseCode: args.course_code || 'GENERAL', description: args.description || '' }, warnings);
      const cards = await checked(parseStrictCardsOrThrow(args.cards, 'cards', addonTypes).map(fromAi), warnings);
      const deck = store.createDeck({ ...draft, cards });
      notifyStudyChanged({ action: 'create_deck', deckId: deck.id });
      return reply({ success: true, deck: { id: deck.id, title: deck.title, courseCode: deck.courseCode, cardCount: deck.cards.length } });
    }
    if (action === 'delete_deck') {
      // To the deck Trash, where the person can restore it for 30 days.
      store.trashDecks([deckId]);
      notifyStudyChanged({ action, deckId });
      return { success: true, result: { deleted: true, trashed: true, id: found.id, title: found.title } };
    }
    let cards;
    let card;
    if (action === 'add_cards') cards = await checked(parseStrictCardsOrThrow(args.cards, 'cards', addonTypes).map(fromAi), warnings);
    if (action === 'update_card') {
      card = fromAi(parseStrictSingleCardOrThrow(args.card, 'card', addonTypes));
      card = await checkSave(deps, 'card', { ...card, id: args.card_id }, warnings);
    }
    // A note card's text lives in its note: the edit is written there and the card stays linked to it.
    if (action === 'update_card' && found.cards?.find((c) => c.id === args.card_id)?.source?.kind === 'notebook') {
      const written = stores.cardSync().writeBack({ deckId, cardId: args.card_id, card });
      notifyStudyChanged({ action, deckId });
      return reply({ success: true, result: written });
    }
    const result = store.editDeck(deckId, {
      action,
      title: args.title,
      courseCode: args.course_code,
      description: args.description,
      cards,
      cardId: args.card_id,
      card,
      cardIds: args.card_ids,
    });
    notifyStudyChanged({ action, deckId });
    return reply({ success: true, result });
  }

  registerTool(server, {
    name: 'polykit_study_decks',
    description: toolDescription,
    actions: ACTIONS,
    shape: {
      deck_id: z.string().max(80).optional().describe('Study deck id (`deck_...`).'),
      title: z.string().max(200).optional().describe('Deck title (create, rename).'),
      course_code: z.string().max(80).optional().describe('Course code (create, rename).'),
      description: z.string().max(2000).optional().describe('Short deck description (create, rename).'),
      cards: z.array(cardSchema).min(1).optional().describe('Strictly validated cards (create, add_cards).'),
      card_id: z.string().max(80).optional().describe('Card to replace (update_card).'),
      card: cardSchema.optional().describe('Complete replacement card (update_card).'),
      card_ids: z.array(z.string().max(80)).min(1).optional().describe('Cards to remove (remove_cards).'),
      offset: z.number().int().min(0).optional().describe('First card to return (get).'),
      limit: z.number().int().min(1).max(100).optional().describe('Cards to return (get, default 50).'),
    },
    // `delete_deck` and `remove_cards` destroy data, so the whole tool stays destructive in Turbo Mode.
    annotations: DESTRUCTIVE_WRITE_ANNOTATIONS,
    run,
  });
}

module.exports = { register, TOOL_NAMES };
