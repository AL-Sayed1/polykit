// Kit, the kit fox who lives on Kip's desk: sandy coat, enormous ears, cream bib and a brush with a dark tip.
// Half his face is written and mirrored. room.js lays kit_blink over him now and then.
const COAT = {
  B: '#e3a057', b: '#bf7638', d: '#8a4a26', W: '#fff6e0', l: '#f8cf90', C: '#fff0d6', c: '#e6c49a', i: '#e39a84', I: '#b5604f', T: '#33262a', t: '#594448', k: 'k',
  e: '#4a2417', a: '#b8692c', p: '#f0a98a',
};
/** Paints rows of COAT keys at x, y, then the same rows mirrored on the other side. */
function halves(c, x, y, rows) {
  rows.trim().split('\n').map((r) => r.trim()).forEach((row, j) => [...row].forEach((key, i) => {
    if (key === '.') return;
    c.px(x + i, y + j, COAT[key]);
    c.px(x + row.length * 2 - 1 - i, y + j, COAT[key]);
  }));
}
const KIT_EARS = `
  .b...........
  .bBb.........
  .lBBb........
  .lBIBb.......
  .lBIIBb......
  .lBIIIBb.....
  .lBiIIIBb....
  ..lBiIIIBb...
  ..lBiiIIIBb..
  ..lBCiiIIBb..
  ..lBCCiiIIBb.
  ...lBCCiiIBb.
  ...lBCCCiiBBB
  ....lBCCCiBll
`;
const KIT_FACE = `
  ....lBBCCBBll
  ...lBBBBBBBlB
  ...BBBBBBBBBb
  ..lBBBBBBBBBb
`;
const EYES_OPEN = `
  ..BBBeeeBBBBB
  ..BBBeeeBBBBB
  .lBBBeeeBBBBC
  .CCBBaaaBBBCC
  CCCCpBBBBBCCC
`;
const EYES_SHUT = `
  ..BBBBBBBBBBB
  ..BBBBBBBBBBB
  .lBBeBBBeBBBC
  .CCBBeeeBBBCC
  CCCCpBBBBBCCC
`;
const KIT_MUZZLE = `
  .CCCCCCCCCCkk
  ..cCCCCCCCCkk
  ....cCCCCCCCk
  ......cCCCkkC
  ........cccCC
`;
function kitHead(c, x, y, { asleep = false } = {}) {
  halves(c, x, y, KIT_EARS);
  halves(c, x, y + 14, KIT_FACE);
  halves(c, x, y + 18, (asleep ? EYES_SHUT : EYES_OPEN));
  if (!asleep) for (const ex of [5, 18]) c.px(x + ex, y + 19, COAT.W); // the same glint in both eyes
  halves(c, x, y + 23, KIT_MUZZLE);
}
/** His brush along a curve: round fur, a lit side, and a ragged change to the dark tip. */
function brush(c, points, tipFrom) {
  const each = (fn) => {
    for (let i = 0; i < points.length - 1; i += 1) {
      for (let q = 0; q < 1; q += 0.1) {
        const [p, n] = [points[i], points[i + 1]];
        fn(p[0] + (n[0] - p[0]) * q, p[1] + (n[1] - p[1]) * q, p[2] + (n[2] - p[2]) * q, (i + q) / (points.length - 1));
      }
    }
  };
  each((x, y, r, u) => c.circ(Math.round(x), Math.round(y), Math.round(r), u > tipFrom ? COAT.T : COAT.b));
  each((x, y, r, u) => r > 2 && c.circ(Math.round(x - 1), Math.round(y - 1), Math.round(r - 1.4), u > tipFrom + 0.04 ? COAT.T : COAT.B));
  each((x, y, r, u) => r > 3 && c.circ(Math.round(x - 2), Math.round(y - 1), Math.max(0, Math.round(r - 3.6)), u > tipFrom + 0.1 ? COAT.t : COAT.l));
}
const KIT_BODY = `
  ....bBBCCCCCC
  ....bBBBCCCCC
  ...bBBBBCCCCC
  ...bBBBBBCCCC
  ..bBBBBBBBCCC
  ..bBBBBBBBBBC
  .bBBBBbBBBBBd
  .bBBBbBBBBBBd
  .bBBBbBBBBBBd
  .bBBBbBBBBBbd
  .bBBBbTTTTTtd
  .bbBBbTTTTTTd
  ..TTTbTTTTTTk
`;
for (let f = 0; f < 4; f += 1) {
  sprite(`kit_sit_${f}`, { w: 46, h: 44, outline: 'k' }, (c) => {
    const s = [0, 1, 2, 1][f];
    brush(c, [[20, 38, 3], [28, 38, 4], [35, 35, 5.6], [38 + s * 0.4, 28, 6], [38 + s, 21, 5], [36 + s, 14, 2.8], [33 + s, 9, 0.6]], 0.62);
    halves(c, 1, 30, KIT_BODY);
    kitHead(c, 1, 2);
  });
}
sprite('kit_blink', { w: 48, h: 46 }, (c) => halves(c, 2, 21, EYES_SHUT));
for (let f = 0; f < 2; f += 1) {
  sprite(`kit_nap_${f}`, { w: 46, h: 31, outline: 'k' }, (c) => {
    // a loaf of fox, his chin on his own tail
    c.ellipse(30, 22 - f * 0.6, 13, 8 + f * 0.6, COAT.b);
    c.ellipse(29, 21 - f * 0.6, 12, 7 + f * 0.6, COAT.B);
    c.ellipse(28, 17 - f, 8, 2, COAT.l);
    c.rect(20, 25, 23, 5, COAT.B);
    c.ellipse(35, 25, 6, 5, COAT.b);
    c.ellipse(34, 25, 6, 5, COAT.B);
    kitHead(c, 1, 0, { asleep: true });
    brush(c, [[42, 26, 2], [36, 28, 2.6], [27, 28, 2.8], [18, 28, 2.6], [10, 28, 2], [6, 27, 0.6]], 0.6);
  });
}
