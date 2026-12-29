// Decides when Kip speaks and about what. Pure: it is given a picture of the day (`look`), notices what changed since
// the last one, and hands out one moment at a time. The rules, in order:
//   1. News you need (a class, a deadline, an exam, a timer) is said once per thing, even while you focus if it is urgent.
//   2. Things you did (a finished task, a cleared deck) are said soon after, or let go when nobody was there to hear.
//   3. Two things are never said back to back: news that can wait leaves BREATH.heads between them.
//   4. Small talk waits at least CHAT_GAP and never happens while you focus. Tucked away, he only says what is urgent.
//   5. News that matters (`stay`) is kept up until it is dismissed or no longer true, also across a restart.
//      While something urgent is up, news that can wait does.
//   6. What gathered while nobody was listening never comes out in a row (`back`).
(function (root) {
  'use strict';

  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;
  const CHAT_GAP = 40 * MIN;
  const FIRST_CHAT = 6 * MIN;
  // The quiet after he spoke, before the next thing in line: he answers what you did, news that stays comes soon, and
  // the rest drips in.
  const BREATH = { urgent: 12 * 1000, event: 8 * 1000, stay: 30 * 1000, heads: 4 * MIN };
  const LATE_FOR_CLASS = 10 * MIN; // how long after the bell it still says to go
  const TIMER_STAYS = 30 * MIN;
  const REMEMBER_EVERY = 10 * MIN; // how often `seen` alone is worth saving
  const STREAKS = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 300, 365];

  // kind: heads = you need to know, event = you did something, chat = he felt like it.
  // rank: who goes first. ttl: how long it is still worth saying. buttons: [label, action].
  // stay: 'exam', 'due', 'class', 'timer' or 'alert', what it is about; it stays up while that is so (`stillTrue`).
  const MOMENTS = Object.freeze({
    focusEnd: { kind: 'heads', stay: 'timer', rank: 9, ttl: 5 * MIN, bank: 'pomodoroComplete', title: 'Timer', tone: 'timer', urgent: true, buttons: [['Take a break', 'break'], ['Again', 'focus']] },
    breakEnd: { kind: 'heads', stay: 'timer', rank: 9, ttl: 5 * MIN, bank: 'breakEnd', title: 'Timer', tone: 'timer', urgent: true, buttons: [['Again', 'focus'], ['Done for now', 'ok']] },
    timerUp: { kind: 'heads', stay: 'timer', rank: 9, ttl: 5 * MIN, bank: 'timerUp', title: 'Timer', tone: 'timer', urgent: true },
    examSoon: { kind: 'heads', stay: 'exam', rank: 8, ttl: 30 * MIN, bank: 'examSoon', title: 'Exam', tone: 'exam', urgent: true },
    classSoon: { kind: 'heads', stay: 'class', rank: 8, ttl: 9 * MIN, bank: 'classNext', title: 'Class', tone: 'class', urgent: true, buttons: [['On my way', 'ok'], ['Timetable', 'timetable']] },
    dueSoon: { kind: 'heads', stay: 'due', rank: 7, ttl: HOUR, bank: 'dueSoon', title: 'Due soon', tone: 'due', urgent: true, buttons: [['Open it', 'due'], ['Start a focus', 'focus']] },
    alert: { kind: 'heads', stay: 'alert', rank: 6, ttl: 6 * HOUR, title: 'Heads up', tone: 'addon' },
    level: { kind: 'event', rank: 6, ttl: 12 * HOUR, bank: 'levelUp', shout: true, party: true, buttons: [['Show me', 'wardrobe']] },
    secret: { kind: 'event', rank: 6, ttl: 12 * HOUR, bank: 'secretFound', shout: true, party: true, buttons: [['Try it', 'wardrobe']] },
    breakStart: { kind: 'event', rank: 6, ttl: MIN, bank: 'pomodoroBreak' },
    focusStart: { kind: 'event', rank: 6, ttl: 20 * 1000, bank: 'pomodoroFocus', duringFocus: true },
    examDay: { kind: 'heads', stay: 'exam', rank: 5, ttl: 4 * HOUR, bank: 'examDay', title: 'Exam', tone: 'exam' },
    examTomorrow: { kind: 'heads', stay: 'exam', rank: 5, ttl: 4 * HOUR, bank: 'examTomorrow', title: 'Exam', tone: 'exam', buttons: [['Quick review', 'review'], ['Going to bed', 'ok']] },
    morning: { kind: 'event', rank: 5, ttl: 10 * MIN, bank: 'morningEarly' },
    hello: { kind: 'event', rank: 5, ttl: 10 * MIN, bank: 'hello' },
    away: { kind: 'event', rank: 5, ttl: 10 * MIN, bank: 'away' },
    first: { kind: 'event', rank: 10, ttl: 10 * MIN, bank: 'first' },
    dueDay: { kind: 'heads', stay: 'due', rank: 4, ttl: 6 * HOUR, bank: 'urgent', title: 'Due soon', tone: 'due', buttons: [['Open it', 'due'], ['Later', 'ok']] },
    taskDone: { kind: 'event', rank: 4, ttl: 10 * MIN, bank: 'taskDone', shout: true, party: true },
    allDone: { kind: 'event', rank: 4, ttl: 10 * MIN, bank: 'allTasksDone', shout: true, party: true },
    cardsDone: { kind: 'event', rank: 4, ttl: 20 * MIN, bank: 'reviewedGood', shout: true, party: true },
    eyeBreak: { kind: 'heads', rank: 4, ttl: 3 * MIN, bank: 'eyeBreak', title: 'Eye break', tone: 'timer', duringFocus: true },
    streak: { kind: 'event', rank: 3, ttl: 12 * HOUR, bank: 'streakFire', party: true },
    exam: { kind: 'heads', stay: 'exam', rank: 3, ttl: 12 * HOUR, bank: 'exam', title: 'Exam', tone: 'exam', buttons: [['Review now', 'review'], ['Later', 'ok']] },
    classBack: { kind: 'event', rank: 3, ttl: 25 * MIN, bank: 'classBack' },
    cardsReady: { kind: 'heads', rank: 2, ttl: 12 * HOUR, bank: 'due', title: 'Cards', tone: 'cards', buttons: [['Start', 'review'], ['Later', 'ok']] },
    late: { kind: 'event', rank: 2, ttl: HOUR, bank: 'lateNight', think: true },
    chat: { kind: 'chat', rank: 1, ttl: 5 * MIN },
  });

  const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

  /** The banks small talk may come from today, the general one most often. */
  function chatBanks(day) {
    const banks = ['chill', 'chill', 'chill', 'notes'];
    const { now } = day;
    const hour = now.getHours();
    if (day.weekend) banks.push('weekend');
    if (now.getDay() === 1 && !day.weekend) banks.push('monday');
    if (now.getDay() === 5 && !day.weekend) banks.push('friday');
    if (hour >= 12 && hour < 14) banks.push('midday');
    if (hour >= 14 && hour < 17) banks.push('afternoonSlump');
    if (hour >= 18 && hour < 22) banks.push('evening');
    if (day.classNow) banks.push('classInProgress');
    if (day.classesDone) banks.push('classDone');
    if (day.doneToday > 0 && day.openTasks > 0) banks.push('tasksMomentum');
    if (day.reviewed >= 10 || day.streak >= 3) banks.push('studyFlow');
    if ((day.pomodoro?.completed || 0) >= 2) banks.push('focusFlow');
    if (day.openTasks === 0 && day.due === 0 && !day.classNext && !day.classNow && !(day.deadlines || []).length) banks.push('clearDay');
    if (day.unread > 0) banks.push('inboxUnread');
    return banks;
  }

  /**
   * memory: { said: { key: time }, seen: time, open: [key] }, kept between runs by the caller (`onMemory` when it
   * changes). `open` is the news that was still up.
   * random: 0 to 1, for tests.
   */
  function create({ memory = {}, onMemory = () => {}, random = Math.random } = {}) {
    const said = { ...(memory.said || {}) };
    for (const key of memory.open || []) delete said[key]; // nobody dismissed it: he says it again
    let seen = Number(memory.seen) || 0;
    let last = null; // the day as of the last look
    let queue = [];
    let kept = []; // news that was said and stays, the latest first
    let spokeAt = 0;
    let chatAt = 0;
    let eyeBreaks = 0;
    let savedAt = 0;
    let news = false; // `said` changed since it was saved
    const unread = {}; // bank -> lines not used yet

    function save(now) {
      seen = now;
      if (!news && now - savedAt < REMEMBER_EVERY) return;
      savedAt = now;
      news = false;
      const recent = Object.entries(said).sort((a, b) => a[1] - b[1]).slice(-150);
      for (const key of Object.keys(said)) delete said[key];
      Object.assign(said, Object.fromEntries(recent));
      onMemory({ said: { ...said }, seen, open: kept.map((m) => m.key).filter(Boolean) });
    }

    /** Puts a moment in line. With a key it happens once per key, ever. */
    function add(id, day, { vars = {}, key = '', line = '', data = null, buttons = MOMENTS[id].buttons } = {}) {
      if (key && said[key]) return;
      if (key) {
        said[key] = day.now.getTime();
        news = true;
      }
      queue = queue.filter((m) => m.id !== id || m.stay); // a newer one replaces it, but two deadlines are two things to say
      queue.push({ ...MOMENTS[id], id, key, vars, line, data, buttons, at: day.now.getTime() });
    }

    /** Whether what he said is still so: the exam is ahead, the task is open, the class has not begun long ago. */
    function stillTrue(m, day) {
      const now = day.now.getTime();
      if (m.stay === 'exam') return day.exam?.key === m.data.exam;
      if (m.stay === 'due') return (day.deadlines || []).some((d) => d.key === m.data.deadline.key);
      if (m.stay === 'alert') return (day.signals || []).some((s) => s.key === m.data.signal);
      if (m.stay === 'class') return now < m.data.class.startsAt + LATE_FOR_CLASS && [day.classSoon, day.classNow].some((c) => c?.key === m.data.class.key);
      return now - m.at < TIMER_STAYS && !(day.pomodoro.active && !day.pomodoro.paused);
    }

    /** Lets go of news that is over. On a new day the rest is said afresh, because "in two days" is wrong by then. */
    function tidy(day) {
      const newDay = last && dayKey(last.now) !== dayKey(day.now);
      const left = kept.filter((m) => !newDay && stillTrue(m, day));
      if (left.length === kept.length) return;
      if (newDay) for (const m of kept) delete said[m.key];
      kept = left;
      news = true;
    }

    /** He said it: it stays up, instead of what he said before about the same thing. */
    function keep(m) {
      const about = (o) => JSON.stringify([o.stay, o.data?.exam || o.data?.deadline?.key || o.data?.signal || '']);
      kept = [m, ...kept.filter((o) => about(o) !== about(m))];
      news = true;
    }

    /** The news that should be up now, or null. While you focus, only what is urgent. */
    const keeping = ({ focusing = false } = {}) => kept.find((m) => m.urgent || !focusing) || null;

    function dismiss(m) {
      if (!kept.includes(m)) return;
      kept = kept.filter((o) => o !== m);
      news = true;
      save(last.now.getTime());
    }

    function greet(day) {
      const now = day.now.getTime();
      const gap = now - seen;
      const hour = day.now.getHours();
      if (!seen) return add('first', day);
      if (gap > 3 * 24 * HOUR) return add('away', day);
      if (dayKey(new Date(seen)) !== dayKey(day.now) && hour >= 5 && hour < 12) return add('morning', day);
      if (gap > 3 * HOUR) return add('hello', day);
      return undefined;
    }

    function noticeExam(day) {
      const { exam, now } = day;
      if (!exam) return;
      const hours = (exam.at - now.getTime()) / HOUR;
      if (hours <= 0) return;
      const vars = { examTitle: exam.title };
      const data = { exam: exam.key };
      const at = new Date(exam.at);
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      if (hours <= 1) add('examSoon', day, { vars, data, key: `exam1:${exam.key}` });
      else if (dayKey(at) === dayKey(now)) {
        if (now.getHours() >= 5) add('examDay', day, { vars, data, key: `exam0:${exam.key}` });
      } else if (dayKey(at) === dayKey(tomorrow)) {
        if (now.getHours() >= 16) add('examTomorrow', day, { vars, data, key: `examE:${exam.key}` });
      } else if (hours <= 7.2 * 24) {
        const days = Math.max(2, Math.round(hours / 24));
        add('exam', day, { vars: { ...vars, examTag: `${days} days` }, data, key: `exam7:${exam.key}` });
      }
    }

    function noticeDeadlines(day) {
      for (const d of day.deadlines || []) {
        const hours = (d.at - day.now.getTime()) / HOUR;
        if (hours <= 0 || hours > 24) continue;
        const data = { deadline: d };
        const vars = { urgentTitle: d.title, dueWhen: d.when };
        if (hours <= 2) add('dueSoon', day, { vars, data, key: `due2:${d.key}` });
        else add('dueDay', day, { vars, data, key: `due24:${d.key}` });
      }
    }

    function noticeStudy(day) {
      const today = dayKey(day.now);
      if (last && last.due > 0 && day.due === 0 && day.reviewed > last.reviewed) add('cardsDone', day, { key: `cards0:${today}:${day.reviewed}` });
      else if (day.due > 0) add('cardsReady', day, { key: `cards:${today}` });
      if (STREAKS.includes(day.streak) && day.reviewed > 0) add('streak', day, { key: `streak:${day.streak}:${day.now.getFullYear()}` });
    }

    function noticeTasks(day) {
      if (!last || !day.done || !last.done) return;
      const fresh = day.done.filter((t) => !last.done.some((o) => o.id === t.id));
      if (!fresh.length) return;
      // ticking, unticking and ticking again is one finished task
      const key = `task:${fresh[0].id}`;
      if (day.openTasks === 0) add('allDone', day, { key: `${key}:all` });
      else add('taskDone', day, { key, vars: { doneTitle: fresh.length > 1 ? `${fresh.length} tasks` : fresh[0].title } });
    }

    function noticeTimer(day) {
      const p = day.pomodoro;
      const was = last && last.pomodoro;
      if (!was) return;
      const focusing = p.active && p.phase === 'focus';
      const wasFocusing = was.active && was.phase === 'focus';
      if (focusing && !wasFocusing && !was.paused) add('focusStart', day);
      const resting = p.active && p.phase !== 'focus';
      if (resting && !(was.active && was.phase !== 'focus') && !was.paused) add('breakStart', day);
      if (wasFocusing && !focusing && p.completed > was.completed) add('focusEnd', day);
      if (was.active && was.phase !== 'focus' && (!p.active || p.phase === 'focus') && !p.paused) add('breakEnd', day);
      const due = focusing ? Math.floor((day.focusSec || 0) / (20 * 60)) : 0;
      if (due > eyeBreaks) add('eyeBreak', day);
      eyeBreaks = due;
    }

    function noticeClasses(day) {
      const { classSoon, classNow, now } = day;
      if (classSoon) add('classSoon', day, { key: `class:${classSoon.key}`, data: { class: classSoon, course: classSoon.course }, ...(classSoon.course && { buttons: [['On my way', 'ok'], ['Open course', 'course']] }) });
      const was = last && last.classNow;
      if (was && (!classNow || classNow.key !== was.key) && now.getTime() - was.endsAt < 25 * MIN) add('classBack', day, { key: `back:${was.key}`, vars: { classCourse: was.code } });
    }

    /** Takes in the day. Call it whenever something may have changed; it is cheap. */
    function look(day) {
      const now = day.now.getTime();
      if (!last) greet(day);
      tidy(day);
      noticeTimer(day);
      noticeClasses(day);
      noticeExam(day);
      noticeDeadlines(day);
      noticeTasks(day);
      if (day.studyKnown) noticeStudy(day);
      const hour = day.now.getHours() + day.now.getMinutes() / 60;
      if (hour >= 0.5 && hour < 5) add('late', day, { key: `late:${dayKey(day.now)}` });
      for (const s of day.signals || []) {
        if (s.priority !== 'alert' || !s.lines?.length) continue;
        const line = s.lines[Math.floor(random() * s.lines.length)];
        add('alert', day, { data: { signal: s.key }, line: s.expression ? `[${s.expression}] ${line}` : line, key: `sig:${s.key}:${dayKey(day.now)}` });
      }
      chatAt ||= now + FIRST_CHAT;
      const { studyKnown, ...rest } = day;
      last = studyKnown || !last ? rest : { ...rest, due: last.due, reviewed: last.reviewed };
      save(now);
    }

    /** Somebody is listening again: of the small things that happened meanwhile the best is left, and news takes its time. */
    function back() {
      const small = queue.filter((m) => m.kind === 'event' && m.ttl < HOUR).sort((a, b) => b.rank - a.rank);
      queue = queue.filter((m) => !small.includes(m) || m === small[0]);
      for (const m of queue) m.waited = true;
    }

    /**
     * The next thing to say, or null. audience: { focusing, tucked, busy (somebody is reading, dragging or typing) }.
     * The caller only asks when Kip can be seen.
     */
    function next(now, { focusing = false, tucked = false, busy = false } = {}) {
      queue = queue.filter((m) => now - m.at < m.ttl);
      if (busy) return null;
      const quiet = spokeAt ? now - spokeAt : Infinity;
      const allowed = (m) => {
        if (quiet < BREATH[(m.urgent && 'urgent') || (m.waited && 'heads') || (m.stay && 'stay') || m.kind]) return false;
        if (m.kind === 'heads' && !m.urgent && kept.some((k) => k.urgent)) return false;
        if (focusing) return Boolean(m.urgent || m.duringFocus);
        return !tucked || Boolean(m.urgent);
      };
      const ready = queue.filter(allowed).sort((a, b) => b.rank - a.rank || a.at - b.at);
      let pick = ready[0];
      if (!pick && !kept.length && !focusing && !tucked && last && chatAt && now >= chatAt && quiet >= FIRST_CHAT) {
        pick = { id: 'chat', vars: {}, line: '', at: now, ...MOMENTS.chat };
        const signals = (last.signals || []).filter((s) => s.priority !== 'alert' && s.lines?.length);
        if (signals.length && random() < 0.3) {
          const sig = signals[Math.floor(random() * signals.length)];
          const line = sig.lines[Math.floor(random() * sig.lines.length)];
          pick.line = sig.expression ? `[${sig.expression}] ${line}` : line;
        }
        const banks = chatBanks(last);
        pick.bank = banks[Math.floor(random() * banks.length)];
      }
      if (!pick) return null;
      queue = queue.filter((m) => m !== pick);
      if (pick.stay) keep(pick);
      spokeAt = now;
      chatAt = now + CHAT_GAP + Math.floor(random() * CHAT_GAP);
      return pick;
    }

    /** A line from a bank. Every line is used before one comes round again, and never twice in a row. */
    function draw(bank, lines) {
      if (!lines?.length) return '';
      const left = unread[bank] || (unread[bank] = { bag: [], last: -1, size: 0 });
      if (!left.bag.length || left.size !== lines.length) {
        left.size = lines.length;
        left.bag = lines.map((_, i) => i).sort(() => random() - 0.5);
        if (left.bag[0] === left.last && left.bag.length > 1) left.bag.push(left.bag.shift());
      }
      left.last = left.bag.shift();
      return lines[left.last];
    }

    return { look, next, back, keeping, dismiss, draw, add: (id, now, extra) => add(id, { now: new Date(now) }, extra), touched: (now) => { spokeAt = now; }, waiting: () => queue.map((m) => m.id) };
  }

  const api = { create, MOMENTS, CHAT_GAP, FIRST_CHAT, BREATH, chatBanks };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipDirector = api;
})(typeof window !== 'undefined' ? window : globalThis);
