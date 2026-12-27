// Kip's studio and everything on his desk. Built with claude-pxl (MIT, https://github.com/crsolver/claude-pxl):
//   node <claude-pxl>/bin/pxl.js build scripts/kip-art/index.px.js --out <folder> --no-preview
// then copy the PNGs of `sprites` and `scenes` into assets/kip-pixel. The PNGs are what the app loads.

pal(WARM);

// ---------------------------------------------------------------- the studio
scene('room_studio', { ...WORLD, bg: 'B' }, layer('all', AT, (c) => {
  for (let x = LEFT + 4; x < RIGHT; x += 16) { c.vline(x, -90, 188, 'A'); c.vline(x + 1, -90, 188, 'C'); }
  // a small leaf in every other stripe, so a tall wall is not empty
  for (let x = LEFT + 12, i = 0; x < RIGHT; x += 16, i += 1) {
    for (let y = -84 + (i % 2) * 14; y < 92; y += 28) { c.px(x, y, 'O'); c.px(x - 1, y + 1, 'C'); c.px(x + 1, y + 1, 'C'); c.px(x, y + 2, 'C'); }
  }
  c.rect(LEFT, -90, WIDE, 12, 'o'); c.hline(LEFT, -79, WIDE, 'j'); c.hline(LEFT, -78, WIDE, 'k'); c.hline(LEFT, -84, WIDE, 'w');
  // panelling
  c.rect(LEFT, 98, WIDE, 30, 'A'); c.rect(LEFT, 97, WIDE, 4, 'o'); c.hline(LEFT, 97, WIDE, 'j'); c.hline(LEFT, 100, WIDE, 'k');
  for (let x = LEFT; x < RIGHT; x += 34) {
    c.rect(x, 105, 26, 19, 'B'); c.hline(x, 105, 26, 'k'); c.vline(x, 105, 19, 'k'); c.hline(x, 123, 26, 'C'); c.vline(x + 25, 105, 19, 'C');
  }
  c.rect(LEFT, 126, WIDE, 2, 'k');
  // the window frame; the view goes in at 203,43 (46 x 44)
  c.rect(197, 37, 58, 56, 'k'); c.rect(198, 38, 56, 54, 'w'); c.hline(198, 38, 56, 'j'); c.vline(198, 38, 54, 'j');
  c.rect(201, 41, 50, 48, 'n'); c.rect(203, 43, 46, 44, 'N');
  c.rect(193, 91, 66, 5, 'w'); c.hline(193, 91, 66, 's'); c.hline(193, 92, 66, 'j'); c.hline(193, 96, 66, 'k');
  // a poster on the far right and a coat hook on the far left, for wide cards
  c.rect(300, 26, 40, 54, 'k'); c.rect(301, 27, 38, 52, 'W'); c.grad(303, 29, 34, 38, '1234', 'v', 0.6);
  c.circ(320, 52, 8, 's'); c.poly([303, 67, 313, 50, 322, 67], '1'); c.poly([314, 67, 328, 44, 337, 60, 337, 67], '2'); c.rect(303, 67, 34, 1, 'k');
  c.hline(306, 71, 28, 'S'); c.hline(310, 74, 20, 'S');
  c.rect(-26, 34, 34, 4, 'w'); c.hline(-26, 34, 34, 'j'); c.hline(-26, 38, 34, 'k');
  for (const x of [-20, -9, 2]) { c.rect(x, 38, 2, 5, 'q'); c.px(x, 38, 's'); c.rect(x - 1, 42, 4, 2, 'r'); }
  c.poly([-19, 43, -9, 43, -6, 78, -22, 78], 'z'); c.vline(-14, 46, 30, 'g'); c.vline(-18, 48, 28, 'Z'); c.rect(-17, 42, 5, 4, 'Z');
  desk(c);
}));

const bars = (c, w, h) => {
  const mx = (w >> 1) - 1; const my = (h >> 1) - 1;
  c.rect(mx, 0, 3, h, 'w'); c.vline(mx, 0, h, 'j'); c.vline(mx + 3, 0, h, 'k');
  c.rect(0, my, w, 3, 'w'); c.hline(0, my, w, 'j'); c.hline(0, my + 3, w, 'k');
};
sprite('bars', { w: 46, h: 44 }, (c) => bars(c, 46, 44));

// ---------------------------------------------------------------- what the studio window shows
const BLOCKS = [[0, 9, 7], [6, 15, 8], [13, 8, 7], [20, 13, 8], [27, 19, 8], [34, 10, 7], [40, 14, 6]];
const city = (c, wall, top, lights) => {
  for (const [x, h, w] of BLOCKS) {
    c.rect(x, 44 - h, w, h, wall); c.hline(x, 44 - h, w, top);
    for (let j = 2; j < h - 2; j += 3) for (const q of [1, 4]) if ((x * 3 + j * 5 + q) % 4) c.px(x + q, 44 - h + j, lights[(x + j) % 5 ? 0 : 1]);
  }
};
const view = (name, draw) => sprite(`view_${name}`, { w: 46, h: 44 }, draw);
view('night', (c) => { c.grad(0, 0, 46, 44, 'NNMML', 'v', 0.8); c.circ(34, 11, 6, 'Y'); c.circ(32, 9, 5, 'M'); c.circ(31, 8, 4, 'N'); city(c, 'N', 'M', 'rZ'); });
view('rain', (c) => { c.grad(0, 0, 46, 44, 'NzM5', 'v', 0.9); c.ellipse(10, 6, 12, 4, 'M'); c.ellipse(32, 5, 15, 5, 'M'); city(c, 'N', 'M', 'rZ'); });
view('sunset', (c) => { c.grad(0, 0, 46, 44, '12344', 'v', 0.8); c.circ(33, 27, 6, 'Y'); c.hline(3, 12, 14, '3'); c.hline(8, 14, 16, '3'); c.hline(26, 8, 12, '2'); city(c, '1', '2', 'rZ'); });
view('day', (c) => {
  c.grad(0, 0, 46, 44, 'ZZXX', 'v', 0.8); c.circ(9, 9, 4, 'Y');
  for (const [x, y, w] of [[24, 8, 8], [34, 15, 7], [6, 20, 6]]) { c.ellipse(x, y, w, 2, 'W'); c.ellipse(x + 1, y - 2, w - 4, 2, 'W'); }
  for (const [x, h, w] of BLOCKS) { c.rect(x, 44 - h, w, h, x % 2 ? '6' : '5'); c.hline(x, 44 - h, w, 'W'); for (let j = 3; j < h - 2; j += 3) for (const q of [1, 4]) c.px(x + q, 44 - h + j, 'M'); }
});
view('snow', (c) => { c.grad(0, 0, 46, 44, 'NM56', 'v', 0.8); city(c, 'N', 'M', 'rZ'); for (const [x, h, w] of BLOCKS) { c.hline(x, 43 - h, w, 'W'); c.px(x + 2, 44 - h, 'W'); } });
// Meteor night: open country, a river of stars and one small lit house
view('meteor', (c) => {
  c.grad(0, 0, 46, 44, 'NNNML', 'v', 0.9);
  for (let i = 0; i < 90; i += 1) { const t = (i * 37) % 60; const x = t - 4 + ((i * 13) % 9); const y = 26 - t * 0.55 + ((i * 7) % 9); if (x >= 0 && x < 46 && y >= 0 && y < 30) c.px(Math.round(x), Math.round(y), i % 5 ? 'M' : i % 2 ? 'K' : 'L'); }
  c.poly([0, 34, 12, 29, 26, 34, 46, 28, 46, 44, 0, 44], 'M'); c.poly([0, 39, 16, 35, 34, 39, 46, 36, 46, 44, 0, 44], 'N');
  c.rect(30, 34, 7, 5, 'k'); c.poly([29, 34, 33, 30, 38, 34], 'k'); c.rect(32, 36, 2, 2, 'y');
});
// Downtown: towers close enough to see people working late
view('skyline', (c) => {
  c.grad(0, 0, 46, 44, 'NM12', 'v', 0.9);
  for (const [x, h, w] of [[2, 24, 9], [12, 33, 8], [22, 27, 10], [34, 36, 9]]) { c.rect(x, 44 - h, w, h, 'M'); for (let j = 3; j < h; j += 3) for (let i = 1; i < w - 1; i += 2) if ((i * 7 + j * 3 + x) % 5) c.px(x + i, 44 - h + j, 'L'); }
  c.vline(38, 2, 6, 'L'); c.vline(16, 6, 5, 'L');
  for (const [x, h, w] of [[-2, 17, 11], [10, 22, 9], [20, 15, 10], [31, 20, 9], [41, 26, 8]]) { c.rect(x, 44 - h, w, h, 'N'); c.hline(x, 44 - h, w, 'k'); for (let j = 3; j < h; j += 4) for (let i = 1; i < w - 2; i += 3) if ((i + j * 3 + x * 5) % 4) c.rect(x + i, 44 - h + j, 2, 2, (i + j + x) % 7 ? 'y' : 'Z'); }
  c.rect(24, 24, 5, 4, 'x'); c.hline(25, 25, 3, 'f'); c.hline(25, 26, 2, 'f');
});
view('aurora', (c) => {
  c.grad(0, 0, 46, 44, 'NNNM', 'v', 0.9);
  c.poly([0, 35, 9, 26, 17, 33, 27, 23, 38, 32, 46, 27, 46, 44, 0, 44], 'M'); c.poly([9, 26, 12, 29, 7, 29], 'W'); c.poly([27, 23, 31, 27, 24, 27], 'W');
  c.rect(0, 38, 46, 6, 'N'); for (const x of [3, 8, 16, 21, 33, 40]) { c.poly([x - 3, 42, x, 34, x + 3, 42], 'k'); }
  c.hline(0, 42, 46, '5'); c.rect(0, 43, 46, 1, '6');
});

// ---------------------------------------------------------------- things on the wall
sprite('shelf', { w: 48, h: 28 }, (c) => {
  c.rect(0, 20, 48, 4, 'w'); c.hline(0, 20, 48, 's'); c.hline(0, 21, 48, 'j'); c.hline(0, 24, 48, 'k');
  for (const x of [5, 40]) { c.rect(x, 25, 3, 3, 'o'); c.vline(x, 25, 3, 'w'); }
  for (const [x, h, k, d, l] of [[2, 14, 'Z', 'z', 'X'], [7, 12, 'd', 'b', 'f'], [12, 16, 'r', 'q', 'Y'], [16, 11, 'G', 'g', 'H']]) {
    c.rect(x, 20 - h, 4, h, k); c.vline(x, 20 - h, h, l); c.vline(x + 3, 20 - h, h, d); c.hline(x + 1, 23 - h, 2, 'W');
  }
  c.poly([21, 20, 24, 20, 28, 8, 25, 7], 'h'); c.line(27, 8, 24, 19, 'x');
});
sprite('trophy', { outline: 'k' }, `
  .rrrrrrr.
  rsYsrrrqr
  r.sYrrq.r
  r.srrrq.r
  .rrsrrqr.
  ...srq...
  ....r....
  ...srq...
  ..bbbbb..
  ..aaaaa..`);
sprite('clock', { w: 27, h: 27, outline: 'k' }, (c) => {
  c.circ(13, 13, 13, 'q'); c.circ(13, 13, 12, 'r'); c.ring(13, 13, 12, 's'); c.circ(13, 14, 10, 'q'); c.circ(13, 13, 10, 'W'); c.circ(13, 13, 10, 'W');
  for (const [x, y] of [[13, 4], [22, 13], [13, 22], [4, 13]]) c.rect(x - (x === 13 ? 0 : 0), y, 1, 1, 'b');
  for (const [x, y] of [[17, 5], [21, 9], [21, 17], [17, 21], [9, 21], [5, 17], [5, 9], [9, 5]]) c.px(x, y, 'S');
});
const note = (body, hi, fold, pin, dot) => (c) => {
  c.rect(1, 3, 16, 16, 'A'); c.rect(1, 2, 15, 15, body); c.hline(1, 2, 15, hi); c.poly([11, 17, 16, 12, 16, 17], fold); c.circ(8, 2, 1, pin); c.px(7, 1, dot);
};
sprite('note_a', { w: 18, h: 19 }, note('r', 's', 'q', 'x', 'h'));
sprite('note_b', { w: 18, h: 19 }, note('Z', 'X', 'z', 'r', 'Y'));
// three photos pegged on a string
sprite('polaroids', { w: 66, h: 27 }, (c) => {
  c.wire(0, 1, 65, 1, 4, 'S');
  const photo = (x, y, art) => { c.rect(x, y, 17, 20, 'k'); c.rect(x, y, 16, 19, 'W'); c.vline(x + 15, y, 19, 'S'); c.rect(x + 2, y + 2, 12, 11, 'M'); art(x + 2, y + 2); c.rect(x + 7, y - 2, 2, 4, 'j'); c.px(x + 7, y - 2, 's'); };
  photo(3, 4, (x, y) => { c.grad(x, y, 12, 11, '1234', 'v', 0.4); c.circ(x + 8, y + 6, 2, 'Y'); c.rect(x, y + 9, 12, 2, '1'); });
  photo(25, 6, (x, y) => { c.rect(x, y, 12, 11, 'z'); c.rect(x + 2, y + 3, 8, 6, 'd'); c.rect(x + 3, y + 4, 5, 4, 'u'); c.px(x + 4, y + 5, 'y'); c.px(x + 6, y + 5, 'y'); c.px(x + 3, y + 2, 'r'); c.px(x + 7, y + 2, 'r'); });
  photo(46, 4, (x, y) => { c.rect(x, y, 12, 11, 'H'); c.rect(x + 3, y + 5, 6, 5, '7'); c.rect(x + 3, y + 3, 2, 2, '7'); c.rect(x + 7, y + 3, 2, 2, '7'); c.px(x + 4, y + 6, 'H'); c.px(x + 7, y + 6, 'H'); });
});
const onAir = (lit) => (c) => {
  c.vline(9, 0, 4, 'S'); c.vline(38, 0, 4, 'S');
  rr(c, 0, 4, 48, 15, 3, 'k'); rr(c, 1, 5, 46, 13, 2, lit ? 'x' : 'D'); c.hline(3, 5, 42, lit ? 'h' : 'E'); rr(c, 3, 7, 42, 9, 1, lit ? 'b' : 'A');
  c.text(24, 9, 'ON AIR', lit ? 'Y' : 'F', { align: 'c' });
};
sprite('onair_off', { w: 48, h: 19 }, onAir(false));
sprite('onair_on', { w: 48, h: 19 }, onAir(true));

// ---------------------------------------------------------------- things on the desk
const lamp = (on) => (c) => {
  c.ellipse(13, 58, 11, 2, 'q'); c.ellipse(13, 57, 11, 2, 'r'); c.hline(5, 56, 14, 's');
  c.line(10, 55, 10, 24, 'r', 2); c.vline(9, 25, 30, 's'); c.line(10, 24, 20, 10, 'r', 2); c.circ(10, 24, 2, 'q'); c.px(9, 23, 'Y');
  c.poly([25, 5, 36, 5, 46, 23, 14, 23], 'r'); c.poly([25, 5, 29, 5, 22, 23, 14, 23], 's'); c.poly([33, 5, 36, 5, 46, 23, 40, 23], 'q');
  c.rect(27, 2, 7, 3, 'q'); c.hline(27, 2, 6, 'r'); c.rect(15, 23, 31, 2, on ? 'Y' : 'p');
  c.vline(36, 25, 9, 'q'); c.circ(36, 35, 1, 's');
};
sprite('lamp_on', { w: 48, h: 62, outline: 'k' }, lamp(true));
sprite('lamp_off', { w: 48, h: 62, outline: 'k' }, lamp(false));
for (const [name, body, hi, lo, band] of [['mug', 'W', 'Y', 'S', 'd'], ['mug_gold', 'r', 'Y', 'q', 'x']]) {
  sprite(name, { w: 19, h: 16, outline: 'k' }, (c) => {
    rr(c, 0, 1, 14, 14, 2, body); c.vline(1, 3, 9, hi); c.vline(12, 3, 10, lo); c.vline(13, 3, 10, lo); c.rect(0, 5, 13, 6, band); c.vline(12, 5, 6, 'b');
    c.ellipse(6, 1, 6, 1, 'a'); c.hline(3, 1, 7, 'b');
    c.grid(14, 4, 'kk..\nlSk.\n.kSk\n.kSk\nlSk.\nkk..'.replace(/l/g, 'S').replace(/k/g, lo)); c.grid(4, 6, 'W.W\nWWW\n.W.');
    if (name === 'mug_gold') { c.px(2, 2, 'W'); c.px(3, 12, 'Y'); }
  });
}
const pot = (c, y) => {
  c.poly([3, y + 4, 20, y + 4, 18, y + 17, 5, y + 17], 'c'); c.rect(2, y, 19, 5, 'd'); c.hline(2, y, 19, 'e'); c.hline(3, y + 5, 17, 'a');
  c.rect(15, y + 6, 3, 11, 'b'); c.vline(6, y + 6, 9, 'd'); c.vline(7, y + 6, 4, 'e');
};
const cactus = (c, x, top, w, h) => { // a ribbed, rounded column with pale spines
  rr(c, x, top, w, h, Math.min(3, w >> 1), 'G'); c.vline(x + 1, top + 2, h - 3, 'H'); c.vline(x + w - 1, top + 2, h - 3, 'g');
  for (let i = 3; i < w - 1; i += 3) c.vline(x + i, top + 1, h - 1, 'g');
  for (let j = 2; j < h - 1; j += 4) for (let i = 2; i < w; i += 3) c.px(x + i, top + j, 'W');
};
sprite('plant_0', { w: 24, h: 40, outline: 'k' }, (c) => { c.rect(4, 21, 15, 2, 'o'); c.px(11, 20, 'G'); pot(c, 22); });
sprite('plant_1', { w: 24, h: 40, outline: 'k' }, (c) => { cactus(c, 8, 13, 8, 10); pot(c, 22); });
sprite('plant_2', { w: 24, h: 40, outline: 'k' }, (c) => {
  cactus(c, 7, 5, 9, 18); c.rect(2, 10, 3, 6, 'G'); c.vline(2, 10, 6, 'H'); c.rect(2, 15, 6, 2, 'G'); c.px(3, 12, 'W');
  c.rect(18, 7, 3, 6, 'G'); c.vline(20, 7, 6, 'g'); c.rect(15, 12, 6, 2, 'G'); c.px(19, 9, 'W'); pot(c, 22);
});
sprite('plant_3', { w: 24, h: 40, outline: 'k' }, (c) => {
  cactus(c, 7, 5, 9, 18); c.rect(1, 9, 4, 7, 'G'); c.vline(1, 9, 7, 'H'); c.rect(1, 15, 7, 2, 'G'); c.px(3, 11, 'W');
  c.rect(18, 6, 4, 7, 'G'); c.vline(21, 6, 7, 'g'); c.rect(15, 12, 7, 2, 'G'); c.px(19, 9, 'W');
  for (const [x, y, k] of [[11, 3, 'h'], [2, 8, 'h'], [20, 5, 'h']]) { c.rect(x - 1, y - 1, 4, 3, k); c.px(x, y - 2, k); c.px(x + 1, y - 2, 'f'); c.px(x, y, 'Y'); c.px(x + 1, y, 'Y'); c.px(x - 1, y - 1, 'f'); }
  pot(c, 22);
});
// The stereo. The cassette is what you see first: its label (room.js colours the stripe for the tape that is in), the
// slot, and two white wheels at 7,14 and 28,14 that room.js draws while it plays.
sprite('tape', { w: 42, h: 28, outline: 'k' }, (c) => {
  // the handle
  c.rect(7, 0, 28, 2, 'K'); c.hline(7, 0, 28, 'X'); c.vline(7, 1, 3, 'K'); c.vline(34, 1, 3, 'L');
  // the body
  rr(c, 0, 4, 42, 24, 3, 'L'); c.hline(3, 4, 36, 'X'); c.hline(2, 5, 38, 'K'); c.vline(0, 8, 15, 'K'); c.vline(41, 8, 16, 'M'); c.rect(1, 25, 40, 2, 'M'); c.hline(3, 27, 36, 'N');
  // the cassette behind its door
  rr(c, 4, 6, 34, 17, 2, 'k'); rr(c, 5, 7, 32, 15, 2, 'W'); c.hline(7, 21, 28, 'S'); c.vline(36, 9, 11, 'S');
  c.rect(7, 8, 28, 4, 'Y'); c.rect(7, 8, 28, 2, 'h'); c.hline(9, 11, 9, 'S'); c.hline(20, 11, 5, 'S');
  // the slot, with the brown tape wound more on the left
  rr(c, 6, 13, 30, 7, 3, 'k'); c.rect(15, 14, 12, 5, 'n'); c.rect(15, 14, 4, 5, 'a'); c.rect(25, 14, 2, 5, 'a'); c.hline(19, 18, 6, 'a'); c.hline(16, 14, 2, 'b');
  // the bottom edge every cassette has
  c.rect(12, 20, 18, 2, 'S'); for (const x of [14, 20, 26]) c.rect(x, 20, 2, 1, 'k');
  // keys
  [['h', 4], ['W', 11], ['W', 18], ['W', 25]].forEach(([k, x]) => { c.rect(x, 24, 6, 2, k); c.hline(x, 26, 6, k === 'h' ? 'b' : 'S'); });
  c.circ(35, 25, 1, 'r'); c.px(35, 24, 's');
});
// A white wheel with a dark cross in it, a third of a turn apart
const REELS = [
  '..WWW..\n.WWkWW.\nWWWkWWW\nWkkkkkW\nWWWkWWW\n.WWkWS.\n..SSS..',
  '..WWW..\n.WkWWW.\nWWkWkkW\nWWWkWWW\nWkkWkWW\n.WWWkS.\n..SSS..',
  '..WWW..\n.WWWkW.\nWkkWkWW\nWWWkWWW\nWWkWkkW\n.WkWWS.\n..SSS..',
];
REELS.forEach((rows, i) => sprite(`reel_${i}`, rows));
// the desk mat and its keyboard
sprite('keys', { w: 84, h: 21 }, (c) => {
  c.rect(0, 3, 84, 18, 'k'); c.rect(0, 3, 84, 17, 'z'); c.hline(0, 3, 84, 'Z'); c.hline(1, 18, 82, 'g');
  rr(c, 6, 0, 60, 17, 2, 'k'); rr(c, 7, 1, 58, 15, 2, 'E'); c.hline(9, 1, 54, 'F'); c.hline(8, 15, 56, 'D');
  for (let row = 0; row < 3; row += 1) for (let i = 0; i < 11 - row % 2; i += 1) { const x = 9 + (row % 2) * 2 + i * 5; const key = row === 0 && i === 0 ? 'x' : row === 1 && i === 9 ? 'r' : 'W'; c.rect(x, 3 + row * 3, 4, 2, key); c.hline(x, 5 + row * 3, 4, 'S'); }
  c.rect(20, 12, 26, 2, 'W'); c.hline(20, 14, 26, 'S'); c.rect(9, 12, 9, 2, 'r'); c.hline(9, 14, 9, 'q'); c.rect(48, 12, 14, 2, 'W'); c.hline(48, 14, 14, 'S');
  rr(c, 70, 5, 9, 12, 3, 'k'); rr(c, 71, 6, 7, 10, 3, 'W'); c.vline(74, 7, 3, 'S'); c.hline(72, 15, 5, 'S');
});
sprite('duck', { w: 17, h: 14, outline: 'k' }, (c) => {
  c.ellipse(8, 10, 8, 3, 'r'); c.rect(1, 7, 14, 4, 'r'); c.poly([0, 5, 3, 7, 3, 10, 0, 9], 'r'); c.circ(11, 4, 4, 'r'); c.hline(3, 7, 5, 's'); c.hline(9, 1, 4, 's'); c.vline(8, 3, 2, 's');
  c.ellipse(6, 10, 3, 1, 'q'); c.rect(12, 3, 1, 2, 'k'); c.rect(15, 4, 2, 2, 'd'); c.px(15, 6, 'c'); c.hline(2, 13, 11, 'q');
});

