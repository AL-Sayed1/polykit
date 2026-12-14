'use strict';

// What MCP tools have just changed, so the desktop app can say so (desktop Kip's bubble). The MCP server may
// be the one inside the app or a separate stdio process, so both leave a short note in
// <userData>/mcp_activity.json and the app watches that file. Notes hold a sentence about the user's own
// deck, widget or file: never tool input, file paths, URLs or credentials.
const path = require('path');
const { writeJsonAtomic, readJsonStrict } = require('./storage/atomicJson');

const FILE_NAME = 'mcp_activity.json';
const MAX_EVENTS = 20;

const short = (value) => {
  const text = String(value || '').replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/\s+/g, ' ').trim();
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
};
const named = (kind, title) => (short(title) ? `${kind} "${short(title)}"` : kind);
const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;
const event = (text, open, key) => ({ text, ...(open ? { open } : {}), ...(key ? { key } : {}) });

// `deckId` lets the app's activity feed open the deck that changed.
const onDeck = (note, deckId) => (note && deckId ? { ...note, deckId } : note);

function deckEdit(args, result = {}) {
  const title = result.title || result.deck?.title;
  const deck = named('deck', title);
  switch (args.action) {
    case 'add_cards': return event(`Added ${count(args.cards?.length || 0, 'card')} to your ${deck}.`, 'study');
    case 'update_card': return event(`A card in your ${deck} was updated.`, 'study');
    case 'remove_cards': return event(`Removed ${count(args.card_ids?.length || 0, 'card')} from your ${deck}.`, 'study');
    case 'rename': return event(`Your ${deck} has its new details.`, 'study');
    case 'deduplicate': return event(`Cleared ${count(result.removed || 0, 'duplicate card')} from your ${deck}.`, 'study');
    case 'delete_deck': return event(`Your ${deck} was deleted.`, 'study');
    default: return null;
  }
}

function widget(args, out) {
  if (!out.widget) return null;
  return out.widget.approved
    ? event(`Your ${named('widget', out.widget.title)} was updated.`, 'today')
    : event(`The ${named('widget', out.widget.title)} is waiting for your approval on Today.`, 'today');
}

function download(args, out) {
  if (args.action === 'download') {
    if (out.status === 'completed') return event(`Downloaded ${named('the file', out.filename)}.`);
    if (out.status === 'in_progress') return event('Your download is running in the background.');
  }
  // Polling a background download is how its completion is first seen.
  if (args.action === 'job_status' && out.status === 'completed' && out.kind !== 'read_material') {
    return event('Your downloads are done.', null, out.job_id);
  }
  return null;
}

// `ref` is the changed page or notebook id, so the desktop app can reload after a stdio server wrote it.
const note = (args, out) => {
  const item = out.page || out.notebook;
  if (!item) return null;
  const text = args.action === 'create_notebook'
    ? `A new ${named('notebook', item.title)} was added.`
    : args.action === 'create_page'
      ? `A new ${named('note', item.title)} was added.`
      : `Your ${named('note', item.title)} was updated.`;
  return { ...event(text, 'study'), ref: item.id };
};

// One entry per tool that changes something. Read-only tools and actions are not announced.
const DESCRIBE = {
  polykit_study_decks: (args, out) => {
    if (args.action !== 'create') return onDeck(deckEdit(args, out.result), args.action === 'delete_deck' ? null : args.deck_id);
    return out.deck && onDeck(event(`Your new ${named('deck', out.deck.title)} is ready with ${count(out.deck.cardCount || 0, 'card')}.`, 'study'), out.deck.id);
  },
  polykit_dashboard_widgets: widget,
  polykit_moodle_materials: download,
  polykit_notes_write: note,
};

/** The note for a finished tool call, or null when there is nothing to tell. `result` is the MCP result. */
function describeToolResult(name, args, result) {
  const describe = DESCRIBE[name];
  if (!describe || !result || result.isError) return null;
  try {
    const out = JSON.parse(result.content?.[0]?.text);
    if (!out || out.error || out.success === false) return null;
    return describe(args || {}, out) || null;
  } catch {
    return null;
  }
}

const activityPath = (dataDir) => path.join(dataDir, FILE_NAME);

function readActivityState(dataDir) {
  try {
    const data = readJsonStrict(activityPath(dataDir), { fallback: null });
    return {
      events: data && Array.isArray(data.events) ? data.events : [],
      lastRequestAt: data && Number.isFinite(Number(data.lastRequestAt)) ? Number(data.lastRequestAt) : null,
    };
  } catch {
    return { events: [], lastRequestAt: null };
  }
}

function readActivity(dataDir) {
  return readActivityState(dataDir).events;
}

function readHeartbeat(dataDir) {
  return readActivityState(dataDir).lastRequestAt;
}

/** Updates only the last-request timestamp (called on read-only tool calls too, without creating an event). */
function touchHeartbeat(dataDir, now = Date.now) {
  const { events } = readActivityState(dataDir);
  writeJsonAtomic(activityPath(dataDir), { version: 1, lastRequestAt: now(), events });
}

/** Appends a note. A note whose `key` is already there (the same download job) is not repeated. */
function recordActivity(dataDir, note, now = Date.now) {
  const { events } = readActivityState(dataDir);
  if (note.key && events.some((e) => e.key === note.key)) return false;
  const seq = events.reduce((max, e) => Math.max(max, Number(e.seq) || 0), 0) + 1;
  const ts = now();
  writeJsonAtomic(activityPath(dataDir), { version: 1, lastRequestAt: ts, events: [...events, { ...note, seq, at: ts }].slice(-MAX_EVENTS) });
  return true;
}

module.exports = { describeToolResult, readActivity, readHeartbeat, touchHeartbeat, recordActivity, FILE_NAME, MAX_EVENTS };
