// Loads Kip's pixel art (assets/kip-pixel, built from scripts/kip-art) once per window and keeps it.
(function (root) {
  'use strict';
  const { canvas } = root.PolyKitKipPixel || require('./pixel.js');

  const DIR = '../../assets/kip-pixel/';
  const frames = (name, n) => Array.from({ length: n }, (_, i) => `${name}_${i}`);
  const THINGS = [
    'bars', 'clock', 'duck', 'keys', 'lamp_on', 'lamp_off', 'mug', 'mug_gold', 'note_a', 'note_b', 'onair_on', 'onair_off', 'polaroids', 'shelf', 'tape', 'trophy',
    'kit_blink', ...frames('kit_sit', 4), ...frames('kit_nap', 2), ...frames('plant', 4), ...frames('reel', 3),
  ];
  const VIEWS = ['day', 'sunset', 'night', 'rain', 'meteor', 'skyline', 'snow', 'aurora'].map((v) => `view_${v}`);
  const SKIES = VIEWS.map((v) => v.replace('view', 'sky'));
  const ROOMS = {
    studio: ['room_studio'],
    train: ['room_train', 'train_hills', 'train_trees', 'roof_city', 'roof_lights', ...SKIES],
    roof: ['room_roof', 'roof_city', 'roof_lights', ...SKIES],
    sub: ['room_sub', 'sub_sea', 'roof_city', 'roof_lights'],
    orbit: ['room_orbit', 'orbit_earth'],
  };
  const HOVER = '#ffe9b0';

  const images = {}; // name -> image, filled as they load
  const loading = new Map();
  const rims = new Map();
  const tints = new Map();

  function load(name) {
    if (!loading.has(name)) {
      loading.set(name, new Promise((done) => {
        const img = new root.Image();
        img.onload = () => {
          images[name] = img;
          done(img);
        };
        img.onerror = () => {
          console.error(`[kip] ${name}.png did not load`);
          done(null);
        };
        img.src = `${DIR}${name}.png`;
      }));
    }
    return loading.get(name);
  }

  const loadThings = () => Promise.all([...THINGS, ...VIEWS].map(load));
  const loadRoom = (id) => Promise.all((ROOMS[id] || ROOMS.studio).map(load));

  /** A one pixel rim around a thing, for when the pointer is on it. Drawn at x - 1, y - 1. */
  function rim(name) {
    const img = images[name];
    if (!img) return null;
    if (!rims.has(name)) {
      const [w, h] = [img.naturalWidth, img.naturalHeight];
      const flat = canvas(w, h);
      const f = flat.getContext('2d');
      f.drawImage(img, 0, 0);
      f.globalCompositeOperation = 'source-in';
      f.fillStyle = HOVER;
      f.fillRect(0, 0, w, h);
      const out = canvas(w + 2, h + 2);
      const o = out.getContext('2d');
      for (const [x, y] of [[0, 1], [2, 1], [1, 0], [1, 2]]) o.drawImage(flat, x, y);
      rims.set(name, out);
    }
    return rims.get(name);
  }

  /** An image washed in a colour: tint is [colour, how much, 0 to 1], or null for the image as it is. */
  function tinted(name, tint) {
    const img = images[name];
    if (!img || !tint) return img;
    const key = `${name}:${tint}`;
    if (!tints.has(key)) {
      const out = canvas(img.naturalWidth, img.naturalHeight);
      const x = out.getContext('2d');
      x.drawImage(img, 0, 0);
      x.globalCompositeOperation = 'source-atop';
      x.globalAlpha = tint[1];
      x.fillStyle = tint[0];
      x.fillRect(0, 0, out.width, out.height);
      tints.set(key, out);
    }
    return tints.get(key);
  }

  const api = { tinted, images, load, loadThings, loadRoom, rim, ROOMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipArt = api;
})(typeof window !== 'undefined' ? window : globalThis);
