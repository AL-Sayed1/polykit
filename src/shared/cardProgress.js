'use strict';

// Review progress given with a new card (`fsrs` in the content API's CardInput), for importers of apps that schedule
// cards too, and progress set on its own (api.progress.write, `exact`: it is PolyKit's own, so its learning step stays).
// What does not fit is refused: a review in the future, for one, breaks the card's next review.

const DAY = 24 * 60 * 60 * 1000;
const FARTHEST = 36500 * DAY;

function number(raw, key, min, max, whole) {
  const value = raw[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (whole && !Number.isInteger(value))) {
    throw new Error(`fsrs.${key} must be a ${whole ? 'whole ' : ''}number from ${min} to ${max}`);
  }
  return value;
}

function date(raw, key) {
  const value = raw[key];
  const time = value instanceof Date ? value.getTime() : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? Date.parse(value) : NaN;
  if (!Number.isFinite(time)) throw new Error(`fsrs.${key} must be a date, like "2026-01-31T09:00:00.000Z"`);
  return time;
}

/** The progress to store, or undefined for a card that starts as new. */
function cardProgress(raw, now = Date.now(), { exact = false } = {}) {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('fsrs must be an object');
  const state = number(raw, 'state', 0, 3, true);
  if (state === 0) return undefined;
  const last = date(raw, 'last_review');
  if (last > now) throw new Error('fsrs.last_review is in the future');
  const due = date(raw, 'due');
  if (due < last) throw new Error('fsrs.due is before fsrs.last_review');
  if (due - now > FARTHEST) throw new Error('fsrs.due is more than 100 years away');
  const reps = number(raw, 'reps', 1, 1000000, true);
  return {
    due: new Date(due).toISOString(),
    stability: number(raw, 'stability', 0.001, 36500),
    difficulty: number(raw, 'difficulty', 1, 10),
    elapsed_days: exact && raw.elapsed_days !== undefined ? number(raw, 'elapsed_days', 0, 36500) : 0,
    scheduled_days: exact && raw.scheduled_days !== undefined ? number(raw, 'scheduled_days', 0, 36500) : Math.round((due - last) / DAY),
    learning_steps: exact && raw.learning_steps !== undefined ? number(raw, 'learning_steps', 0, 100, true) : 0,
    reps,
    lapses: number(raw, 'lapses', 0, reps, true),
    state,
    last_review: new Date(last).toISOString(),
  };
}

module.exports = { cardProgress };
