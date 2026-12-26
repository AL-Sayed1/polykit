'use strict';

// Cards from a list: one card per line, the front and the back with a separator between them, as spreadsheets, Quizlet
// and most flashcard sites copy or save it. Pure: no file access.
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_CARDS = 5000;
const MAX_SIDE = 5000;

const SEPARATORS = Object.freeze({ tab: '\t', semicolon: ';', comma: ',', dash: ' - ' });
const HEADERS = [['term', 'definition'], ['front', 'back'], ['question', 'answer'], ['word', 'meaning'], ['word', 'translation'], ['prompt', 'answer']];

/** Text from a file's bytes: UTF-8 or UTF-16 by its mark, UTF-8 without one, and Windows' own encoding, which Excel uses. */
function decodeText(bytes) {
  const buf = Buffer.from(bytes);
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

/** Where a quoted cell that opens at `i` ends: { text, next }, or null when the quote is only part of the text. */
function quotedCell(text, i, sep) {
  let out = '';
  for (let at = i + 1; at < text.length && at - i < MAX_SIDE * 2; at++) {
    if (text[at] !== '"') out += text[at];
    else if (text[at + 1] === '"') { out += '"'; at += 1; } else {
      const next = at + 1;
      return next >= text.length || text[next] === '\n' || text.startsWith(sep, next) ? { text: out, next } : null;
    }
  }
  return null;
}

/** The lines of a list as cells. A quoted cell may hold the separator and line breaks. */
function splitRows(text, sep) {
  const rows = [];
  let row = [];
  let cell = '';
  let start = true;
  const endCell = () => { row.push(cell); cell = ''; start = true; };
  const endRow = () => { endCell(); rows.push(row); row = []; };
  for (let i = 0; i < text.length;) {
    const quoted = start && text[i] === '"' && sep !== SEPARATORS.dash ? quotedCell(text, i, sep) : null;
    start = false;
    if (quoted) { cell = quoted.text; i = quoted.next; }
    if (i >= text.length) break;
    if (text[i] === '\n') { endRow(); i += 1; } else if (text.startsWith(sep, i)) { endCell(); i += sep.length; } else { cell += text[i]; i += 1; }
  }
  if (cell || row.length) endRow();
  return rows.filter((r) => r.some((c) => c.trim()));
}

/**
 * The separator that splits the most lines into exactly two (or, when none does, into more). Tab wins a tie, then the one
 * that comes first in the line.
 */
function detectSeparator(text) {
  const sample = text.slice(0, 200000);
  const found = Object.entries(SEPARATORS).map(([name, sep]) => {
    const split = splitRows(sample, sep).filter((r) => r.length > 1);
    const pairs = name === 'dash' ? split : split.filter((r) => r.length === 2);
    return { name, split: split.length, pairs: pairs.length, front: split.reduce((sum, r) => sum + r[0].length, 0) };
  }).filter((f) => f.split);
  found.sort((a, b) => b.pairs - a.pairs || b.split - a.split || (b.name === 'tab') - (a.name === 'tab') || a.front - b.front);
  return found[0]?.name || 'tab';
}

/**
 * separator: 'auto', 'tab', 'semicolon', 'comma' or 'dash'.
 * Returns { rows: [{ front, back, tags }], separator, skipped, tooMany }. skipped counts lines without two sides, or with one
 * that is too long; tooMany is true when there are more than MAX_CARDS.
 */
function parseCards(text, { separator = 'auto' } = {}) {
  const clean = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/ – /g, ' - ');
  const name = SEPARATORS[separator] ? separator : detectSeparator(clean);
  const sep = SEPARATORS[name];
  const lines = splitRows(clean, sep);
  const head = (lines[0] || []).map((c) => c.trim().toLowerCase());
  const hasHead = HEADERS.some(([a, b]) => head[0] === a && head[1] === b);
  if (hasHead) lines.shift();
  const tagsAt = hasHead ? head.indexOf('tags') : -1;
  const rows = [];
  let skipped = 0;
  for (const cells of lines) {
    const tags = tagsAt > 1 ? String(cells[tagsAt] || '').split(/[,;\s]+/).filter(Boolean) : [];
    const front = cells[0].trim();
    // More separators than one belong to the back, such as a comma in a definition.
    const back = cells.slice(1, tagsAt > 1 ? tagsAt : undefined).join(name === 'tab' ? '\n' : sep).trim();
    if (front && back && front.length <= MAX_SIDE && back.length <= MAX_SIDE) rows.push({ front, back, tags });
    else skipped += 1;
  }
  return { rows: rows.slice(0, MAX_CARDS), separator: name, skipped, tooMany: rows.length > MAX_CARDS };
}

const same = (text) => String(text || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

/** Flashcards for rows, without those a deck (or the list itself) already has: { cards, repeated }. */
function toCards(rows, existing = []) {
  const key = (front, back) => `${same(front)}\u001f${same(back)}`;
  const seen = new Set(existing.map((c) => key(c.prompt, c.answerText)));
  const cards = [];
  for (const { front, back, tags } of rows) {
    const k = key(front, back);
    if (seen.has(k)) continue;
    seen.add(k);
    cards.push({ type: 'flashcard', prompt: front, answerText: back, tags });
  }
  return { cards, repeated: rows.length - cards.length };
}

module.exports = { parseCards, toCards, decodeText, SEPARATORS, MAX_BYTES, MAX_CARDS, MAX_SIDE };
