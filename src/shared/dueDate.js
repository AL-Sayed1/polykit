// When a task is due (dueDate 'YYYY-MM-DD' and dueTime 'HH:MM', both in the person's own time): how to say it, whether
// it is late and which comes first. Pure, shared by the main window and Kip's panel.
(function (root) {
  'use strict';

  const DAY = 86400000;

  /** The moment it is due, in ms. A task with no time is due by the end of its day; no date gives NaN. */
  function at({ dueDate, dueTime } = {}) {
    const time = /^\d{2}:\d{2}$/.test(String(dueTime || '').trim()) ? `${String(dueTime).trim()}:00` : '23:59:59';
    return new Date(`${dueDate || ''}T${time}`).getTime();
  }

  const isOverdue = (task, now = Date.now()) => !task?.completed && at(task) < now;

  const FAR = 180; // days; nearer than this, "Jan 5" can only be one January

  /** "Today", "Tomorrow", "Yesterday" or "Mon, Dec 29" (with the year when it is another one and far away), and the time if there is one. */
  function label({ dueDate, dueTime } = {}, now = Date.now()) {
    const day = new Date(`${dueDate || ''}T00:00:00`);
    if (Number.isNaN(day.getTime())) return '';
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const away = Math.round((day - today) / DAY); // rounded, as a day can have 23 or 25 hours
    const said = { '-1': 'Yesterday', 0: 'Today', 1: 'Tomorrow' }[away]
      || day.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...(day.getFullYear() !== today.getFullYear() && Math.abs(away) > FAR ? { year: 'numeric' } : {}) });
    return dueTime ? `${said} · ${dueTime}` : said;
  }

  const RANK = { high: 0, normal: 1, low: 2 };
  /** Soonest first, then the higher priority; tasks without a date come last. */
  function compare(a, b) {
    const [x, y] = [at(a), at(b)].map((ms) => (Number.isNaN(ms) ? Infinity : ms));
    return (x === y ? 0 : x - y) || (RANK[a.priority] ?? 1) - (RANK[b.priority] ?? 1);
  }

  const plain = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  /** The title without the "IT6012: " that course addons put before a quiz they copied into Tasks. */
  const bare = (task) => {
    const [title, code] = [plain(task.title), plain(task.courseCode)];
    return code && title.startsWith(`${code}: `) ? title.slice(code.length + 2) : title;
  };
  /** Whether a task is a coursework item ({ id, title, due (ms), provider?, kind? }): the same work, not one more. */
  function isCopyOf(task, item) {
    if (task?.coursework) {
      const { id, provider, kind } = task.coursework;
      return id === String(item.id) && (!item.provider || item.provider === provider) && (!item.kind || item.kind === kind);
    }
    if (task?.assignmentId && String(task.assignmentId) === String(item.id)) return true;
    const day = new Date(Number(item.due));
    return Boolean(plain(task?.title)) && [plain(task.title), bare(task)].includes(plain(item.title)) && new Date(at(task)).toDateString() === day.toDateString();
  }

  const api = Object.freeze({ at, isOverdue, label, compare, isCopyOf });
  root.PolyKitDueDate = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
