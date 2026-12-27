// Shared by the pixel art sources: the warm palette and the desk every room is seen from.
// World coordinates are the ones room.js draws in: x -40..360, y -90..210, stored 40,90 further in.
const WARM = {
  k: '#170d0a', a: '#5a2010', b: '#8f3820', c: '#c04f2e', d: '#e0693f', e: '#f59a70', f: '#ffd0ab',
  p: '#5a390d', q: '#a66a1c', r: '#e5a23c', s: '#ffd98a', t: '#160c06', u: '#26160c', v: '#43280f', y: '#ffc45c', Y: '#fff0c0',
  m: '#1f130e', n: '#38231a', o: '#523427', w: '#76503a', j: '#9a6c4c', A: '#1d1518', B: '#2a1f22', C: '#3a2b2c', O: '#4a3836',
  N: '#121a36', M: '#22305a', L: '#43508a', K: '#7a86c0', g: '#2a5a44', G: '#4f9a63', H: '#97d47c',
  z: '#285f68', Z: '#58b2ba', X: '#a9e6e2', h: '#ff8470', x: '#d95a3e', W: '#fff6e0', S: '#8d7b74', D: '#2a2430', E: '#463c4a', F: '#70636f',
  1: '#4b2347', 2: '#8f3d52', 3: '#d9694f', 4: '#f7a65a', 7: '#40384c', 8: '#62566e', 9: '#91829a', 5: '#5b6f86', 6: '#8ea3b5',
};
const WORLD = { w: 400, h: 300 };
const AT = { x: 40, y: 90 };
const LEFT = -40;
const RIGHT = 360;
const DESK_Y = 128;

/** A rounded rectangle, one row at a time so its corners match Kip's. */
function rr(c, x, y, w, h, r, col) {
  for (let j = 0; j < h; j += 1) {
    const e = Math.min(j, h - 1 - j);
    const i = e >= r ? 0 : r - Math.round(Math.sqrt(r * r - (r - e - 0.5) ** 2));
    c.rect(x + i, y + j, w - 2 * i, 1, col);
  }
}

/** The desk Kip stands on: top boards, a front edge, and the drawers a tall card shows. */
function desk(c, { top = 'o', edge = 'j', edgeLow = 'w', seam = 'n', grain = 'w', front = 'n', frontDark = 'm', knob = 'r', metal = false } = {}) {
  const W = RIGHT - LEFT;
  c.rect(LEFT, DESK_Y, W, 44, top);
  c.hline(LEFT, DESK_Y, W, edge);
  c.hline(LEFT, DESK_Y + 1, W, edgeLow);
  if (metal) { // plates, not boards
    c.hline(LEFT, 150, W, seam); c.hline(LEFT, 151, W, grain);
    for (let x = LEFT; x < RIGHT; x += 100) { c.vline(x + 60, 130, 42, seam); c.vline(x + 61, 130, 42, grain); for (const [dx, y] of [[64, 133], [64, 146], [64, 154], [64, 168], [56, 133], [56, 146], [56, 154], [56, 168]]) { c.px(x + dx, y, seam); } }
  } else for (const y of [137, 148, 161]) c.hline(LEFT, y, W, seam);
  if (!metal) for (let x = LEFT; x < RIGHT; x += 80) {
    for (const [dx, y, h] of [[34, 130, 7], [74, 138, 10], [18, 149, 12], [58, 162, 10]]) c.vline(x + dx, y, h, seam);
    for (const [dx, y, n] of [[44, 133, 14], [6, 134, 18], [32, 143, 20], [62, 142, 8], [30, 154, 24], [4, 157, 10], [20, 167, 22]]) c.hline(x + dx, y, n, grain);
  }
  // the front edge
  c.rect(LEFT, 172, W, 7, edgeLow);
  c.hline(LEFT, 172, W, edge);
  c.hline(LEFT, 178, W, seam);
  c.rect(LEFT, 179, W, 31, front);
  c.hline(LEFT, 179, W, frontDark);
  c.hline(LEFT, 180, W, frontDark);
  for (let x = LEFT + 14; x < RIGHT; x += 96) {
    c.rect(x, 186, 82, 24, frontDark);
    c.rect(x + 1, 187, 80, 23, seam);
    c.hline(x + 2, 188, 78, top);
    c.vline(x + 2, 188, 22, top);
    c.rect(x + 34, 197, 14, 4, 'k');
    c.rect(x + 35, 197, 12, 2, knob);
  }
}
const WIDE = RIGHT - LEFT;
const TAU = Math.PI * 2;
