// Main-window side of desktop Kip's utilities: what his petals and bubbles do, the countdown, focus mode and the
// things he mentions (Pomodoro, exams, the next class, eye breaks). It reads only data the app already holds.
(function (root) {
  'use strict';
  const noDashes = (s) => String(s || '').replace(/\s*[\u2013\u2014]\s*/g, ', ');
  const IDLE_LINES = ['I am right here if you need me.', 'Tell me when it is time to focus.', 'The desktop is quiet. I like it.', 'Need a quick task? Click me.'];
  const EXAM_BUCKETS_H = [1, 3, 6, 24, 48];
  const FIRST_IDLE_SEC = 10 * 60; // small talk is rare: once after ten minutes, then every 20 to 40
  const IDLE_GAP_SEC = 20 * 60;

  function create({ appCtx, speak, changed, isPopped }) {
    const { polykit, state } = appCtx;
    const appApi = appCtx.api;
    const doc = root.document;
    const Reminders = root.PolyKitKipReminders;
    const Comp = root.PolyKitCompanion;
    const examBucket = new Map();
    const classSaid = new Set();
    let prevPomo = null;
    let focusSec = 0;
    let focusSeen = 0;
    let eyeBreaks = 0;
    let nextIdleAt = FIRST_IDLE_SEC;

    const announce = () => doc.dispatchEvent(new CustomEvent('polykit:pomodoro', { detail: {} }));
    const focusing = () => {
      const p = state.pomodoro;
      return Boolean(p && p.active && !p.paused && p.phase === 'focus');
    };

    // ---- actions -----------------------------------------------------------------------------------------------
    function togglePomodoro() {
      const timer = appCtx.features && appCtx.features.pomodoro;
      if (!timer) return;
      const p = state.pomodoro;
      if (p.paused) timer.resumePomodoroTimer();
      else if (p.active) timer.pausePomodoroTimer();
      else timer.startPomodoroPhase();
    }

    function setCountdown(minutes) {
      state.kipCountdown = Reminders.startCountdown(minutes);
      announce();
      changed();
    }

    function openFromBubble(act) {
      if (act.kind === 'pomodoro') return togglePomodoro();
      if (act.kind === 'tasks') return appApi.switchView('tasks');
      if (act.kind === 'study') {
        appApi.switchView('study');
        return appApi.loadStudyHub();
      }
      if (act.kind === 'today') return appApi.switchView('dashboard');
      if (act.kind === 'course' && act.courseId) {
        const item = { providerId: act.providerId, kind: 'courses', id: act.courseId, courseId: act.courseId };
        if (global.PolyKitAddonSlots?.courseworkOpenItem?.(item)) return undefined;
        return appApi.switchView('dashboard');
      }
      appApi.switchView('dashboard');
      if (act.kind === 'timetable') return doc.getElementById('dash-university-schedule')?.scrollIntoView({ block: 'center' });
      return undefined;
    }

    function runAction({ id, payload = {} }) {
      if (id === 'togglePomodoro') return togglePomodoro();
      if (id === 'timer') return setCountdown(payload.minutes);
      if (id === 'bubble') return openFromBubble(payload);
      if (id === 'studyHub') {
        appApi.switchView('study');
        return appApi.loadStudyHub();
      }
      return undefined;
    }

    // ---- what Kip's window shows -------------------------------------------------------------------------------
    /** Countdown, study badge and the focus look. `custom` is Kip's current customization. */
    function extras(level, custom) {
      const left = Reminders.countdownLeft(state.kipCountdown);
      const quiet = focusing();
      const unlock = root.PolyKitKipData?.KIP_ACCESSORIES?.headphones?.unlockLevel;
      const canWear = Boolean(custom && unlock && level >= unlock);
      return {
        countdown: left > 0 ? { left, total: state.kipCountdown.totalSec } : null,
        dueCards: Number(state.studyHubStats?.dueCount) || 0,
        quiet,
        visor: quiet && !canWear,
        custom: quiet && canWear ? { ...custom, accessories: { ...custom.accessories, headphones: true } } : custom,
      };
    }

    // ---- things he says -----------------------------------------------------------------------------------------
    function pomodoroNote() {
      const p = state.pomodoro;
      const prev = prevPomo;
      prevPomo = p && { active: Boolean(p.active), paused: Boolean(p.paused), phase: p.phase, cycle: p.cycle };
      if (!p || !prev) return;
      // Only the ends of a timer: what the user starts or pauses themselves needs no commentary.
      const meta = { title: 'Pomodoro', urgent: true };
      const finishedFocus = prev.active && prev.phase === 'focus' && p.phase !== 'focus';
      if (finishedFocus) return speak('Focus done. Time for a break.', 15000, null, meta);
      if (!p.active && !p.paused && prev.active) return speak('Break over. Ready for the next round?', 12000, { kind: 'pomodoro' }, meta);
      return undefined;
    }

    function eyeNote() {
      const now = Date.now();
      const p = state.pomodoro;
      if (focusing() && focusSeen) focusSec += Math.min(5, (now - focusSeen) / 1000);
      else if (!p || !p.active || p.phase !== 'focus') focusSec = eyeBreaks = 0;
      focusSeen = focusing() ? now : 0;
      const due = Reminders.eyeBreaksDue(focusSec);
      if (due <= eyeBreaks) return;
      eyeBreaks = due;
      speak('Look at something far away for 20 seconds.', 20000, null, { title: 'Eye break' });
    }

    function classNote() {
      const next = Reminders.nextClass(state.classSchedule?.courses, new Date());
      if (!next || classSaid.has(next.key)) return;
      classSaid.add(next.key);
      const courses = (global.PolyKitAddonSlots?.courseworkData?.('courses') || []).map((c) => ({ ...c, shortname: c.code, fullname: c.title }));
      const course = Reminders.matchCourse(courses, next.code);
      const where = next.location ? ` in ${next.location}` : '';
      speak(`${next.code || next.title} starts in ${next.minutes} min${where}.`, 20000, course ? { kind: 'course', courseId: course.id, providerId: course.providerId } : { kind: 'timetable' }, { title: 'Next class', urgent: true });
    }

    function examNote() {
      const now = Date.now();
      for (const t of state.todos || []) {
        if (!t || !t.isExam || t.completed || !t.dueDate) continue;
        const hours = (new Date(`${t.dueDate}T${t.dueTime || '09:00'}:00`).getTime() - now) / 3600000;
        if (!Number.isFinite(hours) || hours < -1 || hours > 48) continue;
        const bucket = EXAM_BUCKETS_H.find((h) => hours <= h);
        if (examBucket.get(t.id) === bucket) continue;
        examBucket.set(t.id, bucket);
        const title = noDashes(t.title || 'Your exam').slice(0, 40);
        const tomorrow = new Date(now + 86400000);
        const tomorrowKey = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
        const later = t.dueDate === tomorrowKey ? 'tomorrow' : 'in two days';
        const when = hours < 1 ? 'about to start' : hours < 24 ? `in about ${Math.round(hours)} hours` : later;
        return speak(`${title} is ${when}.`, 15000, { kind: 'tasks' }, { title: 'Exam', urgent: true });
      }
      return undefined;
    }

    function idleNote() {
      const pool = (Comp && state.companionLastCtx ? Comp.buildContextMessages(state.companionLastCtx) : []).filter(Boolean);
      const list = pool.length ? pool : IDLE_LINES;
      speak(list[Math.floor(Math.random() * list.length)], 6000);
    }

    /** Runs once a second while Kip is out or a countdown is running. */
    function tick(ticks) {
      const c = state.kipCountdown;
      if (c) {
        if (Reminders.countdownLeft(c) <= 0) {
          state.kipCountdown = null;
          if (isPopped()) speak(`Your ${c.minutes} minutes are up.`, 15000, null, { title: 'Timer', urgent: true });
          else appApi.toast(`Your ${c.minutes} minute timer is up.`);
        }
        announce();
      }
      if (!isPopped()) return;
      pomodoroNote();
      eyeNote();
      if (ticks % 15 === 1) classNote();
      if (ticks % 30 === 0) examNote();
      if (ticks >= nextIdleAt) {
        nextIdleAt = ticks + IDLE_GAP_SEC + Math.floor(Math.random() * IDLE_GAP_SEC);
        if (!focusing()) idleNote(); // quiet while you focus
      }
    }

    function reset() {
      prevPomo = null;
      nextIdleAt = FIRST_IDLE_SEC;
    }

    return { runAction, extras, tick, reset, countdownActive: () => Boolean(state.kipCountdown) };
  }

  root.PolyKitKipPetUtilities = { create };
})(typeof window !== 'undefined' ? window : globalThis);
