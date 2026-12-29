// The addon store's categories. PolyKit owns this short list, so the store stays tidy however many repositories people
// add: an addon that names another category is shown under Miscellaneous, and its own word becomes a tag, which search
// and the filter still find. UMD: renderer <script> + require().
(function attachPolyKitAddonCategories(global) {
  'use strict';

  const OTHER = 'Miscellaneous';
  /** In the order the store shows them. */
  const CATEGORIES = Object.freeze(['Courses', 'Study tools', 'Question types', 'Themes', OTHER]);

  /** Where an addon belongs: { category, tag }, `tag` being its own word when that is not a category here. */
  function place(name) {
    const word = String(name || '').trim();
    const known = CATEGORIES.find((c) => c.toLowerCase() === word.toLowerCase());
    return { category: known || OTHER, tag: known ? '' : word };
  }

  const api = { CATEGORIES, OTHER, place };
  global.PolyKitAddonCategories = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
