// Kip Break Arcade: game catalog, per-game options, Kip quips and text helpers.
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});

  const ARCADE_STORAGE_KEY = 'polykit_arcade_stats_v1';
  // Kip level that opens each locked mini-game; every other game is available from Lv 1.
  const GAME_UNLOCK_LEVELS = Object.freeze({ lofi_tapper: 4, signal_untangle: 7 });
  const COUNTDOWN_GAMES = ['late_lecture', 'lofi_tapper', 'cup_shuffle'];
  const GAMES_WITH_ONSCREEN_KIP = ['late_lecture', 'cup_shuffle', 'signal_untangle', 'lofi_tapper'];
  const LATE_LECTURE_BOUNDS = { W: 880, H: 360, GROUND_Y: 298 };

  const ARCADE_PHOSPHOR_MAP = {
    amber: { primary: '#FFBE55', glow: '#E09132', secondary: '#FFF3D1', top: '#2D1D10', bot: '#120B06' },
    mint: { primary: '#7CF2B8', glow: '#3EC987', secondary: '#E0FFF0', top: '#0E291D', bot: '#06110C' },
    coral: { primary: '#FF9678', glow: '#E05A40', secondary: '#FFE5DD', top: '#2E1510', bot: '#130705' },
    ice: { primary: '#84D9FF', glow: '#4BA3DC', secondary: '#E5F7FF', top: '#0E2233', bot: '#050C14' },
    paper: { primary: '#F5EFE4', glow: '#C4B9A9', secondary: '#FFFFFF', top: '#27231E', bot: '#100E0B' },
  };

  function readActiveKipCustom() {
    try {
      const Comp = typeof window !== 'undefined' ? window.PolyKitCompanion : null;
      if (Comp && typeof Comp.loadKipCustomization === 'function') {
        return Comp.loadKipCustomization(99);
      }
    } catch {}
    return { phosphorTheme: 'amber', accessories: {}, windowScene: 'auto', arcadeFlair: 'classic' };
  }

  const GAMES = [
    {
      id: 'coffee_drop',
      title: 'Coffee Drop',
      shortTitle: 'Coffee Drop',
      badge: 'PHYSICS MERGE',
      tagline: 'Drop and merge coffee items up to the Golden Grad Cap.',
      controls: 'Move mouse or A/D to aim, Click or Space to drop.',
    },
    {
      id: 'cup_shuffle',
      title: 'Espresso Cup Shuffle',
      shortTitle: 'Cup Shuffle',
      badge: 'SHELL GAME',
      tagline: 'Track the Golden Bean as cups scale from 3 up to 5.',
      controls: 'Click a cup or press 1 to 5 to guess.',
    },
    {
      id: 'signal_untangle',
      title: "Untangle Kip's Signal",
      shortTitle: 'Signal Puzzle',
      badge: 'CIRCUIT PUZZLE',
      tagline: 'Rotate traces to power Kip back on. Grids grow and the clock gets tighter.',
      controls: 'Click any tile or use Arrows + Space to rotate 90 degrees.',
    },
    {
      id: 'late_lecture',
      title: 'Late to Lecture',
      shortTitle: 'CRT Runner',
      badge: 'ENDLESS RUNNER',
      tagline: 'Hop textbooks and warning signs, duck paper planes.',
      controls: 'Space/Up/W/Click to jump (hold for height), Down/S to duck or drop.',
    },
    {
      id: 'lofi_tapper',
      title: 'Lo-Fi Beat Tapper',
      shortTitle: 'Lo-Fi Tapper',
      badge: '3-LANE RHYTHM',
      tagline: 'Tap and hold falling amber notes synced to lo-fi chimes.',
      controls: 'Tap or hold A / S / D, Left / Down / Right, or click pads.',
    },
  ];

  const DIFFICULTIES = ['easy', 'normal', 'hard'];

  // Lo-Fi's 4-lane letter keys, left lane to right. The arrow keys (Left, Down, Up, Right) always work too.
  const LOFI_KEY_LAYOUTS = Object.freeze({
    asdf: Object.freeze(['A', 'S', 'D', 'F']),
    dfjk: Object.freeze(['D', 'F', 'J', 'K']),
  });
  const getLofiKeys = (layout) => LOFI_KEY_LAYOUTS[layout] || LOFI_KEY_LAYOUTS.asdf;

  const COFFEE_TIERS = [
    { name: 'Coffee Bean', short: 'Bean', radius: 15, color: '#6E381B', rim: '#C97B4B', points: 4, asset: '../../assets/arcade/coffee/tier_0_bean.png' },
    { name: 'Cardamom Pod', short: 'Pod', radius: 20, color: '#678B4B', rim: '#A3C47C', points: 8, asset: '../../assets/arcade/coffee/tier_1_cardamom.png' },
    { name: 'Espresso Shot', short: 'Shot', radius: 26, color: '#A84B24', rim: '#F2985D', points: 16, asset: '../../assets/arcade/coffee/tier_2_espresso.png' },
    { name: 'Karak Cup', short: 'Karak', radius: 33, color: '#D98932', rim: '#FFD180', points: 32, asset: '../../assets/arcade/coffee/tier_3_karak.png' },
    { name: 'Ceramic Mug', short: 'Mug', radius: 41, color: '#C94D33', rim: '#FF9E7D', points: 64, asset: '../../assets/arcade/coffee/tier_4_mug.png' },
    { name: 'Iced Latte', short: 'Latte', radius: 50, color: '#4B969E', rim: '#8AD7DF', points: 128, asset: '../../assets/arcade/coffee/tier_5_latte.png' },
    { name: 'Study Flask', short: 'Flask', radius: 60, color: '#8E6EB8', rim: '#C5A9EC', points: 256, asset: '../../assets/arcade/coffee/tier_6_flask.png' },
    { name: 'Golden Grad Cap', short: 'Grad Cap', radius: 72, color: '#E09132', rim: '#FFE08A', points: 512, asset: '../../assets/arcade/coffee/tier_7_gradcap.png' },
  ];

  const GAME_CONFIGS = {
    coffee_drop: {
      difficulties: {
        easy: { label: 'Easy', summary: 'Lower bounce, slower gravity, and extra overflow grace.' },
        normal: { label: 'Normal', summary: 'Balanced physics and classic tank height.' },
        hard: { label: 'Hard', summary: 'Snappier drops, higher bounce, and tighter overflow grace.' },
      },
      options: [
        {
          key: 'aimGuide',
          label: 'Drop Aim Guide',
          default: 'on',
          choices: [
            { value: 'on', label: 'Visible Guide' },
            { value: 'off', label: 'Clean View' },
          ],
        },
        {
          key: 'physicsFeel',
          label: 'Physics Feel',
          default: 'smooth',
          choices: [
            { value: 'smooth', label: 'Smooth Settle' },
            { value: 'bouncy', label: 'Bouncy Tank' },
          ],
        },
      ],
    },
    cup_shuffle: {
      difficulties: {
        easy: { label: 'Easy', summary: 'Starts with 3 cups, grows to 4 max with relaxed swaps.' },
        normal: { label: 'Normal', summary: 'Scales from 3 to 5 cups at a steady pace.' },
        hard: { label: 'Hard', summary: 'Starts with 4 cups, reaches 5 early, crisp swap rhythm.' },
      },
      options: [
        {
          key: 'cupStyle',
          label: 'Cup Finish',
          default: 'terracotta',
          choices: [
            { value: 'terracotta', label: 'Terracotta' },
            { value: 'ceramic', label: 'Ivory Ceramic' },
            { value: 'brass', label: 'Brushed Brass' },
          ],
        },
        {
          key: 'swapMotion',
          label: 'Swap Motion',
          default: 'arc',
          choices: [
            { value: 'arc', label: 'Wide Arcs' },
            { value: 'slide', label: 'Tight Slides' },
          ],
        },
      ],
    },
    signal_untangle: {
      difficulties: {
        easy: { label: 'Easy', summary: '50s clock, grids grow slowly from 3x3 to 5x5.' },
        normal: { label: 'Normal', summary: '35s clock, 3x3 up to 6x6 with ever longer paths.' },
        hard: { label: 'Hard', summary: '30s clock, starts on 4x4 and reaches 6x6 fast.' },
      },
      options: [
        {
          key: 'powerGlow',
          label: 'Live Trace Glow',
          default: 'on',
          choices: [
            { value: 'on', label: 'Lit Traces' },
            { value: 'off', label: 'Blind Solve' },
          ],
        },
        {
          key: 'phosphorTheme',
          label: 'CRT Phosphor',
          default: 'amber',
          choices: [
            { value: 'amber', label: 'Warm Amber' },
            { value: 'mint', label: 'Studio Mint' },
          ],
        },
      ],
    },
    late_lecture: {
      difficulties: {
        easy: { label: 'Easy', summary: 'Slower ramp and a lower top speed.' },
        normal: { label: 'Normal', summary: 'Classic endless-runner pace: steady ramp from a jog to a sprint.' },
        hard: { label: 'Hard', summary: 'Quicker start and a faster ramp to the same top speed.' },
      },
      options: [
        {
          key: 'backdrop',
          label: 'Campus Sky',
          default: 'sunset',
          choices: [
            { value: 'sunset', label: 'Amber Dusk' },
            { value: 'midnight', label: 'Starry Night' },
            { value: 'dawn', label: 'Early Dawn' },
          ],
        },
        {
          key: 'shields',
          label: 'Espresso Shields',
          default: 'off',
          choices: [
            { value: 'off', label: 'Classic Run' },
            { value: 'on', label: 'One Spare Hit' },
          ],
        },
      ],
    },
    lofi_tapper: {
      difficulties: {
        easy: { label: 'Easy', summary: 'Forgiving hit timing, gentle scroll, and relaxed Hold Notes.' },
        normal: { label: 'Normal', summary: 'Balanced groove with generous hit timing and flowing Holds.' },
        hard: { label: 'Hard', summary: '4 lanes with tighter timing and brisk Holds.' },
        hardcore: { label: 'Hardcore', summary: '4 lanes, tightest timing, 1 life. Endless, and it speeds up sooner and further.' },
      },
      options: [
        {
          key: 'playMode',
          lockedOn: { hardcore: 'Hardcore is always endless with one life.' },
          label: 'Track Mode',
          default: 'timed',
          choices: [
            { value: 'timed', label: 'Timed (45s)' },
            { value: 'strikes', label: '3-Strike Endless' },
          ],
        },
        {
          key: 'laneKeys',
          label: 'Lane Keys',
          onlyOn: ['hard', 'hardcore'],
          default: 'asdf',
          choices: Object.entries(LOFI_KEY_LAYOUTS).map(([value, keys]) => ({ value, label: keys.join(' ') })),
        },
        {
          key: 'noteSpeed',
          label: 'Note Scroll',
          default: 'standard',
          choices: [
            { value: 'relaxed', label: 'Relaxed' },
            { value: 'standard', label: 'Standard' },
            { value: 'brisk', label: 'Brisk' },
          ],
        },
        {
          key: 'synthTone',
          label: 'Synth Chime',
          default: 'chime',
          choices: [
            { value: 'chime', label: 'Soft Chime' },
            { value: 'rhodes', label: 'Warm Rhodes' },
            { value: 'muted', label: 'Visual Only' },
          ],
        },
      ],
    },
  };

  const BREAK_OVER_QUIPS = {
    coffee_drop: [
      'Break bell rang! Finish pouring this tank and hop back to focus when ready.',
      'Espresso timer says break is up! Save your high score whenever you finish this round.',
      'Kip checked the kettle clock: break ended! Next study sprint awaits after this pour.',
      'Amber clock chimes! Wrap up your merges and take that cozy coffee boost back to notes.',
      'Break over, barista! One last Golden Grad Cap push or pause to jump right back to study.',
    ],
    cup_shuffle: [
      'Break timer finished! Track the Golden Bean one more round or head back to focus.',
      'Desk clock dinged! Ready for the next study block once your cup streak wraps.',
      'Pomodoro break is up! Cash in this streak and bring those sharp eyes back to class.',
      'Break bell chimed! Wrap up this shuffle guess whenever you are ready to study again.',
      'Time to trade mugs for flashcards! Finish this round safely before jumping back in.',
    ],
    signal_untangle: [
      'Signal calibrated! Break time is over whenever you wrap up this circuit board.',
      'Break clock rang! Finish routing power to my screen and let us tackle next cycle.',
      'Amber trace complete enough! Head back to your desk queue once you save this circuit.',
      'Pomodoro break ended! Wrap this tile puzzle up and carry the focus spark onward.',
      'Pin 4 hums steady, and the break bell just rang! Finish this trace then back to study.',
    ],
    late_lecture: [
      'Class bell rang! Finish this campus dash and head straight back into focus.',
      'Pomodoro break is up! Wrap up your sprint score before the next study block starts.',
      'Lecturer just opened the slides! Finish dodging those warning signs and return to focus.',
      'Break timer finished! Tuck away this runner streak and jump back into today\'s queue.',
      'End of break! Land safely from this run and let us crush the next study sprint.',
    ],
    lofi_tapper: [
      'Side A break ended! Finish holding this chord and queue up the next focus sprint.',
      'Break bell hit right on the downbeat! Wrap this track when you are ready to focus.',
      'Tape deck clicked! Break time is over, finish this groove and hop back to study.',
      'Pomodoro break wrapped! Ride out the combo and head back to desk focus cleanly.',
      'Lo-fi outro playing: break finished! Bring this calm rhythm into your next sprint.',
    ],
  };

  const GAME_QUIPS = {
    coffee_drop: {
      start: [
        'Tank glass polished! Merge matching brews up to the Golden Grad Cap.',
        'Drop items gently. Overflowing the red line ends the shift!',
      ],
      milestone: [
        'Sweet merge! That espresso aroma just boosted my phosphor.',
        'Combo brew! Keep stacking toward the Golden Grad Cap.',
      ],
      finish: [
        'Nice pour! Score {score} logged on the CRT scoreboard.',
        'Tank full! {score} points brewed cleanly during break.',
      ],
    },
    cup_shuffle: {
      start: [
        'Watch closely! I hid the Golden Bean under a terracotta cup.',
        'Eyes on the bean! Extra cups join the desk as rounds climb.',
      ],
      milestone: [
        'Sharp eyes! Round {score} cleared cleanly.',
        'Spot on! You tracked the Golden Bean across every swap.',
      ],
      finish: [
        'Sleight of handle got you! Final shuffle score: {score}.',
        'Good eyes! You scored {score} tracking the Golden Bean.',
      ],
    },
    signal_untangle: {
      start: [
        'Static on Pin 4! Start with a warm-up 3x3 trace to wake my screen.',
        'Rotate the amber traces so current reaches my CRT face.',
      ],
      milestone: [
        'Signal restored! +10s bonus time and a bigger circuit board!',
        'Clean trace! My phosphor beam snapped right back into focus.',
      ],
      finish: [
        'Timer up! You routed {score} points of clean amber signal.',
        'Circuit shift done! Score {score} saved to Arcade memory.',
      ],
    },
    late_lecture: {
      start: [
        'Warm-up trot! Space or Click to jump, hold it longer to jump higher.',
        'Lacing up my boots! Down ducks under the paper planes.',
      ],
      milestone: [
        'Another hundred! The pace keeps creeping up.',
        'Clean running! Keep the campus sprint alive!',
      ],
      finish: [
        'Tripped on campus! You sprinted for {score} points.',
        'Made it {score} points across the CRT campus skyline!',
      ],
    },
    lofi_tapper: {
      start: [
        'Easy warm-up groove! Tap A, S, D on single orbs and hold on long bars.',
        'Catch the falling amber beats inside the hit bar.',
      ],
      milestone: [
        'Locked into the groove! Hold notes light up the phosphor beam.',
        'Smooth timing! My scanlines are bobbing to the beat.',
      ],
      finish: [
        'Side A finished! You hit {score} rhythm points.',
        'Chill tape wrapped cleanly with {score} points!',
      ],
    },
    newBest: [
      'NEW PERSONAL BEST! {score} points and +{xp} Kip XP awarded!',
      'Arcade record shattered ({score})! Kip gained +{xp} XP!',
    ],
    generalDone: [
      'Break game complete! +{xp} Kip XP added to your desk buddy.',
      'Nice break sprint! Kip earned +{xp} XP.',
    ],
    freeBest: [
      'PRACTICE BEST! {score} points logged locally (0 XP in free play).',
    ],
    freeDone: [
      'Practice run complete! Score {score} logged locally (0 XP in free play).',
    ],
  };

  function noDashes(str) {
    return String(str || '').replace(/[\u2014\u2013]/g, ', ');
  }

  function formatQuip(tpl, vars = {}) {
    return noDashes(
      String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''))
    );
  }

  function getArcadeTextAudit() {
    const texts = [];
    for (const g of GAMES) {
      texts.push(g.title, g.shortTitle, g.badge, g.tagline, g.controls);
      const cfg = GAME_CONFIGS[g.id];
      if (cfg) {
        for (const d of Object.keys(cfg.difficulties || {})) {
          if (cfg.difficulties[d]) {
            texts.push(cfg.difficulties[d].label, cfg.difficulties[d].summary);
          }
        }
        for (const opt of cfg.options || []) {
          texts.push(opt.label);
          for (const ch of opt.choices || []) {
            texts.push(ch.label);
          }
        }
      }
    }
    for (const t of COFFEE_TIERS) {
      texts.push(t.name, t.short);
    }
    for (const k of Object.keys(GAME_QUIPS)) {
      const val = GAME_QUIPS[k];
      if (Array.isArray(val)) {
        texts.push(...val);
      } else if (val && typeof val === 'object') {
        for (const sub of Object.keys(val)) {
          if (Array.isArray(val[sub])) texts.push(...val[sub]);
        }
      }
    }
    for (const k of Object.keys(BREAK_OVER_QUIPS)) {
      if (Array.isArray(BREAK_OVER_QUIPS[k])) texts.push(...BREAK_OVER_QUIPS[k]);
    }
    const emDashCount = texts.filter((s) => /[\u2014\u2013]/.test(String(s || ''))).length;
    return { totalTexts: texts.length, emDashCount };
  }

  function getGameMeta(gameId) {
    return GAMES.find((g) => g.id === gameId) || GAMES[0];
  }

  // Pass the game id to also accept a tier only that game has (Lo-Fi's Hardcore).
  function normalizeDifficulty(diff, gameId = null) {
    return DIFFICULTIES.includes(diff) || (gameId && GAME_CONFIGS[gameId]?.difficulties?.[diff]) ? diff : 'normal';
  }

  function defaultGamePrefsFor(gameId) {
    const out = { difficulty: 'normal' };
    const cfg = GAME_CONFIGS[gameId];
    for (const opt of cfg?.options || []) {
      out[opt.key] = opt.default;
    }
    return out;
  }

  const api = {
    ARCADE_STORAGE_KEY,
    GAME_UNLOCK_LEVELS,
    COUNTDOWN_GAMES,
    GAMES_WITH_ONSCREEN_KIP,
    LATE_LECTURE_BOUNDS,
    ARCADE_PHOSPHOR_MAP,
    readActiveKipCustom,
    GAMES,
    DIFFICULTIES,
    LOFI_KEY_LAYOUTS,
    getLofiKeys,
    COFFEE_TIERS,
    GAME_CONFIGS,
    BREAK_OVER_QUIPS,
    GAME_QUIPS,
    noDashes,
    formatQuip,
    getArcadeTextAudit,
    getGameMeta,
    normalizeDifficulty,
    defaultGamePrefsFor,
  };
  parts.catalog = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
