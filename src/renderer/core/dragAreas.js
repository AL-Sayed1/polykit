// The strips that move PolyKit's window: its toolbar and the top of the sidebar. There the system takes the mouse before
// the page hears of it, and it does not know what lies on top. So a strip lets go while something covers it, such as a
// game, a dialog or whatever an addon opens, and moves the window again as soon as it can be seen.
(function attachPolyKitDragAreas(global) {
  'use strict';

  const STRIPS = '.toolbar, .sidebar-top-bar';
  const PAUSE = 100; // ms between looks while the page keeps changing

  /** Whether something that takes the mouse lies over a strip, anywhere along it. */
  function isCovered(strip) {
    const doc = strip.ownerDocument;
    const r = strip.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const right = Math.min(r.right, doc.documentElement.clientWidth) - 8;
    for (let x = r.left + 8; x <= right; x += 40) {
      for (const part of [0.25, 0.75]) {
        const top = doc.elementFromPoint(x, r.top + r.height * part);
        if (top && !strip.contains(top) && !top.contains(strip)) return true;
      }
    }
    return false;
  }

  function watch(doc) {
    let due = 0;
    const look = () => {
      due = 0;
      for (const strip of doc.querySelectorAll(STRIPS)) strip.classList.toggle('is-covered', isCovered(strip));
    };
    const soon = () => { due ||= setTimeout(look, PAUSE); };
    new MutationObserver(soon).observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
    global.addEventListener('resize', soon);
    doc.addEventListener('transitionend', soon); // something that slid over it, or away
    doc.addEventListener('animationend', soon);
    look();
  }

  global.PolyKitDragAreas = { isCovered };
  watch(global.document);
})(window);
