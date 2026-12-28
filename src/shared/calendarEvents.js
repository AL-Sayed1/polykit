// Events of calendar feeds and imported files ({ startIso, endIso, allDay }) in the person's own time: the days one is
// on, and which are still to come. Pure (UMD).
(function (root) {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const startOf = (ev) => new Date(ev?.startIso).getTime();
  /** When it is over: its end, the end of the day for an all-day event without one, else its start. */
  function endOf(ev) {
    const end = ev?.endIso ? new Date(ev.endIso).getTime() : NaN;
    if (end > startOf(ev)) return end;
    if (!ev?.allDay) return startOf(ev);
    const day = new Date(startOf(ev));
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  }

  /** The days ('YYYY-MM-DD') from `from` to `to` (ms) it is on. An all-day event is on each of its days, another on the day it starts. */
  function daysOf(ev, from, to) {
    const start = startOf(ev);
    if (Number.isNaN(start)) return [];
    if (!ev.allDay) return start >= from && start <= to ? [keyOf(new Date(start))] : [];
    const last = Math.min(endOf(ev) - 1, to);
    const first = new Date(Math.max(start, from));
    const days = [];
    for (const day = new Date(first.getFullYear(), first.getMonth(), first.getDate()); day.getTime() <= last; day.setDate(day.getDate() + 1)) days.push(keyOf(day));
    return days;
  }

  /** Those not over yet that start within `days`, soonest first. */
  function upcoming(events, { now = Date.now(), days = 30 } = {}) {
    return (events || [])
      .filter((ev) => endOf(ev) > now - 1 && startOf(ev) <= now + days * 86400000)
      .sort((a, b) => startOf(a) - startOf(b));
  }

  const api = Object.freeze({ daysOf, upcoming });
  root.PolyKitCalendarEvents = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
