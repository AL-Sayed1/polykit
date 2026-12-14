// Spotlight's `tag:`: every tag used in notes and decks, and what carries the one typed.
(function attachSpotlightTagSearch(global) {
  'use strict';

  const MAX_ROWS = 40;
  const BADGES = { page: 'Note', journal: 'Journal', notebook: 'Notebook', deck: 'Deck' };

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function counts(items) {
    const decks = items.filter((i) => i.kind === 'deck').length;
    return [items.length - decks && plural(items.length - decks, 'note'), decks && plural(decks, 'deck')].filter(Boolean).join(' · ');
  }

  /**
   * Result rows for what follows `tag:`. The exact tag lists its notes and decks; other matching
   * tags are offered after it. `open(item)` opens a result and `fill(query)` rewrites the search.
   */
  function rows(index, query, { open, fill }) {
    const wanted = String(query || '').replace(/^#+/, '').normalize('NFKC').toLowerCase().trim();
    const matches = index.filter((t) => t.key.includes(wanted));
    const exact = matches.find((t) => t.key === wanted) || (wanted && matches.length === 1 ? matches[0] : null);
    const found = exact ? exact.items.map((item) => ({
      badge: BADGES[item.kind],
      label: item.title,
      sub: `#${exact.tag}`,
      action: () => open(item),
    })) : [];
    const others = matches.filter((t) => t !== exact)
      .sort((a, b) => Number(b.key.startsWith(wanted)) - Number(a.key.startsWith(wanted)))
      .map((t) => ({
        badge: 'Tag',
        label: `#${t.tag}`,
        sub: counts(t.items),
        keepOpen: true,
        action: () => fill(`tag:${t.tag}`),
      }));
    return [...found, ...others].slice(0, MAX_ROWS);
  }

  const api = { rows };
  global.PolyKitSpotlightTags = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
