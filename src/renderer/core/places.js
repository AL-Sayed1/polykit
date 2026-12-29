// Where the cards and rows of addons go on a PolyKit page. A page names the parts addons can stand next to with
// `data-place`; names are unique on that page, documented and never reused (Settings: SETTINGS_PLACES in
// shared/projectMeta.js). What several addons put at one spot stands in the order of their ids, whichever started
// first, so it is the same after every start. PolyKit's own parts stay where they are.
(function attachPolyKitPlaces(pkRoot) {
  const nameOf = (el) => el.dataset.place || el.querySelector?.('[data-place]')?.dataset.place || el.id;
  /** The addon of what stands at this spot already, or null for anything else. */
  const ownerAt = (el, at) => (el?.dataset?.placed === at ? el.dataset.addon : null);

  /** Puts `el`, which carries its addon in data-addon, right 'before' or 'after' `target`. */
  function beside(el, target, side) {
    const at = `${side} ${nameOf(target)}`;
    const own = el.dataset.addon;
    let spot = target;
    if (side === 'after') {
      for (let next = spot.nextElementSibling; ownerAt(next, at) !== null && ownerAt(next, at) <= own; next = next.nextElementSibling) spot = next;
      spot.after(el);
    } else {
      for (let prev = spot.previousElementSibling; ownerAt(prev, at) !== null && ownerAt(prev, at) > own; prev = prev.previousElementSibling) spot = prev;
      spot.before(el);
    }
    el.dataset.placed = at;
    return el;
  }

  /** Puts `el` at the end of `host`. */
  function last(el, host) {
    let next = null;
    for (let prev = host.lastElementChild; ownerAt(prev, 'end') !== null && ownerAt(prev, 'end') > el.dataset.addon; prev = prev.previousElementSibling) next = prev;
    host.insertBefore(el, next);
    el.dataset.placed = 'end';
    return el;
  }

  /** Puts `el` at the top of `host`, under its heading. An addon's newest comes first. */
  function first(el, host, heading) {
    let next = heading ? heading.nextElementSibling : host.firstElementChild;
    while (ownerAt(next, 'start') !== null && ownerAt(next, 'start') < el.dataset.addon) next = next.nextElementSibling;
    host.insertBefore(el, next);
    el.dataset.placed = 'start';
    return el;
  }

  const api = { nameOf, beside, last, first };
  pkRoot.PolyKitPlaces = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
