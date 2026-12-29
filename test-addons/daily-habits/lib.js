// Habit maths, shared by the main module and the tests.
'use strict';
const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const isFor = (habit, date) => !habit.days?.length || habit.days.includes(date.getDay());

/** Days in a row that were done, not counting days the habit is not for. Today may still be open. */
function streak(habit, done, today = new Date()) {
  let n = 0;
  for (let i = 0; i < 3660; i += 1) {
    const d = addDays(today, -i);
    if (!isFor(habit, d)) continue;
    if (done[dayKey(d)]?.includes(habit.id)) n += 1;
    else if (i > 0) break;
  }
  return n;
}
module.exports = { DAY, dayKey, addDays, isFor, streak };
