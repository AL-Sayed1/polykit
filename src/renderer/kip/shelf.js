// The wardrobe's shelves: what can be picked, in which group, and a small picture of each thing, drawn from the real
// Kip and the real room so it always looks like what you get.
(function (root) {
  'use strict';
  const { G, canvas } = root.PolyKitKipPixel;
  const data = root.PolyKitKipData;
  const { slotOf } = root.PolyKitKipWear;
  const Extras = root.PolyKitKipExtras;
  const Channels = root.PolyKitKipChannels;
  const { Kip } = root.PolyKitKipSprite;
  const { Room, SPOTS, WORLD, THINGS, PLANTS, placeOfPiece } = root.PolyKitKipRoom;
  const Art = root.PolyKitKipArt;
  const { PLACES } = root.PolyKitKipOutside;

  const PIC = { w: 128, h: 96 }; // a picture, in CSS pixels at normal scaling
  const has = Object.hasOwn;
  const pick = (table, test) => Object.fromEntries(Object.entries(table).filter(([id]) => test(id)));
  const isHat = (id) => slotOf(id) === 'head';

  /** His own things and what addons added, for the two shelves that take both. */
  function tableOf(field) {
    if (field === 'accessories') return { ...data.KIP_ACCESSORIES, ...Extras.table((p) => !Extras.isRoom(p)) };
    return { ...data.KIP_PROPS, ...Extras.table(Extras.isRoom) };
  }

  // field: where a pick is saved (levels.js saveKipCustomization), or 'channel' for his dial.
  const SHELVES = [
    { id: 'colours', label: 'Colours', icon: 'colour', groups: [
      { title: 'Shell', field: 'shell', table: data.KIP_SHELLS },
      { title: 'Glass', field: 'phosphorTheme', table: data.PHOSPHOR_THEMES },
    ] },
    { id: 'wear', label: 'Wear', icon: 'hanger', groups: [
      { title: 'Hats', field: 'accessories', get table() { return pick(tableOf('accessories'), isHat); } },
      { title: 'Ears and glasses', field: 'accessories', get table() { return pick(tableOf('accessories'), (id) => !isHat(id)); } },
    ] },
    { id: 'channels', label: 'Channels', icon: 'out', groups: [{ title: 'On his dial', field: 'channel', table: data.KIP_CHANNELS }] },
    { id: 'room', label: 'Room', icon: 'window', groups: [
      { title: 'Place', field: 'place', table: data.KIP_PLACES },
      { title: 'Out of the window', field: 'windowScene', table: data.WINDOW_SCENES },
      { title: 'Tape', field: 'tape', table: data.KIP_TAPES },
    ] },
    { id: 'desk', label: 'Desk', icon: 'lamp', groups: [{ title: 'Out on his desk', field: 'away', get table() { return tableOf('away'); } }] },
  ];

  /** The shelf and group an unlock is on, or null for something an addon added. */
  function placeOf(id) {
    for (const shelf of SHELVES) for (const group of shelf.groups) if (has(group.table, id)) return { shelf, group };
    return null;
  }

  const BEST_VIEW = { studio: 'night', train: 'night', roof: 'sunset', sub: 'day', orbit: 'day' };
  const LIGHTS_AT = [110, 2]; // a part of the string lights, which have no spot of their own
  const SPOT_OF = { keys: 'keys', gold: 'mug' };

  let model = null; // a Kip that only has his picture taken
  function getModel() {
    model ||= new Kip({ channels: Channels });
    model.ctx = { timer: null, focusMin: 25, due: 12, streak: 5, pages: [{ kind: 'class', title: 'Class', when: '20 min', detail: 'Room 4' }] };
    return model;
  }

  function kipPicture(look) {
    const kip = getModel();
    kip.dress(look);
    kip.chan = 'kip';
    const c = canvas(PIC.w, PIC.h);
    const g = new G(c.getContext('2d'));
    kip.drawScreen();
    const y = kip.wear.head ? 14 : 4;
    kip.blitScreen(g, 12, kip.drawBody(g, 12, y));
    return c;
  }

  function glassPicture(look, channel = null) {
    const kip = getModel();
    kip.dress(look);
    kip.chan = 'kip';
    const c = canvas(PIC.w / 2, PIC.h / 2);
    const g = new G(c.getContext('2d'));
    g.rr(3, 2, 58, 44, 5, 'k');
    if (channel && Channels.CHANNELS[channel].draw) g.img(Channels.still(channel, kip), 5, 4);
    else {
      kip.drawScreen();
      g.img(kip.glassCanvas, 5, 4);
    }
    return c;
  }

  /** Part of a room, x and y being its middle in the world. zoom 2 for small things. */
  async function roomPicture({ place = 'studio', view = 'night', tape = 'lofi', things = [], x, y, zoom }) {
    await Promise.all([Art.loadThings(), Art.loadRoom(place)]);
    const [w, h] = [PIC.w / zoom, PIC.h / zoom];
    const c = canvas(w, h);
    const room = new Room(c, getModel());
    Object.assign(room, { place, tape, home: false });
    room.furnish((id) => things.includes(id));
    room.setSky(view);
    if (place === 'studio') room.day = 0.8; // a shelf picture is never in the dark
    room.setCam({
      scale: 1, w, h,
      x: Math.round(Math.max(WORLD.x, Math.min(x - w / 2, WORLD.x + WORLD.w - w))),
      y: Math.round(Math.max(WORLD.y, Math.min(y - h / 2, WORLD.y + WORLD.h - h))),
    });
    room.step(400);
    room.draw();
    return c;
  }

  /** The middle of something on the desk, in world pixels. */
  function whereIs(id) {
    const piece = Extras.get(id);
    if (piece) {
      const at = placeOfPiece(piece);
      return at ? [at.x + at.w / 2, at.y + at.h / 2] : LIGHTS_AT;
    }
    const key = PLANTS.includes(id) ? 'plant' : THINGS[id];
    const s = SPOTS[SPOT_OF[key] || key];
    return s ? [s.x + s.w / 2, s.y + s.h / 2] : LIGHTS_AT;
  }

  function propPicture(id) {
    const size = PLANTS.indexOf(id);
    const [x, y] = whereIs(id);
    return roomPicture({ things: size < 0 ? [id] : PLANTS.slice(0, size + 1), x, y, zoom: 2 });
  }

  const DRAW = {
    shell: (id, look) => kipPicture({ ...look, shell: id, accessories: {} }),
    phosphorTheme: (id) => glassPicture({ phosphorTheme: id }),
    accessories: (id, look) => kipPicture({ ...look, accessories: { [id]: true } }),
    channel: (id, look) => glassPicture(look, id),
    place: (id) => roomPicture({ place: id, view: BEST_VIEW[id], x: 224, y: 78, zoom: 1 }),
    windowScene: (id, { place = 'studio' }) => roomPicture({ place, view: id === 'auto' ? 'sunset' : id, x: PLACES[place].middle[0], y: PLACES[place].middle[1], zoom: place === 'studio' ? 2 : 1 }),
    tape: (id) => roomPicture({ tape: id, x: 64, y: 151, zoom: 2 }),
    away: (id) => propPicture(id),
  };

  /** A picture of one thing: a canvas, or a promise of one. `look` is how he looks now. */
  const picture = (field, id, look) => DRAW[field](id, look);

  root.PolyKitKipShelf = { SHELVES, PIC, tableOf, placeOf, whereIs, picture };
})(window);
