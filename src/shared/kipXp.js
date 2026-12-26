// Kip's XP and level. XP is counted from what is there now (reviews, finished tasks, ...), but some of that goes away:
// focus rounds are counted per day and finished tasks can be deleted. The ledger (companion.json `earned`) keeps those,
// so XP a person earned stays earned. Pure.
(function (root) {
  'use strict';

  const MAX_LEVEL = 50;
  const count = (v) => Math.max(0, Math.floor(Number(v) || 0));

  /** The ledger with today's focus rounds, and `cleared` more finished tasks that were deleted. */
  function record(ledger, { day, focusToday, cleared = 0 }) {
    const l = ledger || {};
    const sameDay = l.day === day;
    return {
      day,
      focusToday: sameDay ? Math.max(count(l.focusToday), count(focusToday)) : count(focusToday),
      focusBefore: count(l.focusBefore) + (sameDay ? 0 : count(l.focusToday)),
      tasksCleared: count(l.tasksCleared) + count(cleared),
    };
  }

  /** `floor` is the XP Kip already had: a lost streak or a disconnected LMS never takes any away. */
  function total({ reviews, tasksDone, submitted, streakDays, addonXp, ledger, floor }) {
    const xp = count(reviews) * 10 + (count(tasksDone) + count(ledger?.tasksCleared)) * 25 + count(submitted) * 35
      + count(streakDays) * 15 + (count(ledger?.focusBefore) + count(ledger?.focusToday)) * 25 + count(addonXp);
    return Math.max(xp, count(floor));
  }

  /** XP at which a level starts: 0, 80, 240, 480, ... */
  const startOf = (level) => 40 * level * (level - 1);

  function levelOf(xp) {
    let level = 1;
    while (level < MAX_LEVEL && xp >= startOf(level + 1)) level += 1;
    return level;
  }

  const api = Object.freeze({ record, total, startOf, levelOf });
  root.PolyKitKipXp = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
