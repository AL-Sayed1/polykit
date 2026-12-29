// The addon store's categories. PolyKit owns this short list, so the store stays tidy however many repositories people
// add: an addon that names another category is shown under Miscellaneous, and its own word becomes a tag, which search
// and the filter still find. UMD: renderer <script> + require().
(function attachPolyKitAddonCategories(global) {
  'use strict';

  const OTHER = 'Miscellaneous';
  /** In the order the store shows them. */
  const CATEGORIES = Object.freeze(['Courses', 'Study tools', 'Question types', 'Themes', OTHER]);

  /** Whether a tag only says one of the categories again, however it is written: "courses", "Theme", "study-tools". */
  const plain = (word) => String(word || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').replace(/s$/, '');
  /** Words the lists of older addons use for one of the categories. */
  const ALSO = Object.freeze({ LMS: 'Courses' });
  const repeats = (tag) => CATEGORIES.some((c) => plain(c) === plain(tag));

  /** Where an addon belongs: { category, tag }, `tag` being its own word when that is not a category here. */
  function place(name) {
    const word = String(name || '').trim();
    const known = CATEGORIES.find((c) => plain(c) === plain(word));
    const older = known ? '' : ALSO[Object.keys(ALSO).find((w) => plain(w) === plain(word))];
    return { category: known || older || OTHER, tag: known ? '' : word };
  }

  const api = { CATEGORIES, OTHER, place, repeats };
  global.PolyKitAddonCategories = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

// Which addons the store shows for what was typed and picked, and what its filter menu offers. A filter is
// { query, category, tags, source }; tags match however they are capitalised, since every maker writes their own.
(function attachPolyKitStoreFilter(pkRoot) {
  'use strict';

  const { CATEGORIES } = pkRoot.PolyKitAddonCategories || require('../../../shared/addonCategories');
  const NOTHING = Object.freeze({ query: '', category: '', tags: Object.freeze([]), source: '' });

  const low = (s) => String(s).toLowerCase();
  const wordsOf = (text) => low(text).split(/\s+/).filter(Boolean);
  const isOn = (tags, tag) => tags.some((t) => low(t) === low(tag));
  const some = (f) => Boolean(f.query || f.category || f.tags.length || f.source);

  /** Whether an addon has the category, the repository, every tag and every word typed. */
  function passes(a, f, nameOf) {
    if ((f.category && a.category !== f.category) || (f.source && a.source !== f.source) || !f.tags.every((t) => isOn(a.tags, t))) return false;
    const words = wordsOf(f.query);
    if (!words.length) return true;
    const text = low([a.name, a.summary, a.category, nameOf(a.source), ...a.tags, ...a.description].join(' '));
    return words.every((w) => text.includes(w));
  }

  /** The addons a filter leaves; those with the words in their name come first. `nameOf` names a repository. */
  function find(addons, f, nameOf = () => '') {
    const inName = (a) => wordsOf(f.query).every((w) => low(a.name).includes(w));
    return addons.filter((a) => passes(a, f, nameOf)).sort((a, b) => inName(b) - inName(a));
  }

  /**
   * What the menu offers on top of `f`: { categories, tags, sources }, each a list of { value, label, n, on } with how
   * many addons a choice leaves. One that leaves none is not offered, and a repository is only a choice among several.
   */
  function options(addons, f, repositories, nameOf = () => '') {
    const left = (change) => addons.filter((a) => passes(a, { ...f, ...change }, nameOf));
    const useful = (list) => list.filter((x) => x.n || x.on);
    const written = new Map(); // tag in lower case → every way it is written, once per addon
    for (const a of left({})) for (const t of a.tags) written.set(low(t), [...(written.get(low(t)) || []), t]);
    for (const t of f.tags) if (!written.has(low(t))) written.set(low(t), [t]);
    const times = (list, t) => list.filter((x) => x === t).length;
    const usual = (list) => [...new Set(list)].sort((a, b) => times(list, b) - times(list, a))[0];
    const sources = repositories.filter((r) => r.count);
    return {
      categories: useful(CATEGORIES.map((c) => ({ value: c, label: c, n: left({ category: c }).length, on: f.category === c }))),
      sources: sources.length < 2 ? [] : useful(sources.map((r) => ({ value: r.id, label: r.name, n: left({ source: r.id }).length, on: f.source === r.id }))),
      tags: [...written.values()].map((list) => ({ value: usual(list), label: usual(list), n: list.length, on: isOn(f.tags, list[0]) }))
        .sort((a, b) => b.on - a.on || b.n - a.n || a.label.localeCompare(b.label)),
    };
  }

  /** The tags with one more, or without it when it was on. */
  const toggleTag = (tags, tag) => (isOn(tags, tag) ? tags.filter((t) => low(t) !== low(tag)) : [...tags, tag]);

  const api = { NOTHING, some, find, options, toggleTag, wordsOf };
  pkRoot.PolyKitStoreFilter = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
