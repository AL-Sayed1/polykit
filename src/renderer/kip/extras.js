// What addons add to Kip's wardrobe (api.kip.addCosmetics): things he wears and things for his room.
// A picture is data, never code: rows of colour keys, checked here and painted by PolyKit like his own pixel art. The
// wardrobe keeps what is on under the piece's full id ("<addon>:<id>"), so it comes back when a missing addon does.
(function (root) {
  'use strict';
  const pixel = () => root.PolyKitKipPixel || require('./pixel.js'); // only to paint: the checks run without it

  /**
   * Where a piece goes, and the most pixels its picture may have. One Kip pixel is one pixel of the picture.
   * overlap: how far a worn piece comes down over the top of his head, unless it says so itself.
   */
  const SPOTS = Object.freeze({
    head: { room: false, w: 80, h: 44, overlap: 2 },
    ears: { room: false, w: 112, h: 60, overlap: 42 },
    face: { room: false, w: 54, h: 40 },
    desk: { room: true, w: 48, h: 48 },
    garland: { room: true, w: 100, h: 28 },
  });
  const PUFFS = Object.freeze(['heart', 'note', 'confetti']);
  const LIMITS = Object.freeze({ pieces: 24, frames: 24, colors: 32, loop: 64, minMs: 60, maxMs: 4000 });
  const JOY_MS = 1600; // how long the `pressed` frames play
  const PACK_CHARS = 18 * 1024; // what desktop Kip's window is sent at most
  const HOVER = '#ffe9b0';

  const list = []; // every piece, in the order it was added
  const byId = new Map();

  // ---- checking ----------------------------------------------------------------------------------------------------
  function checkLoop(raw, name, count, fallback) {
    if (raw === undefined || raw === null) return fallback;
    if (!Array.isArray(raw) || !raw.length || raw.length > LIMITS.loop) throw new Error(`picture.${name} needs 1 to ${LIMITS.loop} frame numbers`);
    for (const n of raw) if (!Number.isInteger(n) || n < 0 || n >= count) throw new Error(`picture.${name} names frame ${n}, but the frames are 0 to ${count - 1}`);
    return [...raw];
  }

  /** A checked copy of a picture. Throws a sentence that says what is wrong with it. */
  function checkPicture(raw, spot) {
    if (!raw || typeof raw !== 'object') throw new Error('a picture is needed: { width, height, colors, frames }');
    const most = SPOTS[spot];
    const { width, height } = raw;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new Error('picture.width and picture.height are whole pixels, 1 or more');
    if (width > most.w || height > most.h) throw new Error(`a picture for "${spot}" is at most ${most.w} x ${most.h} pixels, this one is ${width} x ${height}`);
    const colors = {};
    const keys = Object.keys(raw.colors && typeof raw.colors === 'object' ? raw.colors : {});
    if (!keys.length || keys.length > LIMITS.colors) throw new Error(`picture.colors needs 1 to ${LIMITS.colors} colours`);
    for (const key of keys) {
      if (key.length !== 1 || key === '.' || /\s/.test(key)) throw new Error(`picture.colors: "${key}" is not one character ("." is an empty pixel)`);
      if (!/^#[0-9a-f]{6}$/i.test(raw.colors[key])) throw new Error(`picture.colors.${key} must look like #ff8470`);
      colors[key] = raw.colors[key].toLowerCase();
    }
    if (!Array.isArray(raw.frames) || !raw.frames.length || raw.frames.length > LIMITS.frames) throw new Error(`picture.frames needs 1 to ${LIMITS.frames} frames`);
    const frames = raw.frames.map((frame, i) => {
      const rows = String(frame).split('\n');
      if (rows.length !== height) throw new Error(`frame ${i} has ${rows.length} rows, not ${height}`);
      rows.forEach((row, y) => {
        if (row.length !== width) throw new Error(`frame ${i}, row ${y} has ${row.length} pixels, not ${width}`);
        for (const key of row) if (key !== '.' && !Object.hasOwn(colors, key)) throw new Error(`frame ${i}, row ${y} uses "${key}", which is not in picture.colors`);
      });
      return rows.join('\n');
    });
    const ms = raw.ms === undefined ? 420 : Number(raw.ms);
    if (!(ms >= LIMITS.minMs && ms <= LIMITS.maxMs)) throw new Error(`picture.ms is ${LIMITS.minMs} to ${LIMITS.maxMs}, how long each frame stays`);
    return {
      width, height, colors, frames, ms,
      loop: checkLoop(raw.loop, 'loop', frames.length, frames.map((_, i) => i)),
      night: checkLoop(raw.night, 'night', frames.length, null),
      pressed: checkLoop(raw.pressed, 'pressed', frames.length, null),
    };
  }

  const WORDS = { name: 40, description: 140, line: 160, label: 60 }; // the most letters of each
  /** The words of a piece that were given, tidied. */
  function checkWords(def, tidy) {
    const out = {};
    for (const [key, max] of Object.entries(WORDS)) if (def[key] !== undefined) out[key] = tidy(String(def[key])).replace(/\s+/g, ' ').replace(/ ,/g, ',').trim().slice(0, max);
    if (out.name === '') throw new Error('a name is needed');
    return out;
  }

  /** null (it is his at once), { level } or { hint, when }. */
  function checkUnlock(raw) {
    if (raw === undefined || raw === null) return null;
    if (raw.level !== undefined) {
      if (!Number.isInteger(raw.level) || raw.level < 2 || raw.level > 50) throw new Error('unlock.level is a level from 2 to 50');
      return { level: raw.level };
    }
    const hint = String(raw.hint || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!hint || typeof raw.when !== 'function') throw new Error('unlock is { level }, or { hint, when() } for something that is found');
    return { hint, when: raw.when };
  }

  /** What an addon gave, checked and ready for add(). Throws a sentence that names the piece and what is wrong. */
  function checkPiece(def, { addonId, from = '', tidy = (text) => text }) {
    const id = String(def?.id || '');
    try {
      if (!/^[a-z][a-z0-9-]{0,39}$/.test(id)) throw new Error('id must be lower-case letters, digits and dashes');
      const { spot, overlap, puff, onPress } = def;
      if (!Object.hasOwn(SPOTS, String(spot))) throw new Error(`spot is one of: ${Object.keys(SPOTS).join(', ')}`);
      if (overlap !== undefined && (SPOTS[spot].overlap === undefined || !Number.isInteger(overlap) || overlap < 0 || overlap > SPOTS[spot].h)) throw new Error('overlap is for "head" and "ears", in whole pixels, no more than the picture may be high');
      if (puff !== undefined && (spot !== 'desk' || !PUFFS.includes(puff))) throw new Error(`puff is for "desk", one of: ${PUFFS.join(', ')}`);
      if (onPress !== undefined && (spot !== 'desk' || typeof onPress !== 'function')) throw new Error('onPress is a function, for "desk"');
      const words = { name: '', description: '', line: '', label: '', ...def };
      return {
        id: `${addonId}:${id}`, addonId, from, spot, puff, ...checkWords(words, tidy),
        overlap: overlap ?? SPOTS[spot].overlap,
        unlock: checkUnlock(def.unlock),
        picture: checkPicture(def.picture, spot),
        onPress: onPress && (() => {
          try {
            onPress();
          } catch (err) {
            console.error(`[addons] ${addonId} Kip cosmetic ${id}:`, err);
          }
        }),
      };
    } catch (err) {
      throw new Error(`Kip cosmetic "${id}": ${err.message}`);
    }
  }

  /** The checked changes of an update: any of the words and the picture. */
  function checkPatch(piece, patch, tidy = (text) => text) {
    try {
      return { ...checkWords(patch, tidy), ...(patch.picture ? { picture: checkPicture(patch.picture, piece.spot) } : {}) };
    } catch (err) {
      throw new Error(`Kip cosmetic "${piece.id.split(':')[1]}": ${err.message}`);
    }
  }

  // ---- drawing -----------------------------------------------------------------------------------------------------
  /** A frame as a canvas, painted the first time it is needed. */
  function frameOf(piece, n) {
    piece.painted ??= [];
    if (!piece.painted[n]) {
      const { G, canvas } = pixel();
      const c = canvas(piece.picture.width, piece.picture.height);
      new G(c.getContext('2d'), piece.picture.colors).grid(0, 0, piece.picture.frames[n]);
      piece.painted[n] = c;
    }
    return piece.painted[n];
  }

  /** The frame to show now. With less motion, the first one of whatever is going on. */
  function frameNow({ picture }, { t = 0, still = false, night = false, joy = 0 } = {}) {
    let frames = picture.loop;
    if (night && picture.night) frames = picture.night;
    if (joy > 0 && picture.pressed) return picture.pressed[still ? 0 : Math.floor((JOY_MS - joy) / picture.ms) % picture.pressed.length];
    return frames[still ? 0 : Math.floor(t / picture.ms) % frames.length];
  }

  const imageOf = (piece, now) => frameOf(piece, frameNow(piece, now));

  /** The rim around a room piece while the pointer is on it. Drawn at x - 1, y - 1. */
  function rimOf(piece, now) {
    const n = frameNow(piece, now);
    piece.rims ??= [];
    if (!piece.rims[n]) {
      const { canvas } = pixel();
      const [w, h] = [piece.picture.width, piece.picture.height];
      const flat = canvas(w, h);
      const f = flat.getContext('2d');
      f.drawImage(frameOf(piece, n), 0, 0);
      f.globalCompositeOperation = 'source-in';
      f.fillStyle = HOVER;
      f.fillRect(0, 0, w, h);
      const out = canvas(w + 2, h + 2);
      for (const [x, y] of [[0, 1], [2, 1], [1, 0], [1, 2]]) out.getContext('2d').drawImage(flat, x, y);
      piece.rims[n] = out;
    }
    return piece.rims[n];
  }

  /** A worn piece, in the shape of the pieces in wear.js. */
  function wearable(piece) {
    const { spot } = piece;
    const at = (k) => ({ t: k.t, still: k.still });
    if (spot === 'face') return { slot: spot, face: (g, [l, r], y, k) => g.img(imageOf(piece, at(k)), (l + r) / 2 - piece.picture.width / 2 + 0.5, y - piece.picture.height / 2) };
    return { slot: spot, draw: (g, cx, top, k) => g.img(imageOf(piece, at(k)), cx - Math.floor(piece.picture.width / 2), top + piece.overlap - piece.picture.height) };
  }

  // ---- the list ----------------------------------------------------------------------------------------------------
  /** def: what checkPiece gave. */
  function add(def) {
    if (byId.has(def.id)) throw new Error(`Kip already has a piece called "${def.id}"`);
    const piece = { version: 1, ...def };
    piece.worn = SPOTS[def.spot].room ? null : wearable(piece);
    list.push(piece);
    byId.set(piece.id, piece);
    return piece;
  }

  /** New words or a new picture for a piece, wherever it is. */
  function update(piece, patch) {
    Object.assign(piece, patch, { version: piece.version + 1 });
    if (patch.picture) Object.assign(piece, { painted: null, rims: null });
  }

  function remove(piece) {
    const at = list.indexOf(piece);
    if (at < 0) return;
    list.splice(at, 1);
    byId.delete(piece.id);
  }

  const get = (id) => byId.get(id) || null;
  const isRoom = (piece) => SPOTS[piece.spot].room;
  const all = () => [...list];
  const inRoom = () => list.filter(isRoom);

  /** Whether a piece is Kip's at this level. */
  function earned(piece, level) {
    const { unlock } = piece;
    if (!unlock) return true;
    if (unlock.level) return unlock.level <= level;
    try {
      return Boolean(unlock.when());
    } catch (err) {
      console.error(`[addons] ${piece.addonId} Kip cosmetic ${piece.id}:`, err);
      return false;
    }
  }

  /** { id: { id, name, earned(level) } } like the tables in data.js, for the pieces `test` says yes to. */
  function table(test) {
    return Object.fromEntries(list.filter(test).map((p) => [p.id, { id: p.id, name: p.name, earned: (level) => earned(p, level) }]));
  }

  /** What the wardrobe says about a piece, in the shape of an unlock in data.js. */
  function info(id) {
    const p = get(id);
    if (!p) return undefined;
    const from = p.from ? ` From ${p.from}.` : '';
    return { id, category: 'cosmetic', name: p.name, desc: `${p.description}${from}`.trim(), line: p.line, level: p.unlock?.level, hint: p.unlock?.hint };
  }

  /** Changes when a piece is added, changed, removed or earned. */
  const stamp = (level) => list.map((p) => `${p.id}.${p.version}.${Number(earned(p, level))}`).join(' ');

  // ---- desktop Kip -------------------------------------------------------------------------------------------------
  /** The worn pieces as plain data, for the window he has on the desktop. */
  function pack(accessories = {}) {
    const worn = list.filter((p) => !isRoom(p) && accessories[p.id]).map(({ id, spot, overlap, picture }) => ({ id, spot, overlap, picture }));
    if (JSON.stringify(worn).length <= PACK_CHARS) return worn;
    return worn.map((p) => ({ ...p, picture: { ...p.picture, frames: p.picture.frames.slice(0, 1), loop: [0], night: undefined, pressed: undefined } }));
  }

  /** In that window: these pieces and no others. */
  function show(pieces) {
    for (const piece of all()) if (!pieces.some((p) => p.id === piece.id)) remove(piece);
    for (const { id, spot, overlap, picture } of pieces) {
      if (!SPOTS[spot] || SPOTS[spot].room) continue;
      const have = get(id);
      const text = JSON.stringify(picture);
      if (have?.text === text) continue;
      if (have) remove(have);
      add({ id, spot, overlap, text, picture: checkPicture(JSON.parse(text), spot) });
    }
  }

  const api = { SPOTS, LIMITS, JOY_MS, checkPicture, checkPiece, checkPatch, imageOf, rimOf, add, update, remove, get, all, inRoom, isRoom, earned, table, info, stamp, pack, show };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipExtras = api;
})(typeof window !== 'undefined' ? window : globalThis);
