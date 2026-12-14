(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PolyKitOrderKeys = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Order keys that sort as plain strings, so moving one item rewrites only that item.
  // A key never ends in the lowest digit, which keeps room before every key.
  const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  const LAST = DIGITS.length - 1;

  function midpoint(a, b) {
    if (b !== null) {
      let n = 0;
      while ((a[n] || DIGITS[0]) === b[n]) n += 1;
      if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
    }
    const low = a ? DIGITS.indexOf(a[0]) : 0;
    const high = b !== null ? DIGITS.indexOf(b[0]) : DIGITS.length;
    if (high - low > 1) return DIGITS[Math.round((low + high) / 2)];
    if (b !== null && b.length > 1) return b.slice(0, 1);
    return DIGITS[low] + midpoint(a.slice(1), null);
  }

  /** A key strictly between `a` and `b`; null means the start or the end of the list. */
  function keyBetween(a = null, b = null) {
    if (a !== null && b !== null && !(a < b)) throw new Error('keyBetween: a must sort before b');
    if (a === null && b === null) return 'V';
    if (b === null) {
      // Appending steps one digit at a time so keys stay short.
      const last = DIGITS.indexOf(a[a.length - 1]);
      return last < LAST ? a.slice(0, -1) + DIGITS[last + 1] : `${a}${DIGITS[1]}`;
    }
    return midpoint(a || '', b);
  }

  return { keyBetween };
});
