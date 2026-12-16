'use strict';

// Which review history is kept, and in what order.
const MAX_REVIEW_LOGS = 10000;
const logDate = (l) => String(l.reviewedAt || l.review || '');

/** Oldest first. Past the cap, what addons added goes first, then the oldest: the person's own history stays. */
function keptLogs(logs) {
  const sorted = logs.sort((a, b) => (logDate(a) < logDate(b) ? -1 : logDate(a) > logDate(b) ? 1 : 0));
  let spare = sorted.length - MAX_REVIEW_LOGS;
  if (spare <= 0) return sorted;
  const rest = sorted.filter((l) => !(l.source && spare > 0 && spare--));
  return rest.slice(-MAX_REVIEW_LOGS);
}

module.exports = { keptLogs, MAX_REVIEW_LOGS };
