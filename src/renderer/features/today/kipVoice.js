// Kip's mind: keeps a picture of the day (kip/day.js), asks the director (kip/director.js) what is worth saying, and
// says it wherever he is, on his Today card or on the desktop. Also his XP and level, and what his buttons do.
(function attachPolyKitFeatureTodayKipVoice(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('todayKipVoice', function createTodayKipVoiceFeature(appCtx) {
    const { state } = appCtx;
    const appApi = appCtx.api;
    const doc = pkRoot.document;
    const Storage = pkRoot.PolyKitCompanionStorage;
    const { MESSAGE_BANK, fillTemplate, parseLine } = pkRoot.PolyKitKipData;
    const Levels = pkRoot.PolyKitKipLevels;
    const KipXp = pkRoot.PolyKitKipXp;
    const { buildDay, varsOf, classVars } = pkRoot.PolyKitKipDay;
    const { countdownLeft } = pkRoot.PolyKitKipReminders;
    const TICK_MS = 5000;
    const ROUNDS_FOR_TOMATO = 4;
    const REACT_AGAIN_MS = 9000; // touching the same thing sooner gets a gesture, not another speech

    /**
     * Where he can speak: { visible(), busy(), tucked?(), show(words) }, and to keep news up: held() (the text that is
     * up and stays, or '') and release(). The first one that can be seen has him. listening(): whether PolyKit has the
     * focus, for a place that can be seen without it; there he only answers what is done to him.
     */
    const stages = { wardrobe: null, desktop: null, card: null };
    let director = null;
    let upNow = null; // the news on show, which stays until it is dismissed
    let day = null;
    let announcing = 0; // the level he is waiting to celebrate
    let deadline = null; // the one his last message was about
    let course = null; // the same for a class
    const reacted = new Map(); // bank -> when it last answered a touch

    // ---- XP and level ------------------------------------------------------------------------------------------------
    let finishedTasks = new Set(); // the finished tasks seen last, to notice when one is deleted

    function computeCompanionProgress() {
      const counts = state.studyHubStats?.todayCounts || {};
      const todos = state.todos || [];
      // Coursework that was handed in counts below, as coursework.
      const handedIn = (t) => t.coursework && ['submitted', 'graded'].includes(t.coursework.status);
      const finished = new Set(todos.filter((t) => t.completed && !handedIn(t)).map((t) => t.id));
      const kept = new Set(todos.map((t) => t.id));
      const cleared = [...finishedTasks].filter((id) => !kept.has(id)).length;
      const loaded = Storage.isReady(); // what is counted before that must never replace what is stored
      if (loaded) finishedTasks = finished;
      // A graded quiz counts too: some platforms list it as an assignment, others only as a quiz.
      const submitted = ['assignments', 'assessments'].flatMap((kind) => pkRoot.PolyKitAddonSlots?.courseworkData?.(kind) || [])
        .filter((a) => a.status === 'submitted' || a.status === 'graded').length;
      // XP addons gave Kip (api.kip.awardXp), kept per addon and removed with it.
      const addonXp = Object.values(Storage.get('addonXp') || {})
        .reduce((sum, n) => sum + (Number.isFinite(Number(n)) ? Math.max(0, Number(n)) : 0), 0);

      const now = new Date();
      const ledger = KipXp.record(Storage.get('earned'), {
        day: `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`,
        focusToday: state.pomodoro?.completedToday,
        cleared,
      });
      const totalXp = KipXp.total({
        reviews: counts.totalLogged, tasksDone: finished.size, submitted, streakDays: counts.streakDays, addonXp, ledger, floor: Storage.get('xp'),
      });
      const level = KipXp.levelOf(totalXp);
      const span = KipXp.startOf(level + 1) - KipXp.startOf(level);
      const inLevelXp = Math.max(0, totalXp - KipXp.startOf(level));

      // Kept for his own window and for widgets that read the `kip` scope.
      if (loaded) {
        Storage.set('earned', ledger);
        Storage.set('xp', totalXp);
        Storage.set('level', level);
      }
      return {
        level, rankTitle: Levels.getProgressionTitle(level), totalXp, inLevelXp, span, pct: Math.min(100, Math.round((inLevelXp / span) * 100)), reviewedToday: Number(counts.reviewedToday) || 0,
      };
    }

    /** He celebrates the levels gained since the last one he told you about. A first run has nothing to celebrate. */
    function noticeLevel() {
      if (!state.studyHubStats) return; // XP is not all there yet
      const { level } = computeCompanionProgress();
      const told = Math.floor(Number(Storage.get('celebratedLevel')) || 0);
      if (!told) Storage.set('celebratedLevel', level);
      else if (level > told && level > announcing) {
        announcing = level;
        const unlocked = Levels.getNewlyUnlockedPerks(told, level).map((u) => u.name);
        const extra = unlocked.length > 3 ? ` and ${unlocked.length - 2} more things` : '';
        const unlockedText = extra ? unlocked.slice(0, 2).join(', ') + extra : unlocked.join(' and ');
        director.add('level', Date.now(), { vars: { newLevel: level, rankTitle: Levels.getProgressionTitle(level), unlockedText }, data: { level }, line: unlocked.length ? '' : director.draw('levelUpQuiet', MESSAGE_BANK.levelUpQuiet) });
      }
    }

    /** Marks a secret as found and has him tell you, the first time. */
    function kipSecret(id) {
      const secret = Levels.findSecret(id, computeCompanionProgress().level);
      if (!secret) return false;
      director?.add('secret', Date.now(), { vars: { unlockedText: secret.name } });
      appApi.renderDeskCompanionCard();
      return true;
    }

    // ---- the day -----------------------------------------------------------------------------------------------------
    function readDay() {
      const slots = pkRoot.PolyKitAddonSlots;
      const now = new Date();
      day = buildDay({
        now,
        schedule: state.classSchedule,
        todos: state.tasksLoaded ? appCtx.features.tasks.model.all() : null,
        forToday: appCtx.features.tasks.model.forToday().length,
        stats: state.studyHubStats,
        coursework: Object.fromEntries(['assignments', 'assessments', 'messages', 'courses'].map((kind) => [kind, slots?.courseworkData?.(kind) || []])),
        pomodoro: state.pomodoro,
        signals: slots?.evaluateKipSignals?.() || [],
        weekend: pkRoot.PolyKitClassSchedule.isWeekendDay(now),
        soonest: appApi.findNextUniversityClass(),
      });
      return day;
    }

    const kipDay = () => day || readDay();

    /** The timer on his glass: the Pomodoro, or a countdown set from his round menu. Null when none runs. */
    function kipTimer() {
      const p = kipDay().pomodoro;
      const live = state.pomodoro || {};
      if (live.active) {
        const left = live.paused ? live.remainingSec : Math.max(0, Math.ceil((live.endTs - Date.now()) / 1000));
        return { left, total: Math.max(1, live.totalSec), phase: live.phase === 'focus' ? 'focus' : 'break', paused: Boolean(live.paused), round: p.round };
      }
      const left = countdownLeft(state.kipCountdown);
      return left > 0 ? { left, total: state.kipCountdown.totalSec, phase: 'countdown', paused: false, round: 0 } : null;
    }

    /** What his channels show: sprite.js `kip.ctx`. */
    function kipChannels() {
      const d = kipDay();
      return { timer: kipTimer(), focusMin: Number(state.pomodoro?.config?.focus_minutes) || 25, pages: d.pages, due: d.due, streak: d.streak };
    }

    /** The face he keeps: what matters most now, else calm. */
    function kipMood() {
      const d = kipDay();
      const hour = d.now.getHours() + d.now.getMinutes() / 60;
      if (d.pomodoro.active) return d.pomodoro.phase === 'focus' ? 'focus' : 'smile';
      if (hour >= 0.5 && hour < 5) return 'sleepy';
      const alert = d.signals.find((s) => s.priority === 'alert' && s.expression);
      if (alert) return alert.expression;
      if (d.deadlines[0] && d.deadlines[0].at - d.now.getTime() < 2 * 3600 * 1000) return 'worry';
      return d.streak >= 3 || (d.doneToday > 0 && d.openTasks === 0) ? 'smile' : 'calm';
    }

    const kipIsFocusing = () => Boolean(state.pomodoro?.active && !state.pomodoro.paused && state.pomodoro.phase === 'focus');

    // ---- speaking ----------------------------------------------------------------------------------------------------
    const currentStage = () => Object.values(stages).find((s) => s && s.visible()) || null;
    const isListening = (stage) => Boolean(stage) && stage.listening?.() !== false;
    let alone = false; // nobody was listening at the last tick

    function vars(extra) {
      const S = pkRoot.PolyKitShortcutState;
      const shortcut = (id, fallback) => (S?.binding?.(id) ? S.label(id) : fallback);
      return {
        ...varsOf(kipDay()),
        search: shortcut('nav.spotlight', 'Search'),
        pomodoro: shortcut('study.pomodoro', 'The timer button'),
        ...extra,
      };
    }

    /** The words for a line from a bank (or `line` itself), filled in unless `raw`: { text, face, channel }. */
    function wordsFor(bank, { line = '', vars: extra = {}, data = null, raw = false } = {}) {
      const { text, face, channel } = parseLine(line, bank);
      return { text: (raw ? text : fillTemplate(text, vars({ ...(data?.class && classVars(data.class, Date.now())), ...extra }))).trim(), face, channel };
    }

    /** A button says where it goes: classes are in Calendar when their card was taken off Today. */
    const buttonsOf = (m) => (m.buttons || []).map(([label, action]) => [action === 'timetable' && !timetableCard() ? 'Calendar' : label, action]);

    function speak(m, quiet = false) {
      const stage = currentStage();
      if (!stage || !(m.asked || isListening(stage))) return false;
      m.line ||= director.draw(m.bank, MESSAGE_BANK[m.bank]);
      const words = wordsFor(m.bank, m);
      if (!words.text) return false;
      if (m.data?.deadline) deadline = m.data.deadline;
      if (m.data?.course) course = m.data.course;
      if (m.id === 'level') {
        Storage.set('celebratedLevel', m.data.level);
        announcing = 0;
      }
      let kind = m.title ? 'heads' : 'say';
      if (m.shout) kind = 'shout';
      if (m.think) kind = 'think';
      stage.show({ ...words, kind, title: m.title || '', tone: m.tone || '', buttons: buttonsOf(m), urgent: Boolean(m.urgent), party: Boolean(m.party), asked: Boolean(m.asked), ms: m.ms || 0, stay: Boolean(m.stay && stage.held), quiet });
      upNow = m.stay ? m : null;
      return true;
    }

    /** News stays up until it is dismissed: back after he said something else, and reworded as the time gets nearer. */
    function keepUp(stage) {
      if (!stage.held || stage.tucked?.()) return;
      const m = director.keeping({ focusing: kipIsFocusing() });
      if (!m) {
        if (stage.held()) stage.release();
      } else if (!stage.busy() && stage.held() !== wordsFor(m.bank, m).text) speak(m, true);
    }

    /** Its X or one of its buttons was pressed. */
    function kipDismissed() {
      director.dismiss(upNow);
      upNow = null;
    }

    /** Says it at once. False when nobody can see him, or PolyKit is not in focus and it is no answer to a touch (`asked`). */
    function kipSays(bank, options = {}) {
      if (!director || !speak({ bank, ...options })) return false;
      director.touched(Date.now());
      return true;
    }

    /** The same, for a touch. False (so he makes a gesture instead) when it just happened, or while you focus. */
    function kipReact(bank, options) {
      const now = Date.now();
      if (kipIsFocusing() || now - (reacted.get(bank) ?? -Infinity) < REACT_AGAIN_MS) return false;
      reacted.set(bank, now);
      return kipSays(bank, { asked: true, ...options });
    }

    /** Something done to Kip himself, on his card or on the desktop (kip/touch.js). False when he said nothing. */
    function kipTouched(what, { id, art } = {}) {
      if (what === 'corner') return kipSecret('saver') || kipSays('corner');
      if (what === 'pongWin' && kipSecret('headband')) return kipSays('pongWin', { asked: true });
      if (what === 'glass') {
        Levels.saveKipCustomization({ phosphorTheme: id }, Number(Storage.get('level')) || 1);
        appApi.renderDeskCompanionCard();
      }
      if (what === 'art') {
        kipUi({ art });
        if (!art) return true;
      }
      return kipReact({ pongWin: 'pongYou', landed: 'land' }[what] || what);
    }

    /** Puts something that happened in line (a finished countdown); see director.js MOMENTS. False when he cannot tell it now. */
    function kipHappened(id, options) {
      if (!director || !isListening(currentStage())) return false;
      director.add(id, Date.now(), options);
      kipTick();
      return true;
    }

    /** Looks at the day and says the next thing that is worth saying, if it is time. */
    function kipTick() {
      if (!Storage.isReady()) return;
      if (!director) {
        director = pkRoot.PolyKitKipDirector.create({
          memory: Storage.get('ui')?.memory,
          onMemory: (memory) => kipUi({ memory }),
        });
      }
      director.look(readDay());
      noticeLevel();
      if (day.pomodoro.completed >= ROUNDS_FOR_TOMATO) kipSecret('tomato');
      const stage = currentStage();
      if (!isListening(stage)) {
        alone = true;
        return;
      }
      if (alone) director.back();
      alone = false;
      const m = director.next(Date.now(), { focusing: kipIsFocusing(), tucked: Boolean(stage.tucked?.()), busy: stage.busy() });
      if (m) speak(m);
      else keepUp(stage);
    }

    /** Small things he remembers (lamp, sound, your drawing on his glass). With a patch, saves it. */
    function kipUi(patch) {
      const ui = Storage.get('ui') || {};
      if (!patch) return ui;
      const next = { ...ui, ...patch };
      Storage.set('ui', next);
      return next;
    }

    // ---- what his buttons do -----------------------------------------------------------------------------------------
    async function startReview() {
      const { due, cards } = kipDay();
      appApi.switchView('study');
      await appApi.loadStudyHub();
      if (cards > 0) await appApi.openStudyScope({ scope: 'all', mode: 'practice', queueMode: due > 0 ? 'due' : 'all' });
    }

    function openDeadline(d) {
      if (d?.item && pkRoot.PolyKitAddonSlots?.courseworkOpenItem?.(d.item)) return undefined;
      return appApi.switchView('tasks');
    }

    function openCourse() {
      if (course && pkRoot.PolyKitAddonSlots?.courseworkOpenItem?.({ providerId: course.providerId, kind: 'courses', id: course.id, courseId: course.id })) return undefined;
      return kipDo('timetable');
    }

    /** The timetable's card on Today, or null when it was taken off or has nothing to show. */
    function timetableCard() {
      const card = doc.getElementById('dash-university-schedule');
      return card?.closest('.pk-bento-cell:not(.hidden)') ? card : null;
    }

    /** Today's classes: their card on Today, else the day in Calendar. */
    function openClasses() {
      const card = timetableCard();
      if (card) {
        if (state.view !== 'dashboard') appApi.switchView('dashboard');
        return card.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      const now = new Date();
      state.calCursorDate = now;
      state.calSelectedDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      state.calLayers.schedule = true; // hidden there, they would be missing from the day he opens
      return appApi.switchView('calendar');
    }

    /** One of: focus, pause (or go on), break, timer, review, study, tasks, due, course, timetable, page, wardrobe, today. */
    function kipDo(action, detail) {
      const timer = appCtx.features.pomodoro;
      const p = state.pomodoro;
      if (action === 'focus') return p.active ? undefined : timer.startPomodoroPhase('focus');
      if (action === 'break') return p.active ? undefined : timer.startPomodoroPhase(p.phase === 'focus' ? 'short_break' : p.phase);
      if (action === 'pause') {
        if (p.paused) return timer.resumePomodoroTimer();
        return p.active ? timer.pausePomodoroTimer() : timer.startPomodoroPhase();
      }
      if (action === 'timer') return appApi.openPomodoroSheet();
      if (action === 'review') return startReview();
      if (action === 'tasks') return appApi.switchView('tasks');
      if (action === 'study') {
        appApi.switchView('study');
        return appApi.loadStudyHub();
      }
      if (action === 'due') return openDeadline(detail || deadline);
      if (action === 'course') return openCourse();
      if (action === 'page') {
        if (detail?.kind === 'task') return openDeadline(detail.deadline);
        return detail?.kind === 'exam' ? appApi.switchView('tasks') : kipDo('timetable');
      }
      if (action === 'wardrobe') return appApi.openKipCustomizeModal();
      if (action === 'timetable') return openClasses();
      if (action === 'today' && state.view !== 'dashboard') appApi.switchView('dashboard');
      return undefined;
    }

    appCtx.timers.getTimerScope('app').setInterval(kipTick, TICK_MS);

    return {
      computeCompanionProgress, kipDay, kipTimer, kipChannels, kipMood, kipIsFocusing, kipSays, kipReact, kipTouched, kipDismissed, kipHappened, kipSecret, kipTick, kipUi, kipDo,
      setKipStage: (name, stage) => { stages[name] = stage; },
    };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'todayKipVoice', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
