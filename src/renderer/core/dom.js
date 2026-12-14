// Renderer DOM helpers (UMD). `$` mirrors app.js's historical `$ = (id) => getElementById(id)`.
(function attachPolyKitDom(global) {
  'use strict';

  const doc = () => (typeof document !== 'undefined' ? document : null);

  function $(id) {
    const d = doc();
    return d ? d.getElementById(id) : null;
  }

  function qs(selector, root) {
    const scope = root || doc();
    return scope ? scope.querySelector(selector) : null;
  }

  function qsa(selector, root) {
    const scope = root || doc();
    return scope ? Array.from(scope.querySelectorAll(selector)) : [];
  }

  /** addEventListener wrapper; pass { signal } (AbortController) to make listeners disposable. */
  function on(el, ev, fn, opts) {
    if (!el || typeof el.addEventListener !== 'function') return () => {};
    el.addEventListener(ev, fn, opts);
    return () => el.removeEventListener(ev, fn, opts);
  }

  const api = { $, qs, qsa, on };

  global.PolyKitDom = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
