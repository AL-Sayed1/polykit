(function (root) {
  'use strict';

  // Kip data/levels/scene live in ./kip/*.js (Stage R4); this file keeps dialogue, UI state and message selection
  // and re-exports the full public API as window.PolyKitCompanion.
  const data = root.PolyKitKipData || require('./kip/data.js');
  const levels = root.PolyKitKipLevels || require('./kip/levels.js');
  const scene = root.PolyKitKipScene || require('./kip/scene.js');
  const deadlines = root.PolyKitKipDeadlines || require('./kip/deadlineMemory.js');
  const companionStorage = root.PolyKitCompanionStorage || require('./core/companionStorage.js');
  const {
    STORAGE_KEY,
    KIP_CUSTOM_STORAGE_KEY,
    KIP_CELEBRATED_LEVEL_KEY,
    BASE_VIBES,
    VIBES,
    BASE_WEATHERS,
    WEATHERS,
    POKE_FACES,
    VIBE_LABELS,
    PROGRESSION_TITLES,
    PHOSPHOR_THEMES,
    KIP_ACCESSORIES,
    WINDOW_SCENES,
    ARCADE_FLAIRS,
    LEVEL_UNLOCKS,
    CELEBRATION_ANIMATIONS,
    EXPRESSION_CATALOG,
    noDashes,
    fillTemplate,
    MESSAGE_BANK,
    CUSTOMIZE_DIALOGUES,
  } = data;
  const {
    getProgressionTitle,
    getUnlockedPerks,
    getNewlyUnlockedPerks,
    getEffectiveVibes,
    getEffectiveWeathers,
    resolvePhosphorTheme,
    loadKipCustomization,
    saveKipCustomization,
  } = levels;
  const { buildScreenFaceContent, buildCompanionSceneSvg } = scene;

  function buildLevelUpDialogue(newLevel, newlyUnlockedPerks = [], rng = Math.random) {
    const lv = Math.max(2, Number(newLevel) || 2);
    const rankTitle = getProgressionTitle(lv);
    const perks = Array.isArray(newlyUnlockedPerks) && newlyUnlockedPerks.length
      ? newlyUnlockedPerks
      : LEVEL_UNLOCKS.filter((p) => p.level === lv);
    const unlockedText = perks.length
      ? perks.map((p) => p.name).join(' and ')
      : `fresh ${rankTitle} studio polish`;
    const pool = MESSAGE_BANK.levelUp;
    const pick = pool[Math.floor((typeof rng === 'function' ? rng() : Math.random()) * pool.length)];
    return fillTemplate(pick, { newLevel: lv, rankTitle, unlockedText });
  }

  function pickRandomCelebration(rng = Math.random) {
    const r = typeof rng === 'function' ? rng() : Math.random();
    const idx = Math.max(0, Math.min(CELEBRATION_ANIMATIONS.length - 1, Math.floor(r * CELEBRATION_ANIMATIONS.length)));
    return CELEBRATION_ANIMATIONS[idx];
  }

  function buildCustomizeDialogue(event = 'welcome', detail = {}, rng = Math.random) {
    const r = typeof rng === 'function' ? rng() : Math.random();
    const pick = (pool) => pool[Math.floor(Math.max(0, Math.min(0.9999, r)) * pool.length)];
    const rankTitle = getProgressionTitle(detail.level || 1);
    const itemId = String(detail.id || '');
    let raw = '';
    if (event === 'welcome') {
      raw = pick(MESSAGE_BANK.customizeWelcome);
    } else if (event === 'poke') {
      raw = pick(MESSAGE_BANK.customizePreviewPoke);
    } else if (event === 'reset') {
      raw = pick(MESSAGE_BANK.customizeReset);
    } else if (CUSTOMIZE_DIALOGUES[event]) {
      const bucket = CUSTOMIZE_DIALOGUES[event][itemId];
      if (Array.isArray(bucket) && bucket.length) {
        raw = pick(bucket);
      } else {
        const all = Object.values(CUSTOMIZE_DIALOGUES[event]).flat();
        raw = all.length ? pick(all) : pick(MESSAGE_BANK.customizeWelcome);
      }
    } else {
      raw = pick(MESSAGE_BANK.customizeWelcome);
    }
    return fillTemplate(raw, { rankTitle, itemId });
  }

  function getAllMessageTemplates() {
    const all = [];
    for (const key of Object.keys(MESSAGE_BANK)) {
      for (const item of MESSAGE_BANK[key]) {
        if (item !== '{examDeckNote}') all.push(item);
      }
    }
    for (const grp of Object.values(CUSTOMIZE_DIALOGUES)) {
      for (const pool of Object.values(grp)) {
        for (const item of pool) all.push(item);
      }
    }
    return all;
  }

  function getMessageCatalogStats() {
    const list = getAllMessageTemplates();
    const unique = Array.from(new Set(list));
    const emDashCount = unique.filter((m) => /[\u2014\u2013]/.test(m)).length;
    return {
      total: unique.length,
      categories: Object.keys(MESSAGE_BANK).length,
      emDashCount,
      templates: unique,
    };
  }

  function getExpressionCatalog() {
    return [...EXPRESSION_CATALOG];
  }

  function loadUiState() {
    const defaults = {
      vibe: 'study',
      lampOn: true,
      weather: 'rain',
      speakerOn: true,
      pokeFace: null,
      pokeIndex: 0,
      pokeStreak: 0,
      steamBoost: false,
      tasselSwing: false,
      noteFlip: false,
      dialStep: 0,
      recentMessages: [],
    };
    try {
          const parsed = companionStorage.get('ui') || {};
          if (VIBES.includes(parsed.vibe)) {
            defaults.vibe = parsed.vibe;
            defaults.dialStep = VIBES.indexOf(parsed.vibe);
          }
          if (typeof parsed.lampOn === 'boolean') defaults.lampOn = parsed.lampOn;
          if (WEATHERS.includes(parsed.weather)) defaults.weather = parsed.weather;
          if (typeof parsed.speakerOn === 'boolean') defaults.speakerOn = parsed.speakerOn;
    } catch {}
    return defaults;
  }

  function saveUiState(ui) {
    if (!ui) return;
    companionStorage.set('ui', {
      vibe: ui.vibe,
      lampOn: ui.lampOn,
      weather: ui.weather,
      speakerOn: ui.speakerOn,
    });
  }

  function pickNonRepeating(pool, uiState) {
    const clean = pool.map((x) => noDashes(x).trim()).filter(Boolean);
    if (!clean.length) return 'Systems warm and ready.';
    const recent = Array.isArray(uiState?.recentMessages) ? uiState.recentMessages : [];
    const fresh = clean.filter((m) => !recent.includes(m));
    const source = fresh.length ? fresh : clean;
    const picked = source[Math.floor(Math.random() * source.length)];
    if (uiState) {
      uiState.recentMessages = [...recent.slice(-8), picked];
    }
    return picked;
  }

  function buildTemplateVars(ctx = {}) {
    const dueCards = Number(ctx.dueCards || 0);
    const examDeckCards = Number(ctx.examDeckCards || 0);
    const urgentCount = Number(ctx.urgentCount || 0);
    const att = ctx.tightestAtt || null;
    const skipsLeft = Number(att?.skipsLeft ?? 4);
    const hr = Number.isFinite(ctx.hr) ? ctx.hr : new Date().getHours();
    const hourLabel = hr === 0 ? 'midnight' : hr < 12 ? `${hr} AM` : hr === 12 ? '12 PM' : `${hr - 12} PM`;
    const nextHr = (hr + 1) % 24;
    const nextHourLabel = nextHr === 0 ? 'midnight' : nextHr < 12 ? `${nextHr} AM` : nextHr === 12 ? '12 PM' : `${nextHr - 12} PM`;
    const todayClass = ctx.todayClass || null;
    const soonest = ctx.soonestClass || null;
    const pomo = ctx.pomodoro || {};
    const unreadCount = Number(ctx.unreadMessages || 0);
    const completedToday = Number(ctx.completedTasks || 0);

    return {
      examTitle: ctx.nextExam?.title || 'your upcoming exam',
      examCourse: ctx.nextExam?.courseCode || 'COURSE',
      examTag: ctx.examTag || 'soon',
      urgentCount: urgentCount || 1,
      urgentPlural: urgentCount === 1 ? '' : 's',
      urgentTitle: ctx.urgentTitle || 'your next deadline',
      dueCards,
      duePlural: dueCards === 1 ? '' : 's',
      reviewedToday: Number(ctx.reviewedToday || 0),
      streakDays: Number(ctx.streakDays || 0),
      deckCount: Number(ctx.deckCount || 1),
      examDeckNote:
        examDeckCards > 0
          ? `${examDeckCards} card${examDeckCards === 1 ? '' : 's'} sit inside Exam-priority decks. Tackle those first!`
          : `Clear ${dueCards} waiting Study Hub card${dueCards === 1 ? '' : 's'} to keep FSRS green.`,
      attCourse: att?.course || 'your course',
      attPct: Number(att?.pct || 0).toFixed(1).replace(/\.0$/, ''),
      skipsLeft,
      skipPlural: skipsLeft === 1 ? '' : 's',
      skipClassPlural: skipsLeft === 1 ? '' : 'es',
      classCourse: todayClass?.course || 'Next class',
      classLoc: todayClass?.location || 'campus',
      classCd: ctx.classCountdown || 'soon',
      classStatusLine: todayClass?.inProgress
        ? `${todayClass.course} is in session at ${todayClass.location} right now.`
        : todayClass
          ? `${todayClass.course} begins ${ctx.classCountdown || 'soon'} in ${todayClass.location}.`
          : 'Classes done for today!',
      soonestLabel: soonest ? `${soonest.course} on ${soonest.day} ${soonest.time}` : 'a clean schedule',
      hourLabel,
      nextHourLabel,
      streak: Number(ctx.pokeStreak || 2),
      pomoTime: pomo.timeText || '25:00',
      pomoCycle: Number(pomo.cycle || 1),
      pomoTotalCycles: Number(pomo.totalCycles || 4),
      pomoLabel: pomo.label || 'your study block',
      gpa: ctx.gpa !== undefined && ctx.gpa !== null ? Number(ctx.gpa).toFixed(2) : '3.75',
      unreadCount,
      unreadPlural: unreadCount === 1 ? '' : 's',
      completedToday,
      completedPlural: completedToday === 1 ? '' : 's',
      dayName: ctx.dayName || 'the weekend',
    };
  }

  // Lines are dealt one topic at a time, so Kip never repeats a single alert back to back.
  function buildContextMessages(ctx = {}) {
    const vars = buildTemplateVars(ctx);
    const topics = [];
    // `lineSeed` moves the window along each pool, so every line gets its turn; 0 starts at the top.
    const seed = Math.max(0, Math.trunc(Number(ctx.lineSeed) || 0));
    const addPool = (key, max = 4) => {
      const list = MESSAGE_BANK[key] || [];
      const take = Math.min(max, list.length);
      const start = take ? (seed * take) % list.length : 0;
      topics.push(Array.from({ length: take }, (_, i) => fillTemplate(list[(start + i) % list.length], vars)));
    };

    const pomo = ctx.pomodoro || {};
    if (pomo.active && pomo.phase === 'focus') {
      addPool('pomodoroFocus', 6);
    } else if (pomo.active && (pomo.phase === 'short_break' || pomo.phase === 'long_break')) {
      addPool('pomodoroBreak', 6);
    } else if (pomo.justCompleted) {
      addPool('pomodoroComplete', 5);
    }

    if (ctx.nextExam && ctx.examHoursLeft !== null && ctx.examHoursLeft <= 24) {
      addPool('examTomorrow', 3);
    } else if (ctx.nextExam && ctx.examHoursLeft !== null && ctx.examHoursLeft <= 168) {
      addPool('exam', 3);
    }
    // Deadline lines belong to the deadline turn only, so they cannot leak into the other turns.
    if (Number(ctx.urgentCount || 0) > 0 && (!ctx.mood || ctx.mood === 'urgent_sweat')) {
      addPool('urgent', 3);
      if (ctx.mood) return topics[topics.length - 1].map((s) => noDashes(s).trim());
    }
    if (Number(ctx.dueCards || 0) > 0) {
      addPool('due', 5);
    }
    if (ctx.tightestAtt && ctx.tightestAtt.pct > 0 && ctx.tightestAtt.skipsLeft <= 5) {
      addPool('attendance', 4);
    } else if (ctx.hasAttendance && (!ctx.tightestAtt || ctx.tightestAtt.pct < 12)) {
      addPool('attendanceSafe', 2);
    }
    if (ctx.isLateNight) {
      addPool('lateNight', 4);
    } else if (Number.isFinite(ctx.hr) && ctx.hr >= 5 && ctx.hr < 10) {
      addPool('morningEarly', 3);
    } else if (Number.isFinite(ctx.hr) && ctx.hr >= 13 && ctx.hr < 17) {
      addPool('afternoonSlump', 2);
    }
    if (ctx.isWeekend) {
      addPool('weekend', 3);
    }
    if (ctx.todayClass?.inProgress) {
      addPool('classInProgress', 4);
    } else if (ctx.todayClass) {
      addPool('classNext', 4);
    } else if (ctx.hasSchedule) {
      addPool('classDone', 3);
    }
    if (Number(ctx.streakDays || 0) >= 3) {
      addPool('streakFire', 3);
    }
    if (Number(ctx.gpa || 0) >= 3.5) {
      addPool('highGpa', 2);
    }
    if (Number(ctx.unreadMessages || 0) > 0) {
      addPool('inboxUnread', 2);
    }
    if (ctx.allTasksDone) {
      addPool('allTasksDone', 2);
    }
    if (ctx.dayName === 'Monday') addPool('monday', 2);
    if (ctx.dayName === 'Friday') addPool('friday', 2);
    if (Number(ctx.completedTasks || 0) >= 1 && !ctx.allTasksDone) addPool('tasksMomentum', 2);
    if (Number(ctx.reviewedToday || 0) >= 10 && !Number(ctx.dueCards || 0)) addPool('reviewedGood', 2);
    addPool('chill', topics.length ? 4 : 8);
    addPool('notes', 2);

    const out = [];
    for (let i = 0; topics.some((lines) => i < lines.length); i++) {
      for (const lines of topics) if (i < lines.length) out.push(lines[i]);
    }
    return Array.from(new Set(out.map((s) => noDashes(s).trim()).filter(Boolean)));
  }

  function resolveExpression(ctx = {}, uiState = {}) {
    const pomo = ctx.pomodoro || {};
    const hr = Number.isFinite(ctx.hr) ? ctx.hr : new Date().getHours();
    const vibe = uiState?.vibe || 'study';
    const weather = uiState?.weather || 'rain';
    const lampOn = uiState?.lampOn !== false;

    // 1. Live Pomodoro overrides
    if (pomo.justCompleted) {
      return { expression: 'pomodoro_done', label: 'Sprint Done', pillTone: 'pill-ok' };
    }
    if (pomo.active && !pomo.paused) {
      if (pomo.phase === 'short_break' || pomo.phase === 'long_break') {
        return { expression: 'pomodoro_break', label: 'Break Timer', pillTone: 'pill-ok' };
      }
      return { expression: 'pomodoro_focus', label: 'Focus Timer', pillTone: 'pill-urgent' };
    }

    // Alerts (deadlines, caps, class) open the rotation and return every fourth turn; the turns in
    // between go to whatever else applies, so one worry never pins Kip's face.
    const alerts = [];
    const calm = [];

    // 2. Urgent deadlines & critical caps
    if (ctx.nextExam && ctx.examHoursLeft !== null && ctx.examHoursLeft <= 24) {
      alerts.push({ expression: 'exam_crunch', label: 'Exam <24h', pillTone: 'pill-urgent' });
    }
    if (Number(ctx.urgentCount || 0) > 0) {
      alerts.push({ expression: 'urgent_sweat', label: 'Deadline Crunch', pillTone: 'pill-urgent' });
    }
    if (ctx.tightestAtt && (ctx.tightestAtt.pct >= 25 || ctx.tightestAtt.skipsLeft <= 0)) {
      alerts.push({ expression: 'attendance_critical', label: '25% Cap Alert', pillTone: 'pill-urgent' });
    }
    if (ctx.tightestAtt && (ctx.tightestAtt.pct >= 15 || ctx.tightestAtt.skipsLeft <= 4)) {
      alerts.push({ expression: 'attendance_warn', label: 'Watch Cap', pillTone: 'pill-warning' });
    }

    // 3. Time of day & live classes
    if (ctx.isLateNight) {
      alerts.push({ expression: 'late_sleep', label: 'Late Standby', pillTone: 'pill-accent' });
    }
    if (ctx.todayClass?.inProgress) {
      alerts.push({ expression: 'in_class_notes', label: 'In Class', pillTone: 'pill-accent' });
    }
    if (ctx.todayClass && Number.isFinite(ctx.classMinutesLeft) && ctx.classMinutesLeft <= 25) {
      alerts.push({ expression: 'class_soon', label: 'Class Soon', pillTone: 'pill-accent' });
    }

    // 4. Exam prep & study momentum
    if ((ctx.examHoursLeft !== null && ctx.examHoursLeft <= 168) || Number(ctx.examDeckCount || 0) > 0) {
      calm.push({ expression: 'exam_coffee', label: 'Exam Coffee', pillTone: 'pill-accent' });
    }
    if (Number(ctx.streakDays || 0) >= 3) {
      calm.push({ expression: 'streak_fire', label: `${ctx.streakDays}d Streak`, pillTone: 'pill-accent' });
    }
    if (vibe === 'caffeine') {
      calm.push({ expression: 'caffeine_wired', label: 'Karak Boost', pillTone: 'pill-accent' });
    }
    if (vibe === 'brew') {
      calm.push({ expression: 'artisan_sip', label: 'Artisan Brew', pillTone: 'pill-accent' });
    }
    if (vibe === 'synth') {
      calm.push({ expression: 'vibing_beats', label: 'Midnight Synth', pillTone: 'pill-ok' });
    }
    if (Number(ctx.unreadMessages || 0) > 0) {
      calm.push({ expression: 'inbox_mail', label: 'Inbox Mail', pillTone: 'pill-accent' });
    }
    if (Number(ctx.dueCards || 0) > 0) {
      calm.push({ expression: 'due_study', label: 'Review Ready', pillTone: 'pill-accent' });
    }

    // 5. Positive achievements & calm states
    if (ctx.allTasksDone && Number(ctx.reviewedToday || 0) > 0) {
      calm.push({ expression: 'victory_stars', label: 'Queue Zero', pillTone: 'pill-ok' });
    }
    if (Number(ctx.gpa || 0) >= 3.7) {
      calm.push({ expression: 'gpa_honor', label: 'Honor Roll', pillTone: 'pill-ok' });
    }
    if (ctx.hasAttendance && (!ctx.tightestAtt || ctx.tightestAtt.pct <= 2)) {
      calm.push({ expression: 'attendance_perfect', label: '100% Att', pillTone: 'pill-ok' });
    }
    if (Number(ctx.completedTasks || 0) >= 2) {
      calm.push({ expression: 'smug_coder', label: 'Shipping', pillTone: 'pill-ok' });
    }
    if (ctx.isWeekend) {
      calm.push({ expression: 'weekend_shades', label: 'Weekend', pillTone: 'pill-ok' });
    }
    if (hr >= 5 && hr < 8) {
      calm.push({ expression: 'morning_yawn', label: 'Early Boot', pillTone: 'pill-accent' });
    }
    if (hr >= 8 && hr < 11) {
      calm.push({ expression: 'morning_bright', label: 'Fresh Morning', pillTone: 'pill-ok' });
    }
    if (hr >= 13 && hr < 17) {
      calm.push({ expression: 'afternoon_tea', label: 'PM Cruise', pillTone: 'pill-accent' });
    }
    if (!lampOn) {
      calm.push({ expression: 'lamp_dark_glow', label: 'Low Light', pillTone: 'pill-accent' });
    }
    if (vibe === 'lofi') {
      calm.push({ expression: 'chill_headphones', label: 'Lo-Fi Chill', pillTone: 'pill-ok' });
    }
    if (weather === 'stars') {
      calm.push({ expression: 'starry_dream', label: 'Starry Desk', pillTone: 'pill-ok' });
    }
    if (weather === 'sunset') {
      calm.push({ expression: 'sunset_glow', label: 'Golden Hour', pillTone: 'pill-accent' });
    }
    if (weather === 'rain') {
      calm.push({ expression: 'rainy_cozy', label: 'Rainy Studio', pillTone: 'pill-ok' });
    }
    calm.push({ expression: 'deep_think', label: 'Ready', pillTone: 'pill-accent' });
  
    const slot = Math.max(0, Math.floor(Number(ctx.moodSlot) || 0));
    if (!alerts.length) return calm[slot % calm.length];
    if (slot % 4 === 0) return alerts[(slot / 4) % alerts.length];
    return calm[(slot - 1 - Math.floor(slot / 4)) % calm.length];
  }

  function pickInteractionMessage(hit, ctx = {}, uiState = null) {
    const vars = buildTemplateVars({ ...ctx, pokeStreak: uiState?.pokeStreak || 1 });
    let pool = [];

    if (hit === 'screen') {
      if ((uiState?.pokeStreak || 0) >= 4) {
        pool = MESSAGE_BANK.screenStreak;
      } else {
        pool = [...MESSAGE_BANK.screen, ...buildContextMessages(ctx).slice(0, 4)];
      }
    } else if (hit === 'dial') {
      const key =
        uiState?.vibe === 'lofi'
          ? 'dial_lofi'
          : uiState?.vibe === 'caffeine'
            ? 'dial_caffeine'
            : uiState?.vibe === 'synth'
              ? 'dial_synth'
              : uiState?.vibe === 'brew'
                ? 'dial_brew'
                : 'dial_study';
      pool = MESSAGE_BANK[key] || MESSAGE_BANK.dial_study;
    } else if (hit === 'lamp') {
      pool = MESSAGE_BANK[uiState?.lampOn ? 'lamp_on' : 'lamp_off'];
    } else if (hit === 'mug') {
      pool = MESSAGE_BANK.mug;
    } else if (hit === 'speaker') {
      pool = MESSAGE_BANK[uiState?.speakerOn ? 'speaker_on' : 'speaker_off'];
    } else if (hit === 'window') {
      const key =
        uiState?.weather === 'stars'
          ? 'window_stars'
          : uiState?.weather === 'sunset'
            ? 'window_sunset'
            : uiState?.weather === 'shooting_stars'
              ? 'window_shooting_stars'
              : uiState?.weather === 'skyline_lights'
                ? 'window_skyline_lights'
                : 'window_rain';
      pool = MESSAGE_BANK[key] || MESSAGE_BANK.window_rain;
    } else if (hit === 'notes') {
      pool = MESSAGE_BANK.notes;
    } else if (hit === 'tassel') {
      pool = MESSAGE_BANK.tassel;
    } else {
      pool = buildContextMessages(ctx);
    }

    const hydrated = pool.map((tpl) => fillTemplate(tpl, vars));
    return pickNonRepeating(hydrated, uiState);
  }

  function applyInteraction(hit, uiState, level = 1) {
    const next = { ...uiState };
    const availVibes = getEffectiveVibes(level);
    const availWeathers = getEffectiveWeathers(level);
    if (hit === 'dial') {
      const idx = (availVibes.indexOf(next.vibe) + 1) % availVibes.length;
      next.vibe = availVibes[idx];
      next.dialStep = Number(next.dialStep || 0) + 1;
      if (next.vibe === 'lofi' || next.vibe === 'synth') next.speakerOn = true;
      if (next.vibe === 'caffeine' || next.vibe === 'brew') next.steamBoost = true;
    } else if (hit === 'lamp') {
      next.lampOn = !next.lampOn;
    } else if (hit === 'window') {
      const idx = (availWeathers.indexOf(next.weather) + 1) % availWeathers.length;
      next.weather = availWeathers[idx];
    } else if (hit === 'speaker') {
      next.speakerOn = !next.speakerOn;
    } else if (hit === 'screen') {
      next.pokeStreak = Number(next.pokeStreak || 0) + 1;
      const idx = Number(next.pokeIndex || 0) % POKE_FACES.length;
      next.pokeFace = next.pokeStreak >= 5 ? 'dizzy_poke' : next.pokeStreak >= 4 ? 'flustered' : POKE_FACES[idx];
      next.pokeIndex = idx + 1;
    } else if (hit === 'mug') {
      next.steamBoost = true;
    } else if (hit === 'tassel') {
      next.tasselSwing = true;
    } else if (hit === 'notes') {
      next.noteFlip = true;
    }
    saveUiState(next);
    return next;
  }


  const api = {
    KIP_CUSTOM_STORAGE_KEY,
    KIP_CELEBRATED_LEVEL_KEY,
    BASE_VIBES,
    VIBES,
    BASE_WEATHERS,
    WEATHERS,
    VIBE_LABELS,
    PROGRESSION_TITLES,
    PHOSPHOR_THEMES,
    KIP_ACCESSORIES,
    WINDOW_SCENES,
    ARCADE_FLAIRS,
    LEVEL_UNLOCKS,
    CELEBRATION_ANIMATIONS,
    EXPRESSION_CATALOG,
    MESSAGE_BANK,
    CUSTOMIZE_DIALOGUES,
    getAllMessageTemplates,
    getMessageCatalogStats,
    getExpressionCatalog,
    getProgressionTitle,
    getUnlockedPerks,
    getNewlyUnlockedPerks,
    getEffectiveVibes,
    getEffectiveWeathers,
    resolvePhosphorTheme,
    loadKipCustomization,
    saveKipCustomization,
    buildLevelUpDialogue,
    buildCustomizeDialogue,
    pickRandomCelebration,
    buildScreenFaceContent,
    updatePomodoroScreen: root.PolyKitKipPomodoroScreen?.updatePomodoroScreen,
    pomodoroScreenView: root.PolyKitKipPomodoroScreen?.timeScreen,
    loadUiState,
    saveUiState,
    buildContextMessages,
    resolveExpression,
    ...deadlines,
    pickInteractionMessage,
    applyInteraction,
    buildCompanionSceneSvg,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PolyKitCompanion = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
