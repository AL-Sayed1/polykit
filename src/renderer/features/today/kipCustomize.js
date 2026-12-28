// Kip's wardrobe (#kip-customize-sheet): a live Kip in his room on one side, shelves with a picture of everything he can
// have on the other. A click puts something on at once; things he has not earned yet can be tried on. New unlocks wait
// as wrapped presents. Pictures come from kip/shelf.js, the live room from kip/stage.js.
(function attachPolyKitFeatureTodayKipCustomize(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('todayKipCustomize', function createTodayKipCustomizeFeature(appCtx) {
    const { $ } = appCtx.api;
    const doc = pkRoot.document;
    const Voice = appCtx.features.todayKipVoice;
    const Card = appCtx.features.todayKipCompanion;
    const Levels = pkRoot.PolyKitKipLevels;
    const Data = pkRoot.PolyKitKipData;
    const Art = pkRoot.PolyKitKipArt;
    const Channels = pkRoot.PolyKitKipChannels;
    const { startOf } = pkRoot.PolyKitKipXp;
    const { slotOf, wearIds, wearing } = pkRoot.PolyKitKipWear;
    const Extras = pkRoot.PolyKitKipExtras;
    const { SHELVES, PIC, tableOf: bothOf, placeOf, whereIs, picture } = pkRoot.PolyKitKipShelf;
    const { KIP, SPOTS, PLANTS, STUDIO_ONLY } = pkRoot.PolyKitKipRoom;
    const { PLACES } = pkRoot.PolyKitKipOutside;
    const { icon } = pkRoot.PolyKitKipIcons;
    const { Stage } = pkRoot.PolyKitKipStage;
    const WindowShown = pkRoot.PolyKitWindowShown;

    const SINGLE = ['shell', 'phosphorTheme', 'place', 'windowScene', 'tape']; // fields with one choice at a time
    const FERN = PLANTS[0]; // he is put away under one id, whatever his size
    const TABLES = {
      shell: Data.KIP_SHELLS, phosphorTheme: Data.PHOSPHOR_THEMES, place: Data.KIP_PLACES, windowScene: Data.WINDOW_SCENES, tape: Data.KIP_TAPES,
      channel: Data.KIP_CHANNELS,
    };
    const nameOf = (field, id) => (TABLES[field] || bothOf(field))[id].name;
    const UNLOCKS = new Map([...Data.LEVEL_UNLOCKS, ...Data.SECRETS].map((u) => [u.id, u]));
    /** What is said about a thing, or nothing for what everyone starts with. */
    const infoOf = (id) => UNLOCKS.get(id) || Extras.info(id);

    let s = null; // everything that lives while the wardrobe is open
    let stage = null; // made the first time it opens
    const pictures = new Map(); // drawn once per thing and look

    const slots = () => pkRoot.PolyKitAddonSlots;
    const owns = (id) => Levels.owns(id, s.lv);
    const awayKey = (id) => (PLANTS.includes(id) ? FERN : id);

    function el(tag, className = '', props = {}, ...children) {
      const node = Object.assign(doc.createElement(tag), props);
      if (className) node.className = className;
      node.append(...children);
      return node;
    }
    function svg(name, size = 2) {
      const span = el('span', 'kw-icon');
      span.innerHTML = icon(name, size);
      return span;
    }

    function isOn(field, id) {
      if (!owns(id)) return false;
      if (field === 'accessories') return s.custom.accessories[id];
      if (field === 'away') return !s.custom.away[awayKey(id)];
      return field === 'channel' || s.custom[field] === id;
    }

    // ---- the live room -------------------------------------------------------------------------------------------------
    /** The saved look, with what is being tried on over it. */
    function look() {
      const { pick, custom } = s;
      if (!pick?.trying) return custom;
      if (SINGLE.includes(pick.field)) return { ...custom, [pick.field]: pick.id };
      return pick.field === 'accessories' ? { ...custom, accessories: wearing(custom.accessories, pick.id, true) } : custom;
    }

    /** Things that only stand in the studio are shown there. */
    function placeFor({ place }) {
      const { pick } = s;
      return pick?.field === 'away' && STUDIO_ONLY.has(pick.id) ? 'studio' : place;
    }

    /** What to turn the view to, as well as Kip. */
    function beside() {
      const { pick } = s;
      if (pick?.field === 'away') return whereIs(pick.id)[0];
      if (pick?.field === 'windowScene') return PLACES[look().place].middle[0];
      return pick?.field === 'tape' ? SPOTS.tape.x + SPOTS.tape.w / 2 : null;
    }

    function dressStage() {
      const { kip, room, sound } = stage;
      const now = look();
      const { pick } = s;
      kip.dress(now);
      kip.dial = Levels.channelsFor(s.lv, s.custom.secrets);
      kip.ctx = Voice.kipChannels();
      kip.tune(pick?.field === 'channel' ? pick.id : 'kip');
      const tried = pick?.trying && pick.field === 'away' ? pick.id : null;
      const spot = Extras.get(tried)?.spot; // what an addon has there steps aside for the one that is tried
      room.furnish((id) => {
        if (tried && awayKey(id) === awayKey(tried)) return PLANTS.indexOf(id) <= PLANTS.indexOf(tried);
        return owns(id) && !s.custom.away[awayKey(id)] && !(spot && Extras.get(id)?.spot === spot);
      });
      room.setSky(now.windowScene);
      room.tape = now.tape;
      room.playing = pick?.field === 'tape';
      kip.bop = room.playing;
      if (room.playing) sound.playTape(pick.id);
      else sound.stopTape();
      stage.lookBeside(beside());
      const place = placeFor(now);
      s.place = place;
      Art.loadRoom(place).then(() => { if (s?.place === place) room.place = place; });
    }

    /** Takes out the tape that is being tried. */
    function stopTape() {
      if (s.pick?.field !== 'tape') return;
      s.pick = null;
      refresh();
    }

    const say = (line) => Voice.kipSays('', { line });

    const ACT = {
      wake: () => stage.life.touched(),
      poke(streak) {
        stage.room.hop = 300;
        return streak % 5 === 0 ? Voice.kipSays('screenStreak', { vars: { streak } }) : Voice.kipSays('screen');
      },
      channel() {},
      press() {},
      art: () => Voice.kipTouched('art', { art: Channels.CHANNELS.draw.pack() }),
      glass(id) {
        Voice.kipTouched('glass', { id });
        s.pick = { field: 'phosphorTheme', id };
        reload();
      },
    };

    function makeStage() {
      const scene = $('kw-stage');
      const hit = $('kw-touch');
      stage = new Stage({
        scene,
        canvas: $('kw-room'),
        live: $('kw-live'),
        sound: pkRoot.PolyKitKipSound.create(),
        channels: Channels,
        seen: () => Boolean(s) && WindowShown.isShown(),
        life: { has: () => false, busy: () => stage.bubble.open || Boolean(touch.press), late: () => false },
      });
      const { kip, room, sound, bubble } = stage;
      const touch = new pkRoot.PolyKitKipTouch.Touch({
        el: hit,
        kip,
        sound,
        toKip(e) {
          const r = scene.getBoundingClientRect();
          const [x, y] = room.toWorld(e.clientX - r.left, e.clientY - r.top);
          return [x - KIP.x, y - room.kipY(), false];
        },
        act: (name, detail) => (ACT[name] ? ACT[name](detail) : Voice.kipTouched(name, detail)),
        glasses: () => Object.keys(Data.PHOSPHOR_THEMES).filter(owns),
        dial: () => kip.dial,
      });
      WindowShown.onChange((shown) => {
        if (shown) return stage.wake();
        bubble.hide();
        return s && stopTape();
      });
      Voice.setKipStage('wardrobe', {
        visible: () => Boolean(s) && Boolean(room.cam) && WindowShown.isWatched(scene),
        busy: () => stage.bubble.open || Boolean(touch.press),
        show: (words) => stage.say(words, onBubbleButton),
      });
    }

    function onBubbleButton(id) {
      if (id === 'ok') return stage.kip.feel('happy', 1400);
      closeKipCustomizeModal();
      return Voice.kipDo(id);
    }

    // ---- choosing ------------------------------------------------------------------------------------------------------
    /** Saves part of his look and puts it on everywhere. */
    function save(patch) {
      s.custom = Levels.saveKipCustomization(patch, s.lv);
      Card.kipDressed();
      pkRoot.PolyKitKipPetBridge?.publish();
    }

    /** Everything about how he looks, so a surprise or a reset can be undone. His desk is left alone. */
    const wholeLook = (custom) => ({ ...Object.fromEntries(SINGLE.map((f) => [f, custom[f]])), accessories: { ...custom.accessories } });

    /** His line about something the first time it goes on, a happy face after that. */
    function reactTo(id) {
      const line = infoOf(id)?.line;
      if (line && !s.said.has(id)) {
        s.said.add(id);
        return say(line);
      }
      return Voice.kipReact('customizeOn') || stage.kip.feel(['happy', 'proud', 'shiny', 'cool'][Math.floor(Math.random() * 4)], 1800);
    }

    function putOn(field, id) {
      const on = isOn(field, id);
      if (field === 'accessories') {
        save({ accessories: wearing(s.custom.accessories, id, !on) });
        if (on) return Voice.kipReact('hatOff');
      } else if (field === 'away') {
        const spot = Extras.get(id)?.spot;
        const others = on || !spot ? [] : Extras.inRoom().filter((p) => p.spot === spot && p.id !== id).map((p) => [p.id, true]);
        save({ away: { ...Object.fromEntries(others), [awayKey(id)]: on } });
        if (on) return Voice.kipReact('customizeAway');
      } else if (field !== 'channel' && !on) save({ [field]: id });
      stage.kip.shake(3, 1);
      return reactTo(id);
    }

    /** A thing on a shelf was pressed. */
    function choose(field, id) {
      const secret = Boolean(infoOf(id)?.hint);
      const mine = owns(id);
      const wasTrying = s.pick?.trying && s.pick.field === field && s.pick.id === id;
      s.pick = { field, id, trying: !mine && !secret && !wasTrying };
      stage.sound.click();
      if (mine) putOn(field, id);
      else if (secret) stage.emote('dots', 'side');
      else if (s.pick.trying) Voice.kipReact('customizeLocked') || stage.kip.feel('shiny', 1800);
      if (wasTrying) s.pick = null;
      refresh();
      if (mine && field === 'place') fillTiles($('kip-customize-body')); // the same views, from there
    }

    // ---- presents ------------------------------------------------------------------------------------------------------
    function unwrap(id) {
      if (s.opened.has(id)) return;
      s.opened.add(id);
      Levels.markSeen([id]);
      Card.kipDressed();
    }

    function openPresent(id) {
      const { group } = placeOf(id);
      unwrap(id);
      s.pick = { field: group.field, id, trying: true };
      refresh();
      fillTile(tileOf(id));
      stage.party(22);
      reactTo(id);
    }

    function openAll() {
      for (const id of s.presents) unwrap(id);
      s.pick = null;
      showShelf('presents');
      stage.party(60);
      Voice.kipSays('customizeAll');
    }

    // ---- surprise and reset ----------------------------------------------------------------------------------------------
    const any = (list) => list[Math.floor(Math.random() * list.length)];

    function changeAll(patch, title, note, bank) {
      const before = wholeLook(s.custom);
      s.pick = null;
      save(patch);
      s.undo = { before, title, note };
      reload();
      stage.room.hop = 300;
      stage.kip.shake(5, 2);
      stage.sound.click();
      Voice.kipSays(bank);
    }

    const nothingOn = () => Object.fromEntries(wearIds().map((id) => [id, false]));

    function surprise() {
      const pick = (field) => any(Object.keys(TABLES[field]).filter(owns));
      const slotsOf = (slot) => [null, ...wearIds().filter((id) => slotOf(id) === slot && owns(id))];
      let accessories = nothingOn();
      for (const slot of new Set(wearIds().map(slotOf))) {
        const id = any(slotsOf(slot));
        if (id) accessories = wearing(accessories, id, true);
      }
      changeAll({ ...Object.fromEntries(SINGLE.map((f) => [f, pick(f)])), accessories }, 'Dressed by a dice', 'It has a good eye, for something with twenty one of them.', 'customizeSurprise');
    }

    function reset() {
      const accessories = nothingOn();
      changeAll({ shell: 'terracotta', phosphorTheme: 'amber', place: 'studio', windowScene: 'auto', tape: 'lofi', accessories }, 'As he came', 'Everything is off and back on its shelf. His desk is as you left it.', 'customizeReset');
    }

    // ---- the name plate under the room --------------------------------------------------------------------------------------
    const xpTo = (level) => Math.max(0, startOf(level) - s.progress.totalXp);
    const levelBar = (level) => {
      const bar = el('span', 'kip-xp', {}, el('i'));
      bar.firstChild.style.width = `${Math.min(100, Math.round((s.progress.totalXp / startOf(level)) * 100))}%`;
      return bar;
    };

    // On a button: to stop trying it, to try it, to put it on.
    const WORDS = { accessories: ['Take it off', 'Try it on', 'Put it on'], place: ['Go back', 'Have a look', 'Move in'], tape: ['Take it out', 'Play it', 'Put it in'] };
    const wordsOf = (field) => WORDS[field] || ['Put it back', 'Have a look', 'Use it'];
    const TOGGLES = { accessories: ['Take it off', 'Put it on'], away: ['Put it away', 'Put it out'] };

    /** { title, note, level (to earn it), button: [label, fn] } for what the plate is about now. */
    function plate() {
      const { pick, undo } = s;
      if (undo) {
        return { title: undo.title, note: undo.note, button: ['Undo', () => {
          save(undo.before);
          s.undo = null;
          reload();
        }] };
      }
      if (!pick) {
        const next = Levels.allUnlocks().find((u) => u.level > s.lv);
        if (!next) return { title: 'You have everything', note: 'Every level is done. He has run out of things to want.' };
        return { title: `Next: ${next.name}`, note: next.desc, level: next.level, button: placeOf(next.id) && [wordsOf(placeOf(next.id).group.field)[1], () => choose(placeOf(next.id).group.field, next.id)] };
      }
      const { field, id } = pick;
      const info = infoOf(id);
      const title = nameOf(field, id);
      if (!owns(id)) return info.hint ? { title: 'A secret', note: info.hint } : { title, note: info.desc, level: info.level, button: [wordsOf(field)[0], () => choose(field, id)] };
      const note = info?.desc || 'He has had this one since the start.';
      if (field === 'channel') return { title, note: `${note} Turn his dial to find it.` };
      const on = isOn(field, id);
      if (TOGGLES[field]) return { title, note, button: [TOGGLES[field][on ? 0 : 1], () => choose(field, id)] };
      return on ? { title, note } : { title, note, button: [wordsOf(field)[2], () => choose(field, id)] };
    }

    function paintPlate() {
      const { title, note, level, button } = plate();
      const words = el('div', 'kw-plate-text', {}, el('b', '', { textContent: title }), el('span', '', { textContent: note }));
      if (level) words.append(el('span', 'kw-togo', {}, levelBar(level), `Level ${level}, ${xpTo(level)} XP to go`));
      const kids = [words];
      if (button) kids.push(el('button', 'kw-button', { type: 'button', textContent: button[0], onclick: button[1] }));
      $('kw-plate').replaceChildren(...kids);
    }

    // ---- the shelves ---------------------------------------------------------------------------------------------------
    const tileOf = (id) => $('kip-customize-body').querySelector(`[data-id="${id}"]`);

    function tile(field, id, name) {
      const info = infoOf(id);
      const node = el('button', 'kw-tile', { type: 'button' }, el('span', 'kw-pic'), el('b', 'kw-name', { textContent: name }), el('span', 'kw-tag'));
      Object.assign(node.dataset, { field, id });
      if (info) node.title = info.hint && !owns(id) ? info.hint : info.desc;
      return node;
    }

    /** What a tile says now. Its picture is left alone, so a click never redraws a shelf. */
    function paintTile(node) {
      const { field, id } = node.dataset;
      const wrapped = node.classList.contains('is-present') && !s.opened.has(id);
      const mine = owns(id);
      const info = infoOf(id);
      const secret = !mine && Boolean(info?.hint);
      const on = mine && !wrapped && isOn(field, id);
      const trying = Boolean(s.pick?.trying && s.pick.field === field && s.pick.id === id);
      node.classList.toggle('is-wrapped', wrapped);
      node.classList.toggle('is-locked', !mine);
      node.classList.toggle('is-secret', secret);
      node.classList.toggle('is-on', on);
      node.classList.toggle('is-trying', trying);
      node.classList.toggle('is-picked', s.pick?.field === field && s.pick.id === id);
      node.setAttribute('aria-pressed', String(on));
      const name = nameOf(field, id);
      let label = secret ? 'Secret' : name;
      if (wrapped) label = 'Open me';
      node.querySelector('.kw-name').textContent = label;
      const tag = node.querySelector('.kw-tag');
      let text = '';
      if (wrapped) text = info.hint ? 'You found it' : `Level ${info.level}`;
      else if (trying && !mine) text = field === 'accessories' ? 'Trying it on' : 'Just looking';
      else if (!mine) text = secret ? 'Look for it' : `Level ${info.level}`;
      else if (on && field === 'accessories') text = 'Wearing it';
      else if (field === 'away') text = on ? 'Out' : 'Put away';
      else if (on) text = field === 'channel' ? 'On his dial' : 'In use';
      tag.textContent = text;
    }

    const cssPixel = () => {
      const ratio = pkRoot.devicePixelRatio || 1;
      return Math.max(1, Math.round(ratio)) / ratio;
    };

    const NEEDS_LOOK = { shell: ['phosphorTheme'], accessories: ['shell', 'phosphorTheme'], channel: ['phosphorTheme'], windowScene: ['place'] };

    async function drawPicture(field, id) {
      const key = [field, id, Extras.get(id)?.version, ...(NEEDS_LOOK[field] || []).map((f) => s.custom[f])].join('|');
      if (!pictures.has(key)) pictures.set(key, await picture(field, id, s.custom));
      return pictures.get(key);
    }

    /** Puts the right picture on a tile: a present, a question mark, or the thing. */
    async function fillTile(node) {
      const pic = node.querySelector('.kw-pic');
      const { field, id } = node.dataset;
      if (node.classList.contains('is-wrapped')) return pic.replaceChildren(svg('gift', 4));
      if (node.classList.contains('is-secret')) return pic.replaceChildren(svg('secret', 4));
      const c = await drawPicture(field, id);
      Object.assign(c.style, { width: `${PIC.w * cssPixel()}px`, height: `${PIC.h * cssPixel()}px` });
      pic.replaceChildren(c);
      return undefined;
    }

    /** Draws a shelf's pictures a few at a time, so opening one never stutters. */
    async function fillTiles(box) {
      let n = 0;
      for (const node of box.querySelectorAll('.kw-tile')) {
        if (!s || !node.isConnected) return;
        await fillTile(node);
        n += 1;
        if (n % 3 === 0) await new Promise((done) => { pkRoot.requestAnimationFrame(done); });
      }
    }

    function group(title, ...children) {
      return el('section', 'kw-group', {}, el('h4', '', { textContent: title }), ...children);
    }

    /** Fern only shows as big as he is; the sizes to come are still there to look forward to. */
    const shown = (id) => !PLANTS.includes(id) || !owns(id) || !PLANTS.slice(PLANTS.indexOf(id) + 1).some(owns);

    function shelfGroups(shelf) {
      return shelf.groups.map(({ title, field, table }) => {
        const ids = Object.keys(table).filter(shown).sort((a, b) => Number(owns(b)) - Number(owns(a)));
        return group(title, el('div', 'kw-tiles', {}, ...ids.map((id) => tile(field, id, table[id].name))));
      });
    }

    /** Choices addons add (api.kip.addChoice), on the shelf closest to what they are about. */
    function addonGroups(shelfId) {
      const tab = { wear: 'wardrobe', room: 'studio' }[shelfId];
      return (slots()?.kipChoices?.() || []).filter((c) => c.tab === tab).map((c) => {
        let current = '';
        try {
          current = String(c.value() ?? '');
        } catch (err) {
          console.error(`[addons] ${c.addonId} Kip choice:`, err);
        }
        const chips = c.options.map((o) => {
          const locked = s.lv < o.level;
          const chip = el('button', 'kw-button', {
            type: 'button',
            disabled: locked,
            textContent: locked ? `${o.label}, level ${o.level}` : o.label,
            onclick() {
              try {
                c.choose(o.id);
              } catch (err) {
                console.error(`[addons] ${c.addonId} Kip choice:`, err);
              }
              s.custom = Levels.loadKipCustomization(s.lv);
              Card.kipDressed();
              reload();
              say(o.line || `${o.label} it is.`);
            },
          });
          chip.setAttribute('aria-pressed', String(current === o.id));
          return chip;
        });
        const section = group(c.title, el('div', 'kw-chips', {}, ...chips));
        section.dataset.addonChoice = c.addonId;
        return section;
      });
    }

    function presentGroups() {
      const tiles = s.presents.map((id) => {
        const { group: g } = placeOf(id);
        const node = tile(g.field, id, g.table[id].name);
        node.classList.add('is-present');
        return node;
      });
      const left = s.presents.filter((id) => !s.opened.has(id)).length;
      const section = group(left ? 'New for Kip' : 'All open', el('div', 'kw-tiles', {}, ...tiles));
      if (left > 1) section.firstChild.append(el('button', 'kw-button', { type: 'button', textContent: 'Open them all', onclick: openAll }));
      return [section];
    }

    /** What every level gives. The ones to come first, then what addons gave. */
    function levelGroups() {
      const row = (u) => {
        const at = placeOf(u.id);
        const pic = el('span', 'kw-row-pic', {}, svg(at ? at.shelf.icon : 'star', 3));
        const words = el('span', 'kw-row-text', {}, el('b', '', { textContent: u.name }), el('span', '', { textContent: u.desc }));
        const kids = [el('span', 'kw-row-level', { textContent: `${u.level}` }), pic, words];
        if (!at) return el('div', 'kw-row', {}, ...kids);
        return el('button', 'kw-row', { type: 'button', title: wordsOf(at.group.field)[1], onclick: () => {
          showShelf(at.shelf.id);
          choose(at.group.field, u.id);
          tileOf(u.id).scrollIntoView({ block: 'center' });
        } }, ...kids);
      };
      const all = Levels.allUnlocks();
      const coming = all.filter((u) => u.level > s.lv);
      const earned = all.filter((u) => u.category === 'addon' && u.level <= s.lv);
      const secrets = [...Data.SECRETS, ...Extras.all().filter((p) => p.unlock?.hint).map((p) => infoOf(p.id))];
      const found = secrets.filter((u) => owns(u.id)).length;
      const hints = secrets.filter((u) => !owns(u.id)).map((u) => el('div', 'kw-row', {}, el('span', 'kw-row-level', { textContent: '?' }), el('span', 'kw-row-pic', {}, svg('secret', 3)), el('span', 'kw-row-text', {}, el('b', '', { textContent: 'A secret' }), el('span', '', { textContent: u.hint }))));
      return [
        ...(coming.length ? [group('Still to come', el('div', 'kw-rows', {}, ...coming.map(row)))] : []),
        ...(hints.length ? [group(`Secrets, ${found} of ${secrets.length} found`, el('div', 'kw-rows', {}, ...hints))] : []),
        ...(earned.length ? [group('Yours, from addons', el('div', 'kw-rows', {}, ...earned.map(row)))] : []),
      ];
    }

    function showShelf(id) {
      s.shelf = id;
      const box = $('kip-customize-body');
      const shelf = SHELVES.find((x) => x.id === id);
      let groups;
      if (id === 'presents') groups = presentGroups();
      else if (id === 'levels') groups = levelGroups();
      else groups = [...shelfGroups(shelf), ...addonGroups(id)];
      box.replaceChildren(...groups);
      box.scrollTop = 0;
      refresh();
      fillTiles(box);
    }

    function paintTabs() {
      const left = s.presents.filter((id) => !s.opened.has(id)).length;
      const tabs = [
        ...(s.presents.length ? [{ id: 'presents', label: 'New', icon: 'gift', count: left }] : []),
        ...SHELVES,
        { id: 'levels', label: 'Levels', icon: 'star' },
      ];
      const nodes = tabs.map((t) => {
        const on = t.id === s.shelf;
        const node = el('button', 'kw-tab', { type: 'button', id: `kw-tab-${t.id}`, tabIndex: on ? 0 : -1 }, svg(t.icon, t.icon === 'gift' ? 1 : 2), el('span', '', { textContent: t.label }));
        node.dataset.shelf = t.id;
        node.setAttribute('role', 'tab');
        node.setAttribute('aria-selected', String(on));
        node.setAttribute('aria-controls', 'kip-customize-body');
        if (t.count) node.append(el('i', 'kw-count', { textContent: String(t.count) }));
        return node;
      });
      const box = $('kw-tabs');
      const focused = box.contains(doc.activeElement);
      box.replaceChildren(...nodes);
      if (focused) $(`kw-tab-${s.shelf}`).focus();
      $('kip-customize-body').setAttribute('aria-labelledby', `kw-tab-${s.shelf}`);
    }

    /** After a click: what the tiles, tabs and plate say, and what he has on. */
    function refresh() {
      for (const node of $('kip-customize-body').querySelectorAll('.kw-tile')) paintTile(node);
      if (s.pick) s.undo = null;
      paintTabs();
      paintPlate();
      dressStage();
    }

    /** The same shelf again, when more than one thing on it changed. */
    function reload() {
      s.custom = Levels.loadKipCustomization(s.lv);
      showShelf(s.shelf);
    }

    // ---- the sheet -----------------------------------------------------------------------------------------------------
    function paintSound() {
      const button = $('btn-kw-sound');
      button.innerHTML = icon(stage.sound.on ? 'sound' : 'mute');
      button.setAttribute('aria-pressed', String(stage.sound.on));
      button.title = stage.sound.on ? 'Turn his sounds off' : 'Turn his sounds on, to hear his tapes';
    }

    function paintLevel() {
      const p = s.progress;
      $('kip-custom-level-badge').textContent = `Level ${p.level}, ${p.rankTitle}`;
      $('kw-xp-fill').style.width = `${p.pct}%`;
      $('kw-xp-text').textContent = `${p.inLevelXp} of ${p.span} XP`;
    }

    function openKipCustomizeModal() {
      const sheet = $('kip-customize-sheet');
      if (s || !sheet) return;
      const progress = Voice.computeCompanionProgress();
      const presents = Levels.unseen(progress.level);
      s = {
        progress, presents, lv: progress.level, custom: Levels.loadKipCustomization(progress.level),
        shelf: '', pick: null, undo: null, opened: new Set(), said: new Set(), place: '', from: doc.activeElement,
      };
      Card.hushKip();
      sheet.classList.remove('hidden');
      if (!stage) makeStage();
      stage.sound.on = Boolean(Voice.kipUi().sound);
      stage.room.kit = 'sit';
      Art.loadThings();
      paintSound();
      paintLevel();
      stage.fit();
      showShelf(presents.length ? 'presents' : SHELVES[0].id);
      $(`kw-tab-${s.shelf}`).focus();
      Voice.kipSays(presents.length ? 'customizePresents' : 'customizeWelcome');
    }

    function closeKipCustomizeModal() {
      if (!s) return;
      const { from } = s;
      stage.sound.stopTape();
      stage.bubble.hide();
      s = null;
      $('kip-customize-sheet').classList.add('hidden');
      if (from?.isConnected) from.focus();
    }

    const on = (id, type, fn) => $(id)?.addEventListener(type, fn);
    on('btn-kip-custom-close', 'click', closeKipCustomizeModal);
    on('btn-kip-custom-reset', 'click', reset);
    on('btn-kw-surprise', 'click', surprise);
    on('btn-kw-sound', 'click', () => {
      stage.sound.on = !stage.sound.on;
      Voice.kipUi({ sound: stage.sound.on });
      Card.kipDressed();
      paintSound();
      if (!stage.sound.on) stopTape();
      stage.sound.chirp();
    });
    on('kip-customize-sheet', 'click', (e) => {
      if (e.target === e.currentTarget) closeKipCustomizeModal();
    });
    on('kip-customize-body', 'click', (e) => {
      const node = e.target.closest('.kw-tile');
      if (!node) return;
      if (node.classList.contains('is-wrapped')) openPresent(node.dataset.id);
      else choose(node.dataset.field, node.dataset.id);
    });
    on('kw-tabs', 'click', (e) => {
      const tab = e.target.closest('.kw-tab');
      if (!tab) return;
      s.pick = null;
      showShelf(tab.dataset.shelf);
    });
    on('kw-tabs', 'keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const tabs = [...$('kw-tabs').children];
      const next = tabs[(tabs.findIndex((t) => t.dataset.shelf === s.shelf) + step + tabs.length) % tabs.length];
      s.pick = null;
      showShelf(next.dataset.shelf);
    });

    // An addon added, changed or took back a piece while the wardrobe is open.
    slots()?.onChange?.((what) => {
      if (!s || !['kipCosmetics', 'rollback'].includes(what)) return;
      s.pick = null;
      s.presents = s.presents.filter((id) => placeOf(id));
      reload();
    });

    return { openKipCustomizeModal, closeKipCustomizeModal };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'todayKipCustomize', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
