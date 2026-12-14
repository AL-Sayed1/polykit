// Shared HTML escaping (UMD: <script> in the renderer, require() in Node tests).
// Single source for the esc() helper used by app.js, features/*, and studyQuestionWidgets.js.
(function attachPolyKitEscape(global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const api = { esc, escAttr: esc };

  global.PolyKitEscape = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
