'use strict';

const path = require('path');
const { z } = require('zod');
const { readCustomToolchainIds } = require('../../services/codeRunner/settingsStore');
const { DESTRUCTIVE_WRITE_ANNOTATIONS } = require('../annotations');
const { VALID_TYPES, CORE_MOODLE_TYPE_COUNT } = require('../../shared/questionTypes');
const { registerTool, describeActions } = require('../lib/actionTool');
const {
  buildCardInputSchema,
  parseStrictCardsOrThrow,
  parseStrictSingleCardOrThrow,
  buildCardTypeReferenceText,
  formatAddonTypeOneLiner,
  setCustomLanguageIdsProvider,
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
  `Create, read and change the local PolyKit Study Hub flashcard and question decks (never touches Moodle). Supports all ${VALID_TYPES.size} question types (${CORE_MOODLE_TYPE_COUNT} Moodle core types + CodeRunner programming questions).`,
  `\`create\` needs no id and returns \`deck.id\` for follow-up calls. Every other action needs the \`deck_id\` of that deck (one the user copied, or one \`create\` returned); there is no way to list or search decks. ${HOW_TO_GET_ID}`,
  'Inputs (snake_case): `action` (required), `deck_id` (`deck_...`), `title`, `course_code` (e.g. "IT6011"; create defaults to "GENERAL"), `description`, `cards` (non-empty array), `card_id`, `card`, `card_ids` (array), `offset` / `limit` (card paging for get, limit max 100).',
  `Actions (anything else is rejected with the expected parameters): ${describeActions(ACTIONS)}.`,
  'Results use camelCase: `{ success, deck }` or `{ success, result }`.',
  'STRICT CARD SCHEMA: every card field is exact snake_case; unknown or camelCase keys (e.g. `template_text`, `answerText`, `correctIndices`, `dropZones`) are rejected with the expected fields and a did_you_mean hint, never silently dropped.',
  'Per-type card reference (all types also accept optional prompt_html, prompt_image, prompt_image_alt, explanation): ' + buildCardTypeReferenceText(),
  '`cloze` uses `blanks[]` ({ index, kind, answer, options?, accepted_answers?, tolerance? }); `gapselect` and `ddwtos` use `gaps[]` ({ index, group?, answer }) + `choices[]` (never `blanks`). Placeholder types put 1-based {{1}}, {{2}} markers in `template` (or `template_html`) matching those indexes.',
  '`coderunner` uses `language` (python3, nodejs, java, c, cpp, csharp, go, rust, … or a custom toolchain id) + `test_cases[]` ({ code?, stdin?, expected, hidden?, mark?, use_as_example? }). Creating a card never runs code. Call polykit_schema_guide with topic "study_cards" for examples.',
].join(' ');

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
  // Read-only: custom CodeRunner toolchain ids (Settings → Code Runner) are valid `language` values. MCP never
  // writes these settings and never runs code.
  setCustomLanguageIdsProvider(() => readCustomToolchainIds(deps.dataDir || path.dirname(stores.studyDeckStore().filePath)));

  // Desktop-only hook (R3): lets the embedded server tell the renderer that an MCP write changed the shared deck store.
  const notifyStudyChanged = (payload) => {
    try {
      deps.onStudyChanged?.(payload);
    } catch {
      // best-effort push; never fail the tool call
    }
  };

  function run(args) {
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
      const cards = parseStrictCardsOrThrow(args.cards, 'cards', addonTypes).map(fromAi);
      const deck = store.createDeck({ title: args.title, courseCode: args.course_code || 'GENERAL', description: args.description || '', cards });
      notifyStudyChanged({ action: 'create_deck', deckId: deck.id });
      return { success: true, deck: { id: deck.id, title: deck.title, courseCode: deck.courseCode, cardCount: deck.cards.length } };
    }
    const result = store.editDeck(deckId, {
      action,
      title: args.title,
      courseCode: args.course_code,
      description: args.description,
      cards: action === 'add_cards' ? parseStrictCardsOrThrow(args.cards, 'cards', addonTypes).map(fromAi) : undefined,
      cardId: args.card_id,
      card: action === 'update_card' ? fromAi(parseStrictSingleCardOrThrow(args.card, 'card', addonTypes)) : undefined,
      cardIds: args.card_ids,
    });
    notifyStudyChanged({ action, deckId });
    return { success: true, result };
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
