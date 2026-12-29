// A still of the pixel Kip for pages that greet with him (Help's tips, the welcome card, the addon store): the same
// drawing as in his room, in the look he wears now. One art pixel is one CSS pixel, so size him with the box around him.
(function (root) {
  'use strict';

  const HAT_ROOM = 16; // above his antennas, for what he may wear

  /** A canvas of Kip with one of his faces (kip/faces.js). `plain` draws him as everyone first meets him. */
  function portrait(face = 'smile', { plain = false } = {}) {
    const { Kip, FLOOR } = root.PolyKitKipSprite;
    const { G, canvas } = root.PolyKitKipPixel;
    const { faceFor } = root.PolyKitKipFaces;
    const el = canvas(104, FLOOR + HAT_ROOM + 3);
    el.className = 'pk-kip-art';
    el.setAttribute('aria-hidden', 'true');
    const kip = new Kip({ channels: root.PolyKitKipChannels });
    if (!plain) kip.dress(root.PolyKitKipLevels.loadKipCustomization(Number(root.PolyKitCompanionStorage?.get('level')) || 1));
    kip.base = kip.expr = kip.shown = faceFor(face);
    const g = new G(el.getContext('2d'));
    kip.drawScreen();
    kip.blitScreen(g, 0, kip.drawBody(g, 0, HAT_ROOM));
    return el;
  }

  const api = { portrait };
  root.PolyKitKipPortrait = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
