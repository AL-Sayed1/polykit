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
