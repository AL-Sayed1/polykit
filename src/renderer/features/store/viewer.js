// An addon's pictures, large, one at a time: pages.js draws the box, this moves through it. The website's addon pages use
// it too. The arrows, the arrow keys, a swipe and a press on a picture go on; the cross and a press beside it leave.
(function attachPolyKitStoreViewer(pkRoot) {
  'use strict';

  /** Brings a box from `Pages.viewer` to life. `leave` closes it, whatever it stands in. */
  function wire(box, leave) {
    const track = box.querySelector('.pk-store-viewer-track');
    const count = track.children.length;
    let at = 0;
    let settled = 0;
    let byHand = false;

    function say(n) {
      at = n;
      box.querySelector('p').replaceChildren(...[track.children[n].querySelector('img').alt, count > 1 ? `${n + 1} of ${count}` : ''].map((text) => {
        const span = box.ownerDocument.createElement('span');
        span.textContent = text;
        return span;
      }));
    }
    const slide = (n, behavior) => track.scrollTo({ left: n * track.clientWidth, behavior });
    /** Opens at a picture. The box has to be on show already. */
    function show(n) {
      byHand = false;
      say(n);
      slide(n, 'instant');
    }
    /** After the last picture comes the first again, without running past all of them. */
    function step(by) {
      const to = (at + by + count) % count;
      const still = to !== at + by || matchMedia('(prefers-reduced-motion: reduce)').matches;
      say(to);
      byHand = false;
      slide(to, still ? 'instant' : 'smooth');
    }

    // Where a swipe comes to rest is the picture to name. Anything else has named its picture, so the row goes there.
    track.addEventListener('scroll', () => {
      clearTimeout(settled);
      settled = setTimeout(() => {
        const here = track.scrollLeft / track.clientWidth;
        if (!track.clientWidth) return;
        if (byHand) say(Math.round(here));
        else if (Math.abs(here - at) > 0.02) slide(at, 'instant');
      }, 80);
    }, { passive: true });
    for (const kind of ['pointerdown', 'touchstart', 'wheel']) track.addEventListener(kind, () => { byHand = true; }, { passive: true });
    new ResizeObserver(() => slide(at, 'instant')).observe(track);
    box.addEventListener('click', (e) => {
      const arrow = e.target.closest('[data-strip]');
      if (arrow) step(Number(arrow.dataset.strip));
      else if (e.target.localName === 'img' && count > 1) step(1);
      else if (!e.target.closest('p span')) leave();
    });
    return {
      show,
      get at() { return at; },
      /** Takes the arrow keys; says whether the key was one of them. */
      key(e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return false;
        if (count > 1) step(e.key === 'ArrowRight' ? 1 : -1);
        return true;
      },
    };
  }

  pkRoot.PolyKitStoreViewer = { wire };
})(window);
