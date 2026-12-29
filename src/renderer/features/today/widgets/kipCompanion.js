// PolyKit renderer feature: Kip's card on Today. A live pixel room (kip/room.js) with Kip in it, and a row of desk
// drawers for what you do most: focus, review, tasks and whatever comes next. The card fits any size it is given: the
// room picks its own scale (Room.resize) and the drawers move or shorten with container queries
// (14-today-companion.css). What he says and why is in kipVoice.js.
(function attachPolyKitFeatureTodayKipCompanion(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
  const factory = pkRegistry.define('todayKipCompanion', function createTodayKipCompanionFeature(appCtx) {
    const { state, $ } = appCtx;
    const appApi = appCtx.api;
    const { TODAY_WIDGETS } = appApi;
    const Voice = appCtx.features.todayKipVoice;
    const Storage = pkRoot.PolyKitCompanionStorage;
    const Levels = pkRoot.PolyKitKipLevels;
    const Art = pkRoot.PolyKitKipArt;
    const Channels = pkRoot.PolyKitKipChannels;
    const Extras = pkRoot.PolyKitKipExtras;
    const { KIP, FACE } = pkRoot.PolyKitKipRoom;
    const { Stage } = pkRoot.PolyKitKipStage;
    const { icon } = pkRoot.PolyKitKipIcons;
    const { shortWait } = pkRoot.PolyKitKipDay;
    const WindowShown = pkRoot.PolyKitWindowShown;

    const YANK_PX = 10;
    const PETS_FOR_EARS = 10;
    const PONG_WIN = 5;
    const KIT_NAPS_AFTER = 4 * 60 * 1000;

    let c = null; // everything that lives while the card is mounted
    let out = false; // he is on the desktop

    const level = () => Number(Storage.get('level')) || 1;

    // ---- speaking on the card ------------------------------------------------------------------------------------------
    function show(words) {
      const { kip, life, stage } = c;
      if (!words.quiet) life.touched();
      if (words.quiet) c.kip.feel(c.kip.base, 0);
      else if (words.channel && kip.dial.includes(words.channel) && !kip.ctx.timer) life.visit(words.channel, 11000);
      else if (!['kip', 'timer'].includes(kip.chan) && words.title) kip.tune(life.home(), true);
      stage.say({ ...words, onDismiss: Voice.kipDismissed }, onBubbleButton);
    }

    const emote = (icon, face) => c.stage.emote(icon, face);

    function onBubbleButton(id) {
      if (id !== 'ok') return Voice.kipDo(id);
      c.kip.feel('happy', 1400);
      c.room.hop = 300;
      return c.sound.chirp();
    }

    const gesture = () => emote(['heart', 'note', 'dots', 'star'][Math.floor(Math.random() * 4)], 'smile');

    /** Something in the room was touched, or he was: words, or a gesture when he just answered that. */
    const react = (bank) => Voice.kipReact(bank) || gesture();
    const touched = (what, detail) => Voice.kipTouched(what, detail) || gesture();

    // ---- things in the room -------------------------------------------------------------------------------------------
    const USE = {
      lamp() {
        c.room.lamp = !c.room.lamp;
        c.room.nudge('lamp');
        c.sound.click();
        Voice.kipUi({ lampOn: c.room.lamp });
        react(c.room.lamp ? 'lamp_on' : 'lamp_off');
      },
      tape() {
        const on = !c.room.playing;
        playTape(on);
        const about = Math.random() < 0.3 ? 'speaker_on' : `dial_${c.custom.tape}`;
        react(on ? about : 'speaker_off');
      },
      mug() {
        c.room.steam = 3500;
        c.room.nudge('mug');
        react('mug');
      },
      plant() {
        c.room.nudge('plant');
        react('plant');
      },
      kit() {
        c.kitSeen = c.kip.t;
        if (c.room.kit === 'nap') {
          c.room.kit = 'sit';
          return react('kitWoken');
        }
        c.room.kitJoy = 1600;
        c.room.puff(264, 122, 'heart', 3);
        c.sound.coo();
        c.pets += 1;
        if (c.pets === PETS_FOR_EARS && Voice.kipSecret('fox_ears')) return Voice.kipTick();
        return react('kit');
      },
      keys: () => react('keys'),
      duck() {
        c.room.nudge('duck');
        react('duck');
      },
      window() {
        const views = Levels.windowsFor(level());
        const next = views[(views.indexOf(c.custom.windowScene) + 1) % views.length];
        Levels.saveKipCustomization({ windowScene: next }, level());
        dress();
        react({ night: 'window_stars' }[next] || `window_${next}`);
      },
      notes() {
        c.room.nudge('notes');
        c.life.visit('next', 8000);
        react('notes');
      },
      shelf: () => react('shelf'),
      trophy() {
        c.room.nudge('trophy');
        c.room.puff(92, 62, 'confetti', 10);
        react('trophy');
      },
      clock: () => react('clock'),
      polaroids() {
        c.room.nudge('polaroids');
        react('polaroids');
      },
      onair: () => react('onair'),
    };

    /** An addon's thing on his desk was pressed. */
    function usePiece(piece) {
      c.room.press(piece);
      if (piece.puff === 'heart') c.sound.coo();
      else c.sound.click();
      piece.onPress?.();
    }

    function playTape(on) {
      c.room.playing = on;
      c.kip.bop = on;
      if (on) c.sound.playTape(c.custom.tape);
      else c.sound.stopTape();
      layoutSpots();
    }

    /** One real button over each thing, so the room works with a keyboard and a screen reader. */
    function layoutSpots() {
      if (!c.room.cam) return;
      const box = $('kip-spots');
      const have = new Map([...box.children].map((b) => [b.dataset.id, b]));
      for (const s of c.room.spots()) {
        let b = have.get(s.id);
        have.delete(s.id);
        if (!b) {
          b = pkRoot.document.createElement('button');
          b.type = 'button';
          b.dataset.id = s.id;
          box.append(b);
        }
        if (b.getAttribute('aria-label') !== s.label) b.setAttribute('aria-label', s.label);
        Object.assign(b.style, { left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px` });
      }
      for (const b of have.values()) b.remove();
      const [x, y] = c.room.toBox(KIP.x + 1, KIP.y + 4);
      const k = c.room.cam.scale;
      Object.assign($('kip-touch').style, { left: `${x}px`, top: `${y}px`, width: `${100 * k}px`, height: `${84 * k}px` });
    }

    // ---- touching Kip -------------------------------------------------------------------------------------------------
    const ACT = {
      wake: () => c.life.touched(),
      poke(streak) {
        c.room.hop = 300;
        if (streak % 5 === 0) return Voice.kipSays('screenStreak', { vars: { streak } });
        return streak === 1 || streak % 2 ? Voice.kipSays('screen') : emote('bang', 'squeeze');
      },
      pet() {
        c.room.puff(FACE.x, KIP.y + 32, 'heart', 4);
        touched('pet');
      },
      antenna: () => touched('antenna'),
      tassel: () => touched('tassel'),
      glass(id) {
        c.kip.feel('shiny', 1200);
        touched('glass', { id });
      },
      channel() { c.life.backAt = 0; },
      art() {
        touched('art', { art: Channels.CHANNELS.draw.pack() });
      },
      press(what) {
        if (what === 'focus') Voice.kipDo('focus');
        else if (what === 'timer') Voice.kipDo('timer');
        else if (what === 'review') Voice.kipDo('review');
        else if (what === 'page') c.life.touched();
        else if (what === 'clear') emote('tick', 'proud');
        else if (what === 'feed') touched('feed');
        else if (what === 'fire' || what === 'warp') c.sound.click();
      },
    };

    // ---- how it all looks ---------------------------------------------------------------------------------------------
    /** Puts on what the wardrobe says, and sets up the room to match. */
    function dress() {
      const lv = level();
      const custom = Levels.loadKipCustomization(lv);
      const { kip, room } = c;
      const tapeChanged = c.custom && c.custom.tape !== custom.tape;
      c.custom = custom;
      kip.dress(custom);
      kip.dial = Levels.channelsFor(lv, custom.secrets);
      if (![...kip.dial, 'saver'].includes(kip.chan)) kip.tune('kip', true);
      room.furnish((id) => Levels.owns(id, lv) && !custom.away[id.startsWith('succulent_') ? 'succulent_1' : id]);
      room.tape = custom.tape;
      if (tapeChanged && room.playing) c.sound.playTape(custom.tape);
      if (custom.place !== c.place) {
        c.place = custom.place;
        Art.loadRoom(custom.place).then(() => {
          if (!c || c.place !== custom.place) return;
          room.place = custom.place;
          c.root.dataset.place = custom.place;
          layoutSpots();
        });
      }
      setTime();
      layoutSpots();
    }

    /** The clock, the window and the daylight. */
    function setTime() {
      const hour = c.room.setSky(c.custom.windowScene);
      c.late = hour < 5 || hour >= 23.5;
    }

    const setText = (id, text) => {
      const el = $(id);
      if (el.textContent !== text) el.textContent = text;
    };
    const setIcon = (id, name) => {
      const el = $(id);
      if (el.dataset.icon === name) return;
      el.dataset.icon = name;
      el.innerHTML = icon(name);
    };

    /** The drawers: a picture, the number that matters and what a press does. */
    function paintDrawers() {
      const day = Voice.kipDay();
      const timer = Voice.kipTimer();
      const pomo = state.pomodoro || {};
      const running = Boolean(pomo.active);
      const clock = timer && `${Math.floor(timer.left / 60)}:${String(timer.left % 60).padStart(2, '0')}`;
      setIcon('kip-focus-icon', running && !pomo.paused ? 'pause' : running ? 'play' : 'focus');
      setText('kip-focus-main', running ? clock : `${Number(pomo.config?.focus_minutes) || 25} min`);
      let press = 'Start focus';
      if (running) press = pomo.paused ? 'Go on' : 'Pause';
      setText('kip-focus-sub', press);
      setText('kip-review-main', day.due ? `${day.due} card${day.due === 1 ? '' : 's'}` : 'All done');
      let review = 'Review now';
      if (!day.due) review = day.cards ? 'Practice' : 'Study Hub';
      setText('kip-review-sub', review);
      setText('kip-tasks-main', `${day.openTasks} task${day.openTasks === 1 ? '' : 's'}`);
      setText('kip-tasks-sub', day.dueToday ? `${day.dueToday} for today` : 'Open list');
      const [page] = day.pages;
      setIcon('kip-next-icon', page ? page.kind : 'free');
      setText('kip-next-main', page ? page.title : 'Nothing next');
      const wait = page && page.when !== 'NOW' && page.when !== 'now' ? `in ${page.when}` : 'now';
      let next = day.hasSchedule ? 'Enjoy it' : 'Add a timetable';
      if (page) next = page.detail ? `${wait}, ${page.detail}` : wait;
      setText('kip-next-sub', next);
      $('btn-kip-next').title = page ? `${page.title}, ${next}` : next;
    }

    function paintLevel() {
      const p = Voice.computeCompanionProgress();
      setText('dash-companion-level-pill', `Level ${p.level}`);
      $('dash-companion-xp-fill').style.width = `${p.pct}%`;
      const badge = $('btn-kip-customize');
      badge.title = `${p.rankTitle}, ${p.inLevelXp} of ${p.span} XP to level ${p.level + 1}. Open the wardrobe`;
      badge.classList.toggle('has-new', Levels.unseen(p.level).length > 0);
      const pieces = Extras.stamp(p.level); // an addon's piece may have been earned since
      if (p.level !== c.level || pieces !== c.pieces) {
        Object.assign(c, { level: p.level, pieces });
        dress();
      }
    }

    /** His lamp, sounds, drawing and look, once what is stored has loaded (the card is there before that). */
    function settle() {
      c.settled = true;
      const ui = Voice.kipUi();
      c.sound.on = Boolean(ui.sound);
      c.room.lamp = ui.lampOn !== false;
      Channels.CHANNELS.draw.unpack(ui.art);
      paintSound();
      dress();
    }

    /** Called whenever something he shows may have changed (tasks, cards, the timer, the wardrobe, an addon). */
    function renderDeskCompanionCard() {
      if (!Storage.isReady()) return;
      Voice.kipTick();
      if (!c) return;
      if (!c.settled) settle();
      const { kip, life } = c;
      kip.ctx = Voice.kipChannels();
      const running = Boolean(kip.ctx.timer);
      if (running !== c.running) {
        c.running = running;
        kip.tune(life.home(), true);
        life.backAt = 0;
      }
      c.room.focusing = Voice.kipIsFocusing();
      kip.shade = c.room.focusing && !Levels.owns('headphones', level());
      kip.mood(Voice.kipMood());
      paintLevel();
      paintDrawers();
    }

    // ---- the loop -----------------------------------------------------------------------------------------------------
    const seen = () => Boolean(c && c.inView && c.w.shown && WindowShown.isShown());

    /** Whether he may speak: only to somebody who has PolyKit in front of them and his room in sight. */
    const watched = () => seen() && WindowShown.isWatched($('kip-scene'));
    /** What he was just saying ends when they look away. News that stands there silently may stay. */
    const stopTalking = () => { if (c?.bubble.speaking && !watched()) c.bubble.hide(); };

    /** Each drawn frame: Kit falls asleep when nobody pets him. */
    function onStep() {
      if (c.kip.t - c.kitSeen > KIT_NAPS_AFTER || (c.late && c.kip.t - c.kitSeen > 60000)) c.room.kit = 'nap';
    }

    /** Once a second: the numbers on the drawers and his timer. */
    function tick() {
      stopTalking();
      if (!seen()) return;
      c.kip.ctx.timer = Voice.kipTimer();
      setTime();
      paintDrawers();
    }

    /** Whether the pointer is over the card. */
    function isOver(e) {
      const r = c.root.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    }

    // ---- setting up ---------------------------------------------------------------------------------------------------
    function bindButtons(signal) {
      const on = (id, fn) => $(id).addEventListener('click', fn, { signal });
      on('btn-kip-customize', () => Voice.kipDo('wardrobe'));
      on('btn-kip-focus', () => Voice.kipDo('pause'));
      on('btn-dash-start-review', () => Voice.kipDo('review'));
      on('btn-kip-tasks', () => Voice.kipDo('tasks'));
      on('btn-kip-next', () => {
        const [page] = Voice.kipDay().pages;
        if (page || Voice.kipDay().hasSchedule) Voice.kipDo('page', page);
        else appApi.switchView('settings');
      });
      on('btn-kip-sound', () => {
        c.sound.on = !c.sound.on;
        Voice.kipUi({ sound: c.sound.on });
        paintSound();
        if (!c.sound.on) hushKip();
        c.sound.chirp();
      });
      const spots = $('kip-spots');
      const spotOf = (e) => e.target.closest('button')?.dataset.id || null;
      spots.addEventListener('click', (e) => {
        const id = spotOf(e);
        if (!id) return;
        c.life.touched();
        const piece = Extras.get(id);
        if (piece) usePiece(piece);
        else USE[id]();
        layoutSpots();
      }, { signal });
      for (const type of ['pointerover', 'focusin']) spots.addEventListener(type, (e) => { c.room.hover = spotOf(e); }, { signal });
      for (const type of ['pointerleave', 'focusout']) spots.addEventListener(type, () => { c.room.hover = null; }, { signal });
    }

    function paintSound() {
      const { on } = c.sound;
      setIcon('btn-kip-sound', on ? 'sound' : 'mute');
      $('btn-kip-sound').setAttribute('aria-pressed', String(on));
      $('btn-kip-sound').title = on ? 'Turn his sounds off' : 'Turn his sounds on';
    }

    function startTick(w) {
      if (w.kipTick) return;
      w.kipTick = w.timers.setInterval(tick, 1000);
    }

    function stopTick(w) {
      if (!w.kipTick) return;
      w.timers.clearInterval(w.kipTick);
      w.kipTick = null;
    }

    function mount(root, w) {
      const scene = $('kip-scene');
      const sound = pkRoot.PolyKitKipSound.create();
      const stage = new Stage({
        scene,
        canvas: $('kip-room'),
        live: $('kip-live'),
        sound,
        channels: Channels,
        seen,
        onStep,
        onFit: layoutSpots,
        life: {
          saver: true,
          has: (id) => kip.dial.includes(id),
          busy: () => bubble.speaking || out || Boolean(c.touch.press),
          late: () => c.late,
        },
      });
      const { kip, room, bubble, life } = stage;
      c = { root, w, stage, kip, room, scene, sound, bubble, life, custom: null, place: '', level: 0, pieces: '', pets: 0, kitSeen: 0, running: false, settled: false, inView: true, late: false };
      room.home = !out;
      c.touch = new pkRoot.PolyKitKipTouch.Touch({
        el: $('kip-touch'),
        kip,
        sound,
        toKip(e) {
          const r = scene.getBoundingClientRect();
          const [x, y] = room.toWorld(e.clientX - r.left, e.clientY - r.top);
          return [x - KIP.x, y - room.kipY(), false];
        },
        act: (name, detail) => ACT[name](detail),
        glasses: () => Object.keys(pkRoot.PolyKitKipData.PHOSPHOR_THEMES).filter((id) => Levels.owns(id, level())),
        dial: () => kip.dial,
        drag: {
          threshold: YANK_PX,
          canStart: () => Boolean(pkRoot.PolyKitKipPetBridge),
          start: () => pkRoot.PolyKitKipPetBridge.yank(),
          end: (e, cancelled) => pkRoot.PolyKitKipPetBridge.letGo(!cancelled && isOver(e)),
        },
      });
      kip.onCorner = () => {
        emote('star', 'gasp');
        Voice.kipTouched('corner');
      };
      kip.onPong = (yours, [his, you]) => {
        if (yours) return touched(you >= PONG_WIN && you > his ? 'pongWin' : 'pongYou');
        return touched('pongMe');
      };
      Voice.setKipStage('card', {
        visible: () => !out && watched() && Boolean(c.room.cam),
        busy: () => c.bubble.speaking || Boolean(c.touch.press),
        held: () => (c.bubble.open && c.bubble.o.stay ? c.bubble.o.text : ''),
        release: () => c.bubble.hide(),
        show,
      });
      for (const [id, name] of [['kip-level-icon', 'hanger'], ['btn-kip-menu', 'out'], ['kip-review-icon', 'cards'], ['kip-tasks-icon', 'tasks']]) setIcon(id, name);
      bindButtons(w.signal);
      paintSound();
      dress();
      Art.loadThings();

      const view = new pkRoot.IntersectionObserver((entries) => {
        if (!c) return;
        c.inView = entries[entries.length - 1].isIntersecting;
        stage.wake();
      });
      view.observe(scene);
      w.signal.addEventListener('abort', () => view.disconnect());
      WindowShown.onChange((shown) => {
        if (!shown) return leave();
        renderDeskCompanionCard();
        return stage.wake();
      }, { signal: w.signal });
      pkRoot.addEventListener('blur', stopTalking, { signal: w.signal });
      pkRoot.document.addEventListener('polykit:pomodoro', () => c && renderDeskCompanionCard(), { signal: w.signal });
      w.shown = state.view === 'dashboard';
      if (w.shown) startTick(w);
      stage.wake();
    }

    function unmount(w) {
      if (!c) return;
      stopTick(w);
      Voice.setKipStage('card', null);
      c.touch.destroy();
      c.stage.dispose();
      c = null;
    }

    /** He left for the desktop, or came home. The desk stays and keeps its place for him. */
    function setKipOut(next) {
      if (next === out) return;
      const cameHome = !next;
      out = next;
      if (!c) return;
      c.root.classList.toggle('is-kip-out', out);
      c.room.home = !out;
      c.bubble.hide();
      if (!cameHome) return;
      c.room.hop = 300;
      Channels.CHANNELS.draw.unpack(Voice.kipUi().art);
      dress();
      Voice.kipSays('home');
    }

    TODAY_WIDGETS.registerWidget({
      id: 'kip-companion',
      title: 'Kip',
      order: 100,
      defaultSize: { w: 6, h: 10 },
      minSize: { w: 4, h: 4 },
      fill: true, // the room and its drawers take whatever size the card has
      root: (doc) => doc.getElementById('dash-companion-card'),
      mount,
      update: () => renderDeskCompanionCard(),
      unmount,
      onShow(w) {
        w.shown = true;
        startTick(w);
        renderDeskCompanionCard();
        c?.stage.wake();
      },
      onHide(w) {
        w.shown = false;
        stopTick(w);
        leave();
      },
    });
    TODAY_WIDGETS.mount('kip-companion');

    // What an addon adds to his wardrobe, changes or takes back shows at once.
    pkRoot.PolyKitAddonSlots?.onChange?.((what) => {
      if (!['kipCosmetics', 'rollback'].includes(what)) return;
      kipDressed();
      pkRoot.PolyKitKipPetBridge?.publish();
    });

    // So does what was brought from another computer.
    appCtx.polykit?.companion?.onChanged?.((brought) => {
      Storage.take(brought);
      if (c) Channels.CHANNELS.draw.unpack(Voice.kipUi().art);
      kipDressed();
      pkRoot.PolyKitKipPetBridge?.publish();
    });

    /** The wardrobe changed something: put it on now. */
    function kipDressed() {
      if (!c) return;
      c.sound.on = Boolean(Voice.kipUi().sound);
      paintSound();
      dress();
      renderDeskCompanionCard();
    }

    /** Stops the tape: nobody can see its button any more, or the wardrobe is open, where tapes can be tried. */
    function hushKip() {
      if (c?.room.playing) playTape(false);
    }

    /** Today is gone from sight (another page, or the window minimized or closed), so he goes quiet. */
    function leave() {
      c?.bubble.hide();
      hushKip();
    }

    return { renderDeskCompanionCard, setKipOut, kipDressed, hushKip };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'todayKipCompanion', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
