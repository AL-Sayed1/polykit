// The small "Made with PolyKit" credit on things students share, such as exported PDFs (UMD, pure).
// People can turn it off under Settings → General.
(function attachPolyKitMadeWith(global) {
  'use strict';

  const Meta = global.PolyKitProjectMeta || (typeof module !== 'undefined' && module.exports ? require('./projectMeta') : null);
  const URL = Meta?.REPO?.url || 'https://github.com/AL-Sayed1/polykit';
  const LABEL = Meta?.REPO?.slug || 'AL-Sayed1/polykit';
  const TEXT = 'Made with PolyKit';

  /** A quiet two-line credit for the end of a printed page: the words, then the link. */
  function creditElement(doc) {
    const line = doc.createElement('p');
    line.className = 'pk-made-with';
    const link = doc.createElement('a');
    link.href = URL;
    link.textContent = LABEL;
    line.append(TEXT, doc.createElement('br'), link);
    return line;
  }

  const api = { URL, LABEL, TEXT, creditElement };
  global.PolyKitMadeWith = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
