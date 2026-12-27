// The other places Kip's desk can be. Windows are holes: room.js draws the moving view behind them.


// ---------------------------------------------------------------- the night train
// Four windows, 120 apart. Each has 18 px of wall beside it, so a pillar never touches a frame.
pal(WARM);
const PANES = [-58, 62, 182, 302];
const PANE = { w: 92, top: 14, h: 76 };
scene('room_train', { ...WORLD }, layer('all', AT, (c) => {
  c.rect(LEFT, -90, WIDE, 220, 'g');
  for (let x = LEFT; x < RIGHT; x += 6) c.vline(x, -20, 116, '#24503c');
  // ceiling, its long lamp, and the luggage rack
  c.rect(LEFT, -90, WIDE, 68, 'o'); for (let y = -84; y < -30; y += 9) { c.hline(LEFT, y, WIDE, 'n'); c.hline(LEFT, y + 1, WIDE, 'w'); }
  rr(c, 30, -60, 260, 13, 6, 'k'); rr(c, 31, -59, 258, 11, 5, 'r'); rr(c, 33, -57, 254, 7, 3, 'Y'); c.hline(40, -56, 240, 'W');
  c.rect(LEFT, -24, WIDE, 3, 'w'); c.hline(LEFT, -24, WIDE, 's'); c.hline(LEFT, -21, WIDE, 'k');
  for (const [x, w, h, body, dark, light] of [[-22, 46, 17, 'c', 'b', 'e'], [34, 30, 12, 'z', 'g', 'Z'], [92, 40, 15, 'w', 'o', 'j'], [146, 24, 19, 'r', 'q', 's'], [196, 52, 16, 'L', 'M', 'K'], [262, 34, 13, 'd', 'b', 'f'], [308, 44, 18, 'w', 'o', 'j']]) {
    rr(c, x - 1, 0 - h - 1, w + 2, h + 2, 3, 'k'); rr(c, x, 0 - h, w, h, 2, body); c.hline(x + 2, 0 - h, w - 4, light); c.rect(x + 1, -3, w - 2, 2, dark);
    for (const q of [6, w - 9]) { c.rect(x + q, 0 - h, 3, h, dark); c.rect(x + q, 0 - (h >> 1), 3, 2, 's'); }
    c.rect(x + (w >> 1) - 5, 0 - h - 3, 10, 3, 'k'); c.hline(x + (w >> 1) - 4, 0 - h - 2, 8, dark);
  }
  c.hline(LEFT, 1, WIDE, 's'); c.hline(LEFT, 2, WIDE, 'r'); c.hline(LEFT, 3, WIDE, 'q'); c.hline(LEFT, 4, WIDE, 'k');
  for (let x = LEFT + 2; x < RIGHT; x += 6) { c.vline(x, -9, 10, 'q'); } c.hline(LEFT, -9, WIDE, 'r');
  // panelling under the windows
  c.rect(LEFT, 98, WIDE, 30, 'o'); c.hline(LEFT, 97, WIDE, 's'); c.hline(LEFT, 98, WIDE, 'r'); c.hline(LEFT, 99, WIDE, 'k');
  for (let x = LEFT; x < RIGHT; x += 34) { c.rect(x, 104, 28, 19, 'n'); c.hline(x, 104, 28, 'k'); c.vline(x, 104, 19, 'k'); c.hline(x, 122, 28, 'w'); }
  c.rect(LEFT, 126, WIDE, 2, 'k');
  for (const x of PANES) {
    rr(c, x - 5, PANE.top - 5, PANE.w + 10, PANE.h + 10, 9, 'k'); rr(c, x - 4, PANE.top - 4, PANE.w + 8, PANE.h + 8, 8, 'r'); c.hline(x + 4, PANE.top - 4, PANE.w - 8, 's'); c.vline(x - 4, PANE.top + 4, PANE.h - 8, 's'); c.vline(x + PANE.w + 3, PANE.top + 4, PANE.h - 8, 'q'); c.hline(x + 4, PANE.top + PANE.h + 3, PANE.w - 8, 'q');
    rr(c, x - 1, PANE.top - 1, PANE.w + 2, PANE.h + 2, 6, 'p'); rr(c, x, PANE.top, PANE.w, PANE.h, 5, '_');
  }
  // pillars: one in the middle of every gap, with two pixels of wall to spare on each side
  for (const x of PANES) {
    const p = x + PANE.w + 9;
    c.rect(p, 5, 10, 92, 'k'); c.rect(p + 1, 5, 8, 92, 'c'); c.vline(p + 2, 5, 92, 'e'); c.vline(p + 3, 5, 92, 'd'); c.vline(p + 7, 5, 92, 'b'); c.vline(p + 8, 5, 92, 'a');
    for (const y of [5, 93]) { c.rect(p - 1, y, 12, 4, 'k'); c.rect(p, y, 10, 3, 'r'); c.hline(p, y, 10, 's'); }
    c.rect(p + 1, 44, 8, 9, 'k'); c.circ(p + 5, 48, 3, 'y'); c.circ(p + 5, 48, 2, 'Y'); c.hline(p + 2, 53, 6, 'q');
  }
  desk(c);
}));
// The hills and trees repeat every `w` pixels, so they can scroll forever. outside.js tints them for the hour.
scene('train_hills', { w: 256, h: 44 }, (c) => {
  for (let x = 0; x < 256; x += 1) {
    const a = x / 256 * TAU; const far = 26 + Math.round(Math.sin(a * 2) * 7 + Math.sin(a * 5 + 1) * 4 + Math.sin(a * 11) * 1.5);
    c.vline(x, 44 - far, far, 'L'); if (far > 32) c.vline(x, 44 - far, 2, 'K');
    const near = 14 + Math.round(Math.sin(a * 3 + 2) * 4 + Math.sin(a * 7) * 2); c.vline(x, 44 - near, near, 'z'); c.px(x, 44 - near, 'Z');
  }
  for (const [x, y] of [[40, 33], [47, 35], [44, 38], [52, 36], [150, 34], [158, 36], [154, 39], [214, 37]]) { c.rect(x, y, 2, 2, 'y'); c.px(x, y, 'Y'); }
});
scene('train_trees', { w: 240, h: 62 }, (c) => {
  for (let x = 0; x < 240; x += 1) { const a = x / 240 * TAU; const h = 9 + Math.round(Math.sin(a * 2) * 2 + Math.sin(a * 5) * 1.5); c.vline(x, 62 - h, h, 'N'); c.px(x, 62 - h, 'g'); }
  const fir = (x, base, s) => { for (const [o, w] of [[0, 5], [8, 8], [16, 11], [25, 13]]) { c.poly([x - w * s, base - (46 - o - 12) * s, x, base - (46 - o) * s, x + w * s, base - (46 - o - 12) * s], 'k'); c.line(x, base - (45 - o) * s, x - w * s + 2, base - (46 - o - 12) * s, 'N'); } c.rect(x - 1, base - 10, 3, 14, 'k'); };
  for (const [x, s] of [[16, 1.1], [34, 0.75], [52, 0.95], [96, 1.15], [112, 0.8], [150, 0.7], [164, 1], [184, 1.2], [205, 0.85], [224, 0.7]]) fir(x, 56, s);
  c.rect(70, 44, 14, 15, 'k'); c.poly([67, 44, 77, 35, 87, 44], 'k'); c.rect(73, 47, 4, 4, 'y'); c.rect(79, 47, 3, 4, 'r'); c.rect(82, 34, 3, 6, 'k');
});

// ---------------------------------------------------------------- the skies over the train and the rooftop
// One for each "Out of the window", from y -90 down to the parapet. outside.js adds what moves.
pal({ ...WARM, T: '#33183b', U: '#5d2a55', V: '#a8465c', I: '#f3c07a', P: '#241230', Q: '#ffe0a8', R: '#d3eef0', i: '#3d8f9c' });
const sky = (name, draw) => scene(`sky_${name}`, { w: 400, h: 192 }, draw);
const stars = (c, n, h, colours) => { for (let i = 0; i < n; i += 1) c.px((i * 71 + (i * i) % 23) % 400, (i * 37 + (i * i) % 11) % h, i % 11 === 0 ? colours[0] : colours[1 + (i % 2)]); };
/** A cloud with a flat bottom, made of puffs [dx, r]. */
const cloud = (c, x, y, puffs, body, shade) => {
  for (const [dx, r] of puffs) c.circ(x + dx, y - (r >> 1), r, shade);
  for (const [dx, r] of puffs) c.circ(x + dx - 1, y - (r >> 1) - 2, r - 1, body);
};
const BIG = [[-22, 7], [-10, 11], [4, 14], [18, 10], [29, 6]]; const MID = [[-13, 6], [-2, 10], [11, 7]]; const SMALL = [[-6, 4], [2, 6], [9, 4]];
sky('day', (c) => {
  c.grad(0, 0, 400, 192, 'iZZZXXR', 'v', 0.9);
  c.circ(302, 98, 15, 'X'); c.circ(302, 98, 13, 'Y'); c.circ(302, 98, 9, 'W');
  for (const [x, y, k] of [[66, 60, BIG], [196, 30, MID], [250, 84, MID], [352, 52, BIG], [120, 112, MID], [18, 126, SMALL], [214, 128, SMALL], [330, 134, BIG], [150, 74, SMALL], [300, 20, SMALL]]) cloud(c, x, y, k, 'W', 'R');
});
sky('sunset', (c) => {
  c.grad(0, 0, 400, 192, 'PT1U2V34I', 'v', 0.9);
  for (let i = 0; i < 70; i += 1) c.px((i * 83) % 400, 2 + (i * 37) % 62, i % 5 ? '9' : 'W');
  c.circ(272, 146, 17, 'I'); c.circ(272, 146, 14, 'Q'); c.circ(272, 146, 10, 'W');
  for (const [x, y, w] of [[50, 124, 60], [76, 127, 84], [220, 136, 76], [246, 139, 96], [100, 148, 70], [290, 150, 66], [10, 104, 70], [322, 114, 60], [150, 98, 54]]) { c.hline(x, y, w, y > 130 ? '4' : '3'); c.hline(x + 8, y + 1, w - 22, y > 130 ? 'I' : 'V'); c.hline(x + 14, y - 1, w - 34, y > 130 ? '3' : 'V'); }
});
sky('night', (c) => {
  c.grad(0, 0, 400, 192, 'NNNNMML', 'v', 0.9); stars(c, 230, 150, 'WKL');
  c.circ(290, 104, 13, 'M'); c.circ(290, 104, 12, 'Y'); c.circ(287, 101, 7, 'W'); c.circ(294, 109, 2, 's'); c.circ(285, 110, 1, 's'); c.circ(296, 99, 1, 's'); c.px(290, 95, 's');
  for (const [x, y, w] of [[120, 120, 32], [222, 134, 44], [326, 124, 26], [36, 138, 38], [270, 118, 24]]) { c.hline(x, y, w, 'L'); c.hline(x + 5, y + 1, w - 3, 'K'); c.hline(x - 3, y + 2, w - 6, 'L'); }
});
sky('meteor', (c) => {
  c.grad(0, 0, 400, 192, 'NNNNNMML', 'v', 0.9);
  // the river of stars, thick in the middle
  for (let i = 0; i < 1500; i += 1) { const t = (i * 137) % 460; const off = (((i * 53) % 61) - 30) * (((i * 29) % 10) / 10); const x = Math.round(t - 20 + off * 0.5); const y = Math.round(172 - t * 0.38 + off); if (x >= 0 && x < 400 && y >= 0 && y < 176) c.px(x, y, i % 17 === 0 ? 'W' : i % 5 === 0 ? 'K' : i % 3 ? 'M' : 'L'); }
  stars(c, 260, 160, 'WKL');
});
sky('skyline', (c) => {
  c.grad(0, 0, 400, 192, 'NNNM1U2', 'v', 0.9); stars(c, 60, 70, 'KLL');
  const tower = (x, w, h, wall, edge, k) => { c.rect(x, 192 - h, w, h, wall); c.hline(x, 192 - h, w, edge); c.vline(x, 192 - h, h, edge); for (let j = 4; j < h - 2; j += 4) for (let q = 2; q < w - 2; q += 3) if ((x * 3 + j * 5 + q * 7) % k) c.rect(x + q, 192 - h + j, 1, 2, (x + j + q) % 9 ? 'y' : 'Z'); };
  for (let x = 0, i = 0; x < 400; i += 1) { const w = 13 + (i * 5) % 9; tower(x, w, 62 + (i * 31) % 58, 'M', 'L', 3); if (i % 3 === 1) { const top = 192 - 62 - ((i * 31) % 58); c.vline(x + (w >> 1), top - 12, 12, 'L'); c.px(x + (w >> 1), top - 13, 'h'); } x += w + (i * 3) % 5; }
  for (let x = -4, i = 2; x < 400; i += 1) { const w = 15 + (i * 7) % 10; tower(x, w, 44 + (i * 17) % 34, 'N', 'M', 5); x += w + 2 + (i * 5) % 6; }
});
sky('rain', (c) => {
  c.grad(0, 0, 400, 192, 'NMM5566', 'v', 0.9);
  for (const [x, y, k] of [[20, 34, BIG], [78, 26, BIG], [140, 38, BIG], [204, 24, BIG], [262, 36, BIG], [322, 28, BIG], [384, 36, BIG]]) cloud(c, x, y, k.map(([d, r]) => [d * 1.3 | 0, r + 7]), 'M', 'N');
  for (const [x, y, k] of [[48, 78, BIG], [150, 92, BIG], [244, 80, BIG], [346, 94, BIG], [100, 116, MID], [292, 120, MID]]) cloud(c, x, y, k, 'L', 'M');
});
sky('snow', (c) => {
  c.grad(0, 0, 400, 192, 'NML5566', 'v', 0.9);
  for (const [x, y, k] of [[30, 60, BIG], [116, 44, BIG], [210, 66, BIG], [306, 48, BIG], [380, 70, BIG], [70, 100, MID], [170, 106, MID], [266, 102, BIG], [348, 114, MID]]) cloud(c, x, y, k, '6', '5');
});
sky('aurora', (c) => {
  c.grad(0, 0, 400, 192, 'NNNNNMz', 'v', 0.9); stars(c, 200, 140, 'WKL');
  const peak = (x, h, w) => { c.poly([x - w, 192, x, 192 - h, x + w, 192], 'M'); c.poly([x, 192 - h, x + w, 192, x + (w >> 2), 192], 'N'); c.poly([x - (w >> 2), 192 - Math.round(h * 0.75), x, 192 - h, x + (w >> 2), 192 - Math.round(h * 0.75), x + 2, 192 - Math.round(h * 0.68)], '6'); c.line(x, 192 - h, x - (w >> 2), 192 - Math.round(h * 0.75), 'W'); };
  for (const [x, h, w] of [[30, 58, 60], [100, 74, 66], [176, 54, 58], [244, 80, 74], [318, 62, 60], [384, 72, 66]]) peak(x, h, w);
});

// ---------------------------------------------------------------- the rooftop
// The city, and the lights in its windows, are layers of their own: outside.js tints the one and keeps the other lit.
const TOWN = { w: 400, h: 68 };
const TOWN_AT = { x: 40, y: -40 };
const blocks = (each) => { for (let x = LEFT, i = 0; x < RIGHT; i += 1) { const w = 18 + (i * 7) % 15; each(x, w, 20 + (i * 23) % 37, i); x += w + (i % 3 === 0 ? 3 : 0); } };
scene('roof_city', TOWN, layer('all', TOWN_AT, (c) => {
  for (let x = LEFT, i = 0; x < RIGHT; i += 1) { const w = 9 + (i * 5) % 11; const h = 18 + (i * 17) % 27; c.rect(x, 104 - h, w, h + 4, 'V'); c.hline(x, 104 - h, w, '3'); if (i % 4 === 1) c.vline(x + (w >> 1), 104 - h - 7, 7, 'V'); x += w; }
  blocks((x, w, h, i) => { c.rect(x, 108 - h, w, h, i % 2 ? '1' : 'T'); c.hline(x, 108 - h, w, 'U'); c.vline(x, 108 - h, h, 'U'); });
}));
scene('roof_lights', TOWN, layer('all', TOWN_AT, (c) => {
  blocks((x, w, h, i) => { for (let j = 5; j < h - 4; j += 6) for (let q = 3; q < w - 3; q += 5) if ((i * 5 + j + q * 3) % 7 < 4) c.rect(x + q, 108 - h + j, 2, 3, (i + j + q) % 5 ? 'y' : 'Z'); });
}));
scene('room_roof', { ...WORLD }, layer('all', AT, (c) => {
  // the water tower
  for (const x of [22, 36, 50]) c.line(x, 98, x + (36 - x) * 0.2, 46, 'P', 2);
  c.line(22, 78, 50, 66, 'P'); c.line(50, 78, 24, 66, 'P'); c.rect(18, 20, 37, 30, 'P'); c.rect(20, 21, 32, 28, 'n'); for (let x = 22; x < 52; x += 5) c.vline(x, 21, 28, 'P'); c.vline(48, 21, 28, 'V'); c.vline(49, 21, 28, 'V'); c.hline(19, 29, 35, 'P'); c.hline(19, 41, 35, 'P'); c.poly([15, 21, 36, 6, 58, 21], 'P'); c.line(37, 7, 54, 19, 'V');
  // the parapet
  c.rect(LEFT, 98, WIDE, 30, 'a'); for (let y = 0; y < 5; y += 1) for (let x = LEFT - (y % 2) * 8; x < RIGHT; x += 16) { const px0 = Math.max(LEFT, x); c.rect(px0, 103 + y * 5, 15 - (px0 - x), 4, (x * 3 + y * 7) % 5 ? 'b' : 'c'); c.hline(px0, 103 + y * 5, 15 - (px0 - x), 'c'); }
  c.rect(LEFT, 95, WIDE, 7, 'k'); c.rect(LEFT, 95, WIDE, 5, '8'); c.hline(LEFT, 95, WIDE, '9'); c.hline(LEFT, 99, WIDE, '7'); for (let x = LEFT + 30; x < RIGHT; x += 58) c.vline(x, 96, 4, '7');
  c.rect(LEFT, 126, WIDE, 2, 'k');
  // the poles the lights hang from
  for (const x of [2, 316]) { c.rect(x - 1, -6, 5, 104, 'k'); c.rect(x, -5, 3, 102, 'o'); c.vline(x, -5, 102, 'j'); c.circ(x + 1, -7, 3, 'k'); c.circ(x + 1, -7, 2, 'r'); }
  desk(c, { top: 'w', edge: 's', edgeLow: 'j', seam: 'o', grain: 'j', front: 'o', frontDark: 'n' });
}));

// ---------------------------------------------------------------- the submarine
pal({ ...WARM, i: '#0b1d24', l: '#12303a', I: '#1c4450', J: '#2c616c', P: '#478791', Q: '#7bb3b4', T: '#06222e', U: '#0a3a4a', V: '#13586a', R: '#1f7f8c' });
const HOLES = [[62, 40, 38], [252, 40, 38]];
scene('room_sub', { ...WORLD }, layer('all', AT, (c) => {
  c.rect(LEFT, -90, WIDE, 220, 'I');
  for (let x = LEFT; x < RIGHT; x += 80) { c.vline(x, -90, 218, 'l'); c.vline(x + 1, -90, 218, 'J'); for (let y = -84; y < 126; y += 10) { c.rect(x + 4, y, 2, 2, 'P'); c.px(x + 5, y + 1, 'l'); c.rect(x + 75, y, 2, 2, 'P'); c.px(x + 76, y + 1, 'l'); } }
  for (const y of [-34, 98]) { c.rect(LEFT, y, WIDE, 5, 'J'); c.hline(LEFT, y, WIDE, 'P'); c.hline(LEFT, y + 5, WIDE, 'i'); for (let x = LEFT + 6; x < RIGHT; x += 12) { c.px(x, y + 2, 'Q'); c.px(x + 1, y + 3, 'l'); } }
  // pipes along the ceiling, one with a wheel
  const pipe = (y, h, body, hi, lo) => { c.rect(LEFT, y - 1, WIDE, h + 2, 'k'); c.rect(LEFT, y, WIDE, h, body); c.hline(LEFT, y + 1, WIDE, hi); c.hline(LEFT, y + h - 1, WIDE, lo); for (let x = LEFT + 24; x < RIGHT; x += 92) { c.rect(x - 1, y - 2, 9, h + 4, 'k'); c.rect(x, y - 1, 7, h + 2, body); c.vline(x + 1, y - 1, h + 2, hi); c.vline(x + 5, y - 1, h + 2, lo); } };
  pipe(-76, 9, 'q', 's', 'p'); pipe(-60, 6, 'c', 'e', 'a'); pipe(-48, 7, 'P', 'Q', 'l');
  // two gauges and the periscope between the portholes
  for (const [x, y, a] of [[128, 14, 0.7], [186, 14, -0.5]]) { c.circ(x, y, 12, 'k'); c.circ(x, y, 11, 'q'); c.circ(x, y, 10, 'r'); c.circ(x, y, 8, 'W'); for (const t of [-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4]) c.px(Math.round(x + Math.sin(t) * 7), Math.round(y - Math.cos(t) * 7), t > 1 ? 'x' : 'S'); c.line(x, y, Math.round(x + Math.sin(a) * 6), Math.round(y - Math.cos(a) * 6), 'x'); c.px(x, y, 'k'); c.rect(x - 2, y + 12, 5, 16, 'k'); c.rect(x - 1, y + 12, 3, 16, 'q'); c.vline(x - 1, y + 12, 16, 's'); }
  c.rect(149, -90, 17, 66, 'k'); c.rect(151, -90, 13, 65, 'P'); c.vline(153, -90, 65, 'Q'); c.vline(162, -90, 65, 'J'); c.rect(146, -24, 23, 20, 'k'); c.rect(147, -23, 21, 18, 'P'); c.hline(147, -23, 21, 'Q'); c.rect(151, -18, 13, 8, 'k'); c.rect(153, -16, 4, 4, 'R'); c.rect(159, -16, 4, 4, 'R'); c.px(153, -16, 'W'); c.px(159, -16, 'W'); for (const x of [136, 169]) { c.rect(x, -16, 10, 5, 'k'); c.rect(x + 1, -15, 8, 3, 'r'); }
  for (const [x, y, r] of HOLES) {
    c.circ(x, y, r + 8, 'i'); c.circ(x, y, r + 7, 'q'); c.circ(x - 1, y - 1, r + 6, 's'); c.circ(x, y, r + 6, 'r'); c.circ(x, y, r + 2, 'p'); c.circ(x, y, r + 1, 'k');
    for (let i = 0; i < 12; i += 1) { const a = i / 12 * TAU; const bx = Math.round(x + Math.cos(a) * (r + 4)); const by = Math.round(y + Math.sin(a) * (r + 4)); c.rect(bx - 1, by - 1, 3, 3, 'p'); c.rect(bx - 1, by - 1, 2, 2, 's'); }
    c.circ(x, y, r, '_');
  }
  // a red wheel, far left, for wide cards
  c.circ(-22, 60, 14, 'k'); c.circ(-22, 60, 13, 'x'); c.circ(-22, 60, 10, 'k'); c.circ(-22, 60, 9, 'I'); c.line(-34, 60, -10, 60, 'x', 3); c.line(-22, 48, -22, 72, 'x', 3); c.circ(-22, 60, 3, 'r');
  for (let x = LEFT; x < RIGHT; x += 40) { c.rect(x + 3, 107, 34, 16, 'l'); c.hline(x + 3, 107, 34, 'i'); c.hline(x + 3, 122, 34, 'J'); for (const [dx, k] of [[8, 'H'], [14, 'r'], [20, 'x']]) if ((x / 40) % 2 === 0) { c.rect(x + dx, 113, 3, 3, k); c.px(x + dx, 113, 'W'); } }
  c.rect(LEFT, 126, WIDE, 2, 'k');
  desk(c, { top: '#33565c', edge: 'Q', edgeLow: 'P', seam: 'l', grain: '#416a70', front: 'l', frontDark: 'i', knob: 'r', metal: true });
}));
scene('sub_sea', { w: 400, h: 90 }, (c) => {
  c.grad(0, 0, 400, 90, 'RVVUUT', 'v', 0.9);
  for (const x of [60, 96, 124, 246, 286, 318]) { for (let j = 0; j < 60; j += 1) if (j % 3) { c.hline(x - Math.round(j * 0.45), j, 7 - (j >> 4), j < 26 ? 'R' : 'V'); } }
  for (let x = 0; x < 400; x += 1) { const h = 12 + Math.round(Math.sin(x / 23) * 6 + Math.sin(x / 9) * 3); c.vline(x, 90 - h, h, 'T'); c.px(x, 90 - h, 'U'); }
  for (const [x, h, k] of [[70, 24, 'h'], [130, 18, 'x'], [262, 22, 'h'], [310, 19, 'x']]) { c.line(x, 86, x, 86 - h, k, 2); c.line(x, 82 - (h >> 1), x - 6, 78 - h + 4, k, 2); c.line(x, 80 - (h >> 1), x + 7, 76 - h + 5, k, 2); c.line(x - 6, 78 - h + 4, x - 7, 72 - h + 6, k, 2); }
});

// ---------------------------------------------------------------- a window seat in orbit
pal({ ...WARM, i: '#22252f', l: '#343946', I: '#4c5365', J: '#6d768c', P: '#98a2b8', Q: '#c6cede', R: '#e9eef7', T: '#0a2c5e', U: '#14508f', V: '#2b82bd' });
const PORT = { x: 14, y: -2, w: 292, h: 92 };
scene('room_orbit', { ...WORLD }, layer('all', AT, (c) => {
  c.rect(LEFT, -90, WIDE, 220, 'J');
  c.rect(LEFT, -90, WIDE, 60, 'I'); for (let x = LEFT; x < RIGHT; x += 50) { rr(c, x + 2, -84, 46, 48, 4, 'l'); rr(c, x + 3, -83, 44, 46, 4, 'J'); c.hline(x + 7, -83, 36, 'P'); c.rect(x + 10, -74, 30, 4, 'l'); c.rect(x + 10, -66, 30, 4, 'l'); if (((x + 40) / 50) % 3 === 1) { c.rect(x + 10, -56, 8, 8, 'x'); c.hline(x + 10, -56, 8, 'h'); } }
  c.rect(LEFT, -30, WIDE, 9, 'P'); c.hline(LEFT, -30, WIDE, 'R'); c.hline(LEFT, -22, WIDE, 'i'); for (let x = LEFT + 8; x < RIGHT; x += 26) { rr(c, x, -28, 18, 4, 1, 'R'); }
  c.rect(LEFT, -21, WIDE, 118, 'P'); for (let x = LEFT; x < RIGHT; x += 4) c.px(x, -19, 'J');
  // consoles either side of the window
  for (const x of [-38, 314]) { rr(c, x, -10, 40, 58, 4, 'l'); rr(c, x + 2, -8, 36, 22, 3, 'i'); for (let i = 0; i < 6; i += 1) c.hline(x + 6, -4 + i * 3, 10 + (i * 11) % 18, i % 2 ? 'H' : 'Z'); for (let j = 0; j < 3; j += 1) for (let i = 0; i < 6; i += 1) { c.rect(x + 5 + i * 5, 20 + j * 7, 3, 3, ['x', 'r', 'H', 'Z', 'Q', 'J'][(i * 5 + j * 3 + (x > 0)) % 6]); } }
  rr(c, PORT.x - 9, PORT.y - 9, PORT.w + 18, PORT.h + 18, 20, 'i'); rr(c, PORT.x - 8, PORT.y - 8, PORT.w + 16, PORT.h + 16, 19, 'R'); rr(c, PORT.x - 6, PORT.y - 6, PORT.w + 13, PORT.h + 13, 18, 'J'); rr(c, PORT.x - 2, PORT.y - 2, PORT.w + 4, PORT.h + 4, 15, 'i'); rr(c, PORT.x, PORT.y, PORT.w, PORT.h, 14, '_');
  for (const x of [PORT.x + 96, PORT.x + 192]) { c.rect(x - 1, PORT.y - 2, 7, PORT.h + 4, 'i'); c.rect(x, PORT.y - 2, 5, PORT.h + 4, 'J'); c.vline(x, PORT.y - 2, PORT.h + 4, 'Q'); c.vline(x + 4, PORT.y - 2, PORT.h + 4, 'l'); }
  c.rect(LEFT, 98, WIDE, 30, 'I'); c.hline(LEFT, 97, WIDE, 'R'); c.hline(LEFT, 98, WIDE, 'Q'); c.hline(LEFT, 99, WIDE, 'i'); for (let x = LEFT; x < RIGHT; x += 44) { rr(c, x + 2, 104, 40, 19, 3, 'l'); c.hline(x + 5, 122, 34, 'J'); for (let i = 0; i < 5; i += 1) c.vline(x + 10 + i * 6, 109, 9, 'i'); }
  c.rect(LEFT, 126, WIDE, 2, 'k');
  desk(c, { top: '#7f89a0', edge: 'R', edgeLow: 'Q', seam: 'J', grain: '#939db4', front: 'I', frontDark: 'i', knob: 'Q', metal: true });
}));
// The turning Earth: a strip that repeats, wrapped onto a disc by room.js.
scene('orbit_earth', { w: 320, h: 96 }, (c) => {
  c.rect(0, 0, 320, 96, 'U'); c.noise(0, 0, 320, 96, 'UT', 0.18, 4);
  const wrap = (x, y, rx, ry, k) => { for (const o of [-320, 0, 320]) c.ellipse(x + o, y, rx, ry, k); };
  for (const [x, y, rx, ry] of [[40, 30, 26, 12], [62, 42, 16, 15], [54, 62, 10, 14], [148, 22, 34, 9], [176, 36, 24, 12], [158, 54, 15, 13], [200, 26, 18, 10], [262, 60, 20, 10], [286, 34, 14, 8], [240, 40, 8, 5]]) { wrap(x, y + 1, rx + 2, ry + 1, 'V'); wrap(x, y, rx, ry, 'G'); wrap(x - 3, y - 2, Math.round(rx * 0.6), Math.round(ry * 0.5), 'H'); wrap(x + Math.round(rx * 0.4), y + Math.round(ry * 0.3), Math.round(rx * 0.32), Math.round(ry * 0.22), '#b7a468'); wrap(x + Math.round(rx * 0.1), y + Math.round(ry * 0.55), Math.round(rx * 0.22), 1, '#b7a468'); }
  for (let i = 0; i < 34; i += 1) { const x = (i * 97) % 320; const y = 4 + (i * 41) % 86; const w = 10 + (i * 7) % 20; wrap(x, y, w, 1, 'Q'); wrap(x + 4, y - 1, Math.round(w * 0.7), 1, 'R'); if (i % 3 === 0) wrap(x - 5, y + 2, Math.round(w * 0.5), 1, 'Q'); }
  c.rect(0, 0, 320, 5, 'R');
});
