'use strict';

// Catalogue entries for the content API (src/services/content/api.js), listed once and used by the main module, app
// scripts and MCP modules. See apiCatalog.js for what an entry is.

const SINCE = '3.1.0';

const CONTENT_TYPES = String.raw`
/** A note's place in the tree. */
interface NoteNode { id: string; kind: 'notebook' | 'page'; parentId: string | null; title: string; courseCode: string | null; updatedAt: string; /** Sorts it among its siblings, as text. PolyKit 4.4.0. */ order: string; /** The deck a notebook's cards go to. PolyKit 4.4.0. */ deckId: string | null }

/** A note page. revision changes with its text; send it back when you write. ext holds addons' own data, by addon id. */
interface Note { id: string; title: string; parentId: string | null; markdown: string; revision: string; updatedAt: string; tags: string[]; ext: { [addonId: string]: Json }; [key: string]: unknown }

/** A journal day. revision is null until the day is first written. */
interface JournalDay { date: string; markdown: string; revision: string | null; [key: string]: unknown }

interface NoteWriteResult { revision: string; saved: boolean; markdown: string }

/** A card as the content API gives it: no scheduling data. rev changes with every edit. */
interface ContentCard { id: string; type: string; prompt: string; answerText?: string; explanation?: string; data?: Json; rev: number; ext: { [addonId: string]: Json }; [key: string]: unknown }

/** A deck as the content API gives it. */
interface ContentDeck { id: string; title: string; courseCode: string; description: string; tags: string[]; priority: 'exam' | 'studying' | 'maintaining' | 'paused'; rev: number; ext: { [addonId: string]: Json }; cards: ContentCard[]; [key: string]: unknown }

/** How often a task repeats. days is for weeks, day (of the month) for months; both follow the due date when left out. PolyKit 4.2.0. */
interface TaskRepeat { every?: number; unit: 'day' | 'week' | 'month'; days?: ('SUN' | 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT')[]; day?: number; until?: string }

/** One line of a task's checklist: up to 50 lines of 200 characters. PolyKit 4.2.0. */
interface TaskStep { id?: string; text: string; done?: boolean }

/** A task as the content API gives it. Completing one with repeat creates its next one, with the same seriesId. */
interface ContentTask { id: string; title: string; notes: string; dueDate: string; dueTime: string; courseCode: string; priority: 'high' | 'normal' | 'low'; completed: boolean; repeat?: TaskRepeat; seriesId?: string; steps?: TaskStep[]; rev: number; ext: { [addonId: string]: Json }; [key: string]: unknown }

/** ext is YOUR addon's own value (any JSON up to 64 KB; null removes it); other addons' values are untouched. */
interface TaskInput { title?: string; notes?: string; dueDate?: string; dueTime?: string; courseCode?: string; priority?: 'high' | 'normal' | 'low'; completed?: boolean; isExam?: boolean; linkedDeckIds?: string[]; repeat?: TaskRepeat | null; steps?: TaskStep[]; /** The day to do it. This and the next three: PolyKit 4.4.0. */ planDate?: string; reminders?: TaskReminder[]; links?: TaskLink[]; coursework?: Task['coursework']; ext?: Json }

interface DeckInput { title?: string; courseCode?: string; description?: string; tags?: string[]; priority?: ContentDeck['priority']; ext?: Json }

/** Pictures are refs from attachments.add({ target: 'deck' }). answerImage (PolyKit 4.2.0) shows with the answer. fsrs is read only when the card is added. */
interface CardInput { type?: string; prompt?: string; promptImage?: string; promptImageAlt?: string; answerText?: string; answerImage?: string; answerImageAlt?: string; explanation?: string; data?: Json; fsrs?: CardProgress; ext?: Json; [key: string]: unknown }

/** Review progress a new card brings from another app that schedules cards (FSRS). state: 0 new, 1 learning, 2 review, 3 relearning. Dates are ISO strings. PolyKit 4.2.0. */
interface CardProgress { state: 0 | 1 | 2 | 3; due?: string; last_review?: string; stability?: number; difficulty?: number; reps?: number; lapses?: number }

/** How far one card is. fsrs is null for a card nobody has studied yet. PolyKit 4.4.0. */
interface CardProgressEntry { cardId: string; fsrs: (CardProgress & { elapsed_days?: number; scheduled_days?: number; learning_steps?: number }) | null; stats?: { reviews: number; easyCount: number; lastReviewedAt: string | null } }

/** Today: the cards per screen width, on a grid. i names one card, widget says what it is ('sticky-note', 'web-page', 'custom:<AI widget id>', 'addon:…'). PolyKit 4.4.0. */
interface TodayLayout { version: number; breakpoints: { [width: string]: Array<{ i: string; widget: string; x: number; y: number; w: number; h: number; config?: { [key: string]: Json } }> }; customWidgets?: string[]; [key: string]: unknown }

/** The class timetable. Times are "HHMM", days are three letters. PolyKit 4.4.0. */
interface Timetable { term?: string; termStart?: string; termEnd?: string; weeks?: { count: number; names?: string[]; start?: string }; holidays?: Array<{ from: string; to: string; name?: string; pausesWeeks?: boolean }>; courses: Array<{ id?: string; subject?: string; courseNumber?: string; title?: string; instructor?: string; meetings: Array<{ days: string[]; beginTime: string; endTime: string; room?: string; building?: string; weeks?: number[] }> }>; [key: string]: unknown }

/** What the document reader keeps about one document. file names its PDF (documents.readFile); material is what it was opened from. PolyKit 4.4.0. */
interface ReaderDocument { id: string; name: string; material: { [key: string]: Json } | null; file: string; page: number; pages: number; openedAt: string | null; highlights: Array<{ id: string; page: number; [key: string]: Json }>; revision: string }

/** A calendar the person imported (its events are kept) or subscribed to (url). PolyKit 4.4.0. */
interface ImportedCalendar { id: string; kind: 'file' | 'feed'; name: string; color?: string; enabled?: boolean; events?: Array<{ [key: string]: Json }>; url?: string }

interface ReviewEntry { deckId: string; cardId: string; rating: 1 | 2 | 3 | 4; reviewedAt: string; courseCode?: string; wasNew?: boolean }

/** One thing that changed. origin is 'user', 'mcp', 'addon:<id>', 'import', 'notes-sync', 'reminder' or 'system'. */
interface ChangeRecord {
  epoch: string;
  seq: number;
  at: string;
  entity: 'page' | 'notebook' | 'journal' | 'deck' | 'card' | 'task' | 'review' | 'exam' | 'progress' | 'today' | 'timetable' | 'document' | 'star' | 'calendar' | 'kip';
  kind: 'created' | 'updated' | 'deleted' | 'trashed' | 'restored' | 'moved';
  id: string;
  deckId?: string;
  type?: string;
  revision?: number | string;
  origin: string;
  /** True when the beforeSave checks ran before it was saved. Imports, note cards, removals and others are false. */
  checked: boolean;
  /** The item as it was, on deletions (left out when very large: beforeTruncated). */
  before?: any;
  beforeTruncated?: boolean;
}

interface SaveContext { origin: string }

/** item replaces what is saved; problems are shown to the person; refuse is obeyed only for writes that are not theirs. */
interface SaveCheck { item?: any; problems?: string[]; refuse?: boolean }
`;

const REVISION = 'Throws REVISION_CONFLICT (err.code) when the item changed since you read it: read it again, merge, and retry.';
const PROGRESS = 'A card with fsrs keeps that review progress (all of its fields, unless state is 0). Values that do not fit throw: a last_review in the future, stability outside 0.001 to 36500, difficulty outside 1 to 10. Reading a card never gives its progress.';
const AS = 'For keeping two copies of PolyKit alike, or putting an export back: both then mean the same item by the id. Throws ID_TAKEN (err.code) when that id is here already; err.trashed says it is in the trash, where restore brings it back.';
const EXT = 'ext takes YOUR value only; reading gives { "<addon id>": value } for every addon.';

/** [group, method, parameters, result, summary, more, writes] */
const MEMBERS = [
  ['notes', 'tree', '', 'NoteNode[]', 'Every notebook and page.', {}, false],
  ['notes', 'journalDays', '', 'string[]', 'The dates of the journal days that exist, newest first.', { since: '4.4.0' }, false],
  ['notes', 'read', 'id: string', 'Note', "One page with its markdown and revision.", {}, false],
  ['notes', 'readJournal', 'date?: string', 'JournalDay', "A journal day (YYYY-MM-DD; today when left out).", {}, false],
  ['notes', 'create', "spec: { title: string; kind?: 'page' | 'notebook'; parentId?: string | null; markdown?: string; courseCode?: string }", 'NoteNode', 'Creates a page or notebook. Card lines in the markdown sync to the Study Hub.', {}, true],
  ['notes', 'createAs', "id: string, spec: { title: string; kind?: 'page' | 'notebook'; parentId?: string | null; markdown?: string; courseCode?: string; order?: string; createdAt?: string }", 'NoteNode', 'Creates a page or notebook under the id it has in another copy of PolyKit.', { since: '4.4.0', details: `${AS} Create a notebook before the pages in it.` }, true],
  ['notes', 'write', 'id: string, change: { markdown: string; expectedRevision: string }', 'NoteWriteResult', "Replaces a page's markdown.", { details: `${REVISION} Keep the ^b-... anchors of card lines, or their study history is lost.` }, true],
  ['notes', 'writeJournal', 'date: string, change: { markdown: string; expectedRevision: string | null }', 'NoteWriteResult', 'Replaces a journal day (expectedRevision null for a day with no text yet).', { details: REVISION }, true],
  ['notes', 'update', 'id: string, change: { title?: string; parentId?: string | null; tags?: string[]; ext?: Json }', 'NoteNode', 'Renames or moves a note, or sets its tags or your ext. None of these changes the text or its revision.', { details: EXT }, true],
  ['notes', 'place', 'id: string, change: { order?: string; courseCode?: string | null; deckId?: string | null }', 'NoteNode', 'Sets where a note comes among its siblings (order, as notes.tree gives it), its course, and the deck a notebook\'s cards go to.', { since: '4.4.0' }, true],
  ['notes', 'materials', 'id: string', 'Array<{ [key: string]: Json }>', 'The documents and course files linked to a note, notebook or journal day (its date).', { since: '4.4.0' }, false],
  ['notes', 'setMaterials', 'id: string, materials: Array<{ [key: string]: Json }>', 'Array<{ [key: string]: Json }>', 'Replaces the list of documents and course files linked to a note, notebook or journal day.', { since: '4.4.0', details: 'Its text and its revision stay as they are.' }, true],
  ['notes', 'remove', 'id: string', '{ trashed: unknown }', 'Moves a note or notebook to the Notes trash, where the person can restore it for 30 days.', {}, true],
  ['notes', 'restore', 'id: string', 'NoteNode', 'Takes a note or notebook out of the trash, with what was trashed along with it and its cards.', { since: '4.4.0' }, true],
  ['decks', 'read', 'deckId: string', 'ContentDeck | null', 'One deck with its cards. List decks with study.decks().', {}, false],
  ['decks', 'create', 'spec: DeckInput & { title: string; cards?: CardInput[] }', 'ContentDeck', 'Creates a deck, with cards.', { details: `${EXT} ${PROGRESS}` }, true],
  ['decks', 'createAs', 'deckId: string, spec: DeckInput & { title: string; cards?: Array<CardInput & { id?: string }>; createdAt?: string; notebookKey?: \'journal\' | \'unfiled\' }', 'ContentDeck', 'Creates a deck under the id it has in another copy of PolyKit. Its cards keep theirs too.', { since: '4.4.0', details: `${AS} notebookKey makes it the deck for cards from the journal or from loose notes; there is one of each, so a second one throws ID_TAKEN.` }, true],
  ['decks', 'importCards', 'spec: { deckId?: string; title?: string; courseCode?: string; description?: string; tags?: string[]; createNew?: boolean; dedupe?: boolean; cards: CardInput[] }', '{ deck: ContentDeck; added: number; updated: number; skippedDuplicates: number; total: number }', 'Adds cards to a deck and leaves out questions it already has. Never removes a card.', { since: '4.0.0', details: 'With deckId, into that deck. Without it, into the deck with this title and courseCode, made when there is none (createNew: true always makes one). dedupe: false adds every card. A question already there takes on what the new copy knows better (updated) or is skipped. A picture card\'s drop zones may be given in picture pixels, as coords starting with "px:". ' + PROGRESS }, true],
  ['decks', 'update', 'deckId: string, patch: DeckInput, options: { expectedRevision: number }', 'ContentDeck', "Changes a deck's title, course, description, tags, priority or your ext.", { details: REVISION }, true],
  ['decks', 'remove', 'deckId: string', '{ trashed: number }', 'Moves a deck to the Study Hub trash, where the person can restore it for 30 days.', {}, true],
  ['decks', 'restore', 'deckId: string', 'ContentDeck', 'Takes a deck out of the trash, with its cards and their progress.', { since: '4.4.0' }, true],
  ['cards', 'read', 'deckId: string, cardId: string', 'ContentCard', 'One card.', {}, false],
  ['cards', 'create', 'deckId: string, card: CardInput', 'ContentCard', 'Adds a card to a deck.', { details: EXT }, true],
  ['cards', 'createAs', 'deckId: string, cardId: string, card: CardInput', 'ContentCard', 'Adds a card to a deck under the id it has in another copy of PolyKit.', { since: '4.4.0', details: AS }, true],
  ['cards', 'update', 'deckId: string, cardId: string, patch: CardInput, options: { expectedRevision: number }', 'ContentCard', 'Changes a card; its study history stays. A card made from a note is changed in the note.', { details: `${REVISION} ext: null removes your value.` }, true],
  ['cards', 'remove', 'deckId: string, cardId: string', '{ removed: number }', 'Deletes a card for good. The change record keeps a copy for 30 days. A card made from a note cannot be removed here.', {}, true],
  ['tasks', 'read', 'taskId: string', 'ContentTask | null', 'One task with its revision and ext.', {}, false],
  ['tasks', 'create', 'spec: TaskInput & { title: string }', 'ContentTask', 'Creates a task.', { details: EXT }, true],
  ['tasks', 'createAs', 'taskId: string, spec: TaskInput & { title: string; createdAt?: string; seriesId?: string; nextId?: string }', 'ContentTask', 'Creates a task under the id it has in another copy of PolyKit, done or not as completed says.', { since: '4.4.0', details: `${AS} seriesId and nextId say which repeating task it belongs to; tasks.update takes them too.` }, true],
  ['tasks', 'update', 'taskId: string, patch: TaskInput, options: { expectedRevision: number }', 'ContentTask', 'Changes a task.', { details: REVISION }, true],
  ['tasks', 'remove', 'taskId: string', '{ removed: number }', 'Deletes a task for good. The change record keeps a copy for 30 days.', {}, true],
  ['progress', 'read', 'deckId: string', 'CardProgressEntry[]', 'How far each card of a deck is: its FSRS schedule and counts.', { since: '4.4.0' }, false],
  ['progress', 'write', 'deckId: string, entries: CardProgressEntry[]', '{ updated: number }', 'Sets how far cards are (at most 5000 at once). fsrs: null starts a card over; cards you leave out stay as they are.', { since: '4.4.0', details: 'All entries are checked first: one that does not fit throws and nothing changes. It adds no review history and changes no card revision.' }, true],
  ['reviews', 'list', 'filter?: { since?: string; deckId?: string; limit?: number }', 'ReviewEntry[]', 'Review history, oldest first (up to 10000; 1000 by default).', {}, false],
  ['reviews', 'append', 'entries: ReviewEntry[]', '{ added: number }', 'Adds review history from elsewhere (at most 500 at once), for decks and cards that exist, dated no later than now. Only these fields are kept, and `added` counts what was kept: a full history drops added entries first. It does not reschedule any card.', {}, true],
  ['attachments', 'read', 'ref: string', '{ name: string; ext: string; bytes: Uint8Array } | null', 'A file a note links ("assets/<id>") or a deck picture ("<id>").', {}, false],
  ['attachments', 'add', "file: { name: string; bytes: Uint8Array; target?: 'notes' | 'deck' }", '{ ref: string; mime: string; bytes: number }', 'Stores a file and returns the reference to put in a note or card.', { details: 'Notes take pictures (10 MB), documents (50 MB) and audio: mp3, m4a, ogg, wav, webm (100 MB). Decks take pictures. The content must match the name.' }, true],
  ['documents', 'list', '', 'Array<{ id: string; revision: string; highlights: number; openedAt: string | null }>', 'Every document the reader has opened, with how many highlights it has.', { since: '4.4.0' }, false],
  ['documents', 'read', 'id: string', 'ReaderDocument | null', 'What the reader keeps about one document: its highlights and the page it is open at.', { since: '4.4.0' }, false],
  ['documents', 'write', 'id: string, value: { [key: string]: Json }, options: { expectedRevision: string | null }', '{ revision: string }', 'Adds or replaces what the reader keeps about a document. highlights is the whole list. An open reader shows it at once.', { since: '4.4.0', details: `${REVISION} Give expectedRevision null for a document that is not there yet. Keep its PDF first (addFile), and name it as file.` }, true],
  ['documents', 'readFile', 'name: string', 'Uint8Array | null', 'The PDF of a document, by its file name.', { since: '4.4.0' }, false],
  ['documents', 'hasFile', 'name: string', 'boolean', 'Whether that PDF is kept here.', { since: '4.4.0' }, false],
  ['documents', 'addFile', 'bytes: Uint8Array', '{ name: string }', 'Keeps a PDF (up to 200 MB) for the reader and returns the name to give as file.', { since: '4.4.0' }, true],
  ['exams', 'read', 'deckId: string', 'Array<{ [key: string]: Json }>', "The latest attempts at a deck's practice exam, newest first. PolyKit keeps three.", { since: '4.4.0' }, false],
  ['exams', 'write', 'deckId: string, attempts: Array<{ [key: string]: Json }>', '{ kept: number }', "Replaces a deck's practice exam attempts, as exams.read gives them. The newest three stay.", { since: '4.4.0' }, true],
  ['stars', 'list', '', 'string[]', 'Pinned assignments, newest first: "<platform>:<id>", with "@<account>" when it is known whose it is.', { since: '4.4.0' }, false],
  ['stars', 'set', 'pin: string, on?: boolean', '{ pinned: boolean }', 'Pins an assignment, or unpins it with on: false.', { since: '4.4.0' }, true],
  ['calendars', 'list', '', 'ImportedCalendar[]', 'The calendars the person imported or subscribed to. The address of a private calendar works like a key: do not show or send it anywhere the person did not ask for.', { since: '4.4.0' }, false],
  ['calendars', 'write', 'calendar: ImportedCalendar', 'ImportedCalendar', 'Adds or replaces a calendar, under the id it is given.', { since: '4.4.0' }, true],
  ['calendars', 'remove', 'id: string', '{ removed: number }', 'Removes a calendar.', { since: '4.4.0' }, true],
  ['calendar', 'events', 'range?: { start?: string; end?: string }', 'Array<{ title: string; startIso: string; endIso?: string; calendar: string; [key: string]: unknown }>', 'Events of imported calendar files, and of subscribed feeds as PolyKit last fetched them (read only; it does not go online). Events an LMS addon adds are not included. start and end are ISO dates.', {}, false],
  ['today', 'read', '', '{ layout: TodayLayout; revision: string | null; isDefault: boolean }', 'How the Today page is arranged. revision is null until the person changes it.', { since: '4.4.0' }, false],
  ['today', 'write', 'layout: TodayLayout, options: { expectedRevision: string | null }', '{ revision: string }', 'Arranges Today. An open Today page shows it at once, unless the person is arranging it: then theirs is saved over it.', { since: '4.4.0', details: REVISION }, true],
  ['today', 'readNote', 'id: string', '{ text: string; revision: string | null }', 'What a sticky note says. id is the i of its card.', { since: '4.4.0' }, false],
  ['today', 'writeNote', 'id: string, text: string, options: { expectedRevision: string | null }', '{ revision: string }', 'Replaces the text of a sticky note (20 KB).', { since: '4.4.0', details: REVISION }, true],
  ['today', 'removeNote', 'id: string', '{ removed: number }', 'Deletes the text of a sticky note. Its card stays until the layout changes.', { since: '4.4.0' }, true],
  ['today', 'widgets', '', 'Array<{ id: string; revision: string; package: { [key: string]: Json } }>', 'The AI widgets, as packages, without what the person approved.', { since: '4.4.0' }, false],
  ['today', 'writeWidget', 'id: string, widget: { [key: string]: Json }, options: { expectedRevision: string | null }', '{ id: string; revision: string; approved: boolean }', 'Adds or replaces an AI widget. It runs only after the person has looked at it and approved it on this computer.', { since: '4.4.0', details: `${REVISION} Write a widget before a layout that shows it.` }, true],
  ['today', 'removeWidget', 'id: string', '{ removed: number }', 'Deletes an AI widget, and its card leaves Today.', { since: '4.4.0' }, true],
  ['timetable', 'read', '', '{ schedule: Timetable | null; revision: string | null; shown: boolean }', 'The timetable the person typed in Settings. shown is false while an addon\'s timetable is in its place.', { since: '4.4.0' }, false],
  ['timetable', 'write', 'schedule: Timetable | null, options: { expectedRevision: string | null }', '{ revision: string | null }', 'Replaces the typed timetable; null clears it. A timetable an addon supplies stays on show. To supply one yourself, use schedule.set.', { since: '4.4.0', details: REVISION }, true],
  ['changes', 'cursor', '', 'string', 'Where the change log is now. Save it, then ask since(cursor) later.', {}, false],
  ['changes', 'since', 'cursor: string | null, options?: { entities?: string[]; limit?: number }', '{ changes: ChangeRecord[]; cursor: string; more: boolean }', 'What changed since a cursor, from every process. Records are kept 30 days.', { details: 'Throws CURSOR_EXPIRED (err.code) when the cursor is older than the log or from before a restored backup: read everything again and take a new cursor(). Keep your cursor in api.data.' }, false],
];

const ON_CHANGE = {
  notes: 'pages, notebooks and journal days',
  decks: 'decks',
  cards: 'cards',
  tasks: 'tasks',
  reviews: 'reviews and exam attempts',
  progress: 'how far cards are: a review, or progress an addon set or the person started over',
  today: 'the Today layout, sticky notes and AI widgets (type says which: layout, note or widget)',
  timetable: 'the typed timetable',
  documents: 'documents in the reader: highlights, and the page one is open at',
  exams: 'practice exam attempts',
  stars: 'pinned assignments',
  calendars: 'imported and subscribed calendars',
};
const ON_CHANGE_SINCE = { progress: '4.4.0', today: '4.4.0', timetable: '4.4.0', documents: '4.4.0', exams: '4.4.0', stars: '4.4.0', calendars: '4.4.0' };

const BEFORE_SAVE = {
  notes: ['{ }', 'a note is saved (item: { id, title?, markdown })', 'Text the person types in the editor is checked but never changed.'],
  decks: ['{ }', 'a deck is created or changed', ''],
  cards: ['{ types?: string[] }', 'a card is saved', 'types limits the check to those card types.'],
  tasks: ['{ }', 'a task is saved', ''],
};

const CHECK_DETAILS = 'fn(item, { origin }) may return { item, problems, refuse }, or nothing. Checks run in the desktop app, in addon id order, with 250 ms each and 1 s in all; one that throws or is late is skipped, and after 3 failures it is off until PolyKit restarts. refuse is ignored for the person\'s own saves (they see the problems as a warning). Imports, cards made from note text, bulk edits and the stand-alone MCP server save first: the desktop app checks them afterwards while it is open, and only shows the problems. Their change records say checked: false.';

/** The entries for one context: 'main', 'app' or 'mcp'. `M` is apiCatalog's entry maker. */
function contentEntries(context, M) {
  const root = context === 'mcp' ? 'opts' : 'api';
  const guide = context === 'mcp' ? 'guide/addon-mcp.md' : 'guide/addon-content.md';
  const out = [];
  for (const [group, method, params, result, summary, more, writes] of MEMBERS) {
    const promised = context === 'app' || writes;
    const details = [more.details, context === 'mcp' && writes ? `The running tool must not be read-only${method.startsWith('remove') ? ' and must be marked destructive' : ''}.` : ''].filter(Boolean).join(' ');
    out.push(M(`${root}.${group}.${method}`, `${method}(${params}): ${promised ? `Promise<${result}>` : result};`, summary, { since: more.since || SINCE, guide, ...(details ? { details } : {}) }));
  }
  if (context !== 'mcp') {
    for (const [group, what] of Object.entries(ON_CHANGE)) {
      out.push(M(`${root}.${group}.onChange`, 'onChange(fn: (change: ChangeRecord) => void): () => void;', `Runs fn for each change to ${what}, whoever made it (the person, an AI tool, an addon). Returns a function that stops listening.`, { since: ON_CHANGE_SINCE[group] || SINCE, guide }));
    }
  }
  if (context === 'main') {
    for (const [group, [filter, when, note]] of Object.entries(BEFORE_SAVE)) {
      out.push(M(`${root}.${group}.beforeSave`, `beforeSave(filter: ${filter === '{ }' ? 'object | null' : filter}, fn: (item: any, context: SaveContext) => SaveCheck | void | Promise<SaveCheck | void>): () => void;`, `Runs fn before ${when}. Returns a function that removes the check.`, { since: SINCE, guide, details: [note, CHECK_DETAILS].filter(Boolean).join(' ') }));
    }
  }
  return out;
}

module.exports = { contentEntries, CONTENT_TYPES };
