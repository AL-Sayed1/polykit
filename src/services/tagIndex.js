'use strict';

// One list of tags over notes and decks: `#tags` and frontmatter tags in pages and journal days,
// a notebook's tags and course code, and a deck's tags and course code. Case and a leading `#` do
// not matter.
const noteRefs = require('../shared/noteRefs');

const MAX_TAGS = 500;
const MAX_ITEMS = 100;

const tagKey = (tag) => noteRefs.fold(String(tag || '').replace(/^#+/, ''));

/** [{ tag, key, items: [{ kind: 'page'|'journal'|'notebook'|'deck', id, title }] }], by name. */
function buildTagIndex({ notes = [], decks = [] } = {}) {
  const index = new Map();
  const add = (tag, item) => {
    const key = tagKey(tag);
    if (!key) return;
    if (!index.has(key)) index.set(key, { tag: String(tag).replace(/^#+/, '').trim(), key, items: new Map() });
    const { items } = index.get(key);
    if (items.size < MAX_ITEMS) items.set(`${item.kind}:${item.id}`, item);
  };
  // Notes first: a tag shows as it was written there, not as a deck lowercases it.
  for (const { tags, ...item } of notes) for (const tag of tags) add(tag, item);
  for (const deck of decks) {
    const item = { kind: 'deck', id: deck.id, title: deck.title };
    if (deck.courseCode && deck.courseCode !== 'GENERAL') add(deck.courseCode, item);
    for (const tag of deck.tags || []) add(tag, item);
  }
  return [...index.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(0, MAX_TAGS)
    .map((entry) => ({ ...entry, items: [...entry.items.values()] }));
}

module.exports = { buildTagIndex, tagKey };
